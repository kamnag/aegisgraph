import {
  asNumberArray,
  cosineSimilarity,
  SHADOW_ADMIN_THRESHOLD,
  type Rule,
} from "@aegisgraph/core";

const fileColumns = "code.file_path AS file_path, code.line_number AS line_number";

export const builtinRules: Rule[] = [
  {
    id: "NHIM-001",
    name: "Runaway agent reaches production sensitive data",
    severity: "critical",
    summary: "An AI agent can transitively reach a production PII or PCI resource with write or admin privilege.",
    remediation: "Remove the assume-role edge or split the MCP credential so the agent identity cannot reach production data roles.",
    cypher: `
      MATCH (agent:AIAgent)-[:USES_MCP]->(mcp:MCPServer)-[:EXPOSES]->(:Tool)
      MATCH (mcp)-[:AUTHENTICATES_WITH]->(cred:Credential)-[:GRANTS_IDENTITY]->(nhi:NHIdentity)
      MATCH (nhi)-[:CAN_ASSUME*0..3]->(elev:NHIdentity)-[:BOUND_TO]->(:Policy)-[perm:PERMITS]->(res:Resource)
      WHERE res.environment = 'PROD'
        AND res.data_classification IN ['PII', 'PCI']
        AND perm.privilege_level IN ['WRITE', 'ADMIN']
      OPTIONAL MATCH (cred)-[:DEFINED_IN]->(code:CodeArtifact)
      RETURN agent.id AS subject_id,
             agent.name + ' can reach ' + coalesce(res.name, res.arn_or_uri) AS title,
             'Transitive ' + perm.privilege_level + ' path via ' + mcp.name AS message,
             [agent.name, mcp.name, cred.name, nhi.name, elev.name, coalesce(res.name, res.arn_or_uri)] AS chain,
             [agent.id, mcp.id, cred.id, nhi.id, elev.id, res.id] AS node_ids,
             ${fileColumns}
    `,
  },
  {
    id: "NHIM-002",
    name: "Offboarded owner of a stale hardcoded production key",
    severity: "critical",
    summary: "An offboarded human still owns an identity that is granted by a hardcoded credential older than 90 days with production admin.",
    remediation: "Revoke the key, rotate every place it is hardcoded, and remove the offboarded owner from the identity.",
    cypher: `
      MATCH (human:HumanOwner {status: 'OFFBOARDED'})-[:OWNS]->(nhi:NHIdentity)<-[:GRANTS_IDENTITY]-(cred:Credential)
      WHERE cred.is_hardcoded = true AND cred.age_days >= 90
      MATCH (nhi)-[:BOUND_TO]->(policy:Policy)-[perm:PERMITS]->(res:Resource)
      WHERE res.environment = 'PROD' AND perm.privilege_level = 'ADMIN'
      OPTIONAL MATCH (cred)-[:DEFINED_IN]->(code:CodeArtifact)
      RETURN nhi.id AS subject_id,
             human.email + ' still owns ' + nhi.name + ' via ' + cred.name AS title,
             'Hardcoded credential is ' + toString(cred.age_days) + ' days old and grants production admin' AS message,
             [human.email, nhi.name, cred.name, policy.name, coalesce(res.name, res.arn_or_uri)] AS chain,
             [human.id, nhi.id, cred.id, policy.id, res.id] AS node_ids,
             ${fileColumns}
    `,
  },
  {
    id: "NHIM-003",
    name: "Shadow admin hidden behind a read-only name",
    severity: "high",
    summary: "A read-only-looking identity is bound to a policy whose embedding is close to AdministratorAccess.",
    remediation: "Replace the policy with an explicit read-only action list and alert on embedding similarity to admin policies.",
    cypher: `
      CALL db.index.vector.queryNodes('policy_embedding', 8, $adminEmbedding)
      YIELD node AS policy, score
      WHERE score >= $threshold AND policy.id <> $adminId
      MATCH (nhi:NHIdentity)-[:BOUND_TO]->(policy)
      WHERE toLower(nhi.name) CONTAINS 'read'
      OPTIONAL MATCH (policy)-[:DEFINED_IN]->(code:CodeArtifact)
      RETURN nhi.id AS subject_id,
             nhi.name + ' resembles AdministratorAccess' AS title,
             'Policy ' + policy.name + ' cosine similarity ' + toString(score) AS message,
             [nhi.name, policy.name, 'AdministratorAccess'] AS chain,
             [nhi.id, policy.id] AS node_ids,
             score AS score,
             ${fileColumns}
    `,
    fallbackCypher: `
      MATCH (admin:Policy {name: 'AdministratorAccess'})
      MATCH (nhi:NHIdentity)-[:BOUND_TO]->(policy:Policy)
      WHERE policy.id <> admin.id
      OPTIONAL MATCH (policy)-[:DEFINED_IN]->(code:CodeArtifact)
      RETURN nhi.id AS subject_id,
             nhi.name AS identity,
             policy.id AS policy_id,
             policy.name AS policy,
             policy.embedding AS embedding,
             admin.embedding AS admin_embedding,
             ${fileColumns}
    `,
    async prepare(backend) {
      const result = await backend.query(
        "MATCH (admin:Policy {name: 'AdministratorAccess'}) RETURN admin.id AS id, admin.embedding AS embedding LIMIT 1",
      );
      const row = result.rows[0];
      return {
        adminId: typeof row?.id === "string" ? row.id : "",
        adminEmbedding: asNumberArray(row?.embedding) ?? [],
        threshold: SHADOW_ADMIN_THRESHOLD,
      };
    },
    async postProcess(rows) {
      const indexed = rows.filter((row) => typeof row.score === "number" || typeof row.score === "bigint");
      if (indexed.length > 0) return indexed;
      const kept: Array<Record<string, unknown>> = [];
      for (const row of rows) {
        const left = asNumberArray(row.embedding);
        const right = asNumberArray(row.admin_embedding);
        if (!left || !right) continue;
        const identity = String(row.identity ?? "");
        if (!identity.toLowerCase().includes("read")) continue;
        const score = cosineSimilarity(left, right);
        if (score < SHADOW_ADMIN_THRESHOLD) continue;
        kept.push({
          subject_id: row.subject_id,
          title: `${identity} resembles AdministratorAccess`,
          message: `Policy ${String(row.policy)} cosine similarity ${score.toFixed(3)}`,
          chain: [identity, String(row.policy), "AdministratorAccess"],
          node_ids: [row.subject_id, row.policy_id],
          file_path: row.file_path,
          line_number: row.line_number,
          score,
        });
      }
      return kept;
    },
  },
  {
    id: "NHIM-004",
    name: "Credential reused across trust boundaries",
    severity: "high",
    summary: "One credential authenticates four or more workloads, pipelines, or MCP servers.",
    remediation: "Mint a distinct credential per consumer before rotating the shared secret.",
    cypher: `
      MATCH (cred:Credential)
      MATCH (src)-[:AUTHENTICATES_WITH]->(cred)
      WITH cred, collect(DISTINCT coalesce(src.name, src.file_path, src.id)) AS users, count(DISTINCT src) AS fans
      WHERE fans >= 4
      OPTIONAL MATCH (cred)-[:DEFINED_IN]->(code:CodeArtifact)
      RETURN cred.id AS subject_id,
             cred.name + ' is reused across ' + toString(fans) + ' consumers' AS title,
             'Blind rotation will break every consumer in the chain' AS message,
             users AS chain,
             [cred.id] AS node_ids,
             ${fileColumns}
    `,
    async postProcess(rows) {
      return rows.map((row) => ({
        ...row,
        chain: Array.isArray(row.chain) ? [...row.chain].map(String).sort() : row.chain,
      }));
    },
  },
  {
    id: "NHIM-005",
    name: "Unverified MCP server exposes an admin tool with a hardcoded credential",
    severity: "high",
    summary: "An MCP server that is not marked verified exposes an ADMIN tool and authenticates with a hardcoded secret.",
    remediation: "Move the secret to a runtime reference, mark the server verified only after review, and downgrade the tool.",
    cypher: `
      MATCH (mcp:MCPServer {verified: false})-[:EXPOSES]->(tool:Tool)
      WHERE tool.action_type = 'ADMIN'
      MATCH (mcp)-[:AUTHENTICATES_WITH]->(cred:Credential {is_hardcoded: true})
      OPTIONAL MATCH (mcp)-[:DEFINED_IN]->(code:CodeArtifact)
      RETURN mcp.id AS subject_id,
             mcp.name + ' exposes admin tool ' + tool.name AS title,
             'Hardcoded credential ' + cred.name + ' backs an unverified admin tool' AS message,
             [mcp.name, tool.name, cred.name] AS chain,
             [mcp.id, tool.id, cred.id] AS node_ids,
             ${fileColumns}
    `,
  },
];

export const GUARDRAIL_CYPHER = `
  MATCH (agent:AIAgent)
  WHERE agent.id = $agentId OR agent.name = $agentId
  MATCH (agent)-[:USES_MCP]->(mcp:MCPServer)-[:EXPOSES]->(tool:Tool)
  WHERE tool.name = $toolName OR tool.id = $toolName
  MATCH (mcp)-[:AUTHENTICATES_WITH]->(cred:Credential)-[:GRANTS_IDENTITY]->(nhi:NHIdentity)
  MATCH (nhi)-[:CAN_ASSUME*0..3]->(elev:NHIdentity)-[:BOUND_TO]->(:Policy)-[perm:PERMITS]->(res:Resource)
  WHERE res.environment = 'PROD'
    AND res.data_classification IN ['PII', 'PCI']
    AND perm.privilege_level IN ['WRITE', 'ADMIN']
  RETURN agent.name AS agent,
         mcp.name AS mcp,
         cred.name AS credential,
         nhi.name AS identity,
         elev.name AS elevated,
         coalesce(res.name, res.arn_or_uri) AS resource
  LIMIT 1
`;

export const ALLOW_PATH_CYPHER = `
  MATCH (agent:AIAgent {name: 'docs-helper'})-[:USES_MCP]->(mcp:MCPServer)-[:EXPOSES]->(tool:Tool {name: 'search_kb'})
  MATCH (mcp)-[:AUTHENTICATES_WITH]->(cred:Credential)-[:GRANTS_IDENTITY]->(nhi:NHIdentity)-[:BOUND_TO]->(:Policy)-[:PERMITS]->(res:Resource)
  RETURN [agent.id, mcp.id, tool.id, cred.id, nhi.id, res.id] AS node_ids,
         [agent.name, mcp.name, tool.name, cred.name, nhi.name, coalesce(res.name, res.arn_or_uri)] AS chain
`;

export const GRAPH_NODES_CYPHER = `
  MATCH (n)
  WHERE NOT n:ToolDecision
  RETURN n.id AS id,
         labels(n)[0] AS label,
         coalesce(n.name, n.email, n.arn_or_uri, n.file_path, n.id) AS name,
         n.environment AS environment,
         n.data_classification AS classification,
         n.action_type AS action,
         n.status AS status
`;

export const GRAPH_EDGES_CYPHER = `
  MATCH (a)-[r]->(b)
  WHERE NOT a:ToolDecision AND NOT b:ToolDecision
  RETURN a.id AS source, b.id AS target, type(r) AS type
`;

export const DECISIONS_CYPHER = `
  MATCH (d:ToolDecision)
  RETURN d.effect AS effect, d.agent_id AS agent, d.tool_name AS tool, d.reason AS reason, d.decided_at AS decidedAt
  ORDER BY d.decided_at DESC
  LIMIT 8
`;
