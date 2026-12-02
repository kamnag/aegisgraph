import { ids } from "@aegisgraph/core";
import { codeArtifact, emptyFragment, lineOf, makeEdge, makeNode, type Fragment } from "../model.js";

interface AgentSpec {
  name?: string;
  framework?: string;
  autonomy_level?: string;
  owner?: string;
  mcp_servers?: string[];
}

export function parseAgents(file: string, text: string): Fragment {
  const fragment = emptyFragment();
  let parsed: { agents?: AgentSpec[] };
  try {
    parsed = JSON.parse(text) as { agents?: AgentSpec[] };
  } catch (error) {
    fragment.diagnostics.push({ level: "error", file, message: error instanceof Error ? error.message : String(error) });
    return fragment;
  }
  for (const agent of parsed.agents ?? []) {
    if (!agent.name) continue;
    const line = lineOf(text, `"${agent.name}"`);
    const agentId = ids.agent(agent.name);
    const autonomy = agent.autonomy_level === "AUTONOMOUS" ? "AUTONOMOUS" : "READ_ONLY";
    const code = ids.code(file, line);
    fragment.nodes.push(
      makeNode(agentId, "AIAgent", {
        name: agent.name,
        framework: agent.framework ?? "unknown",
        autonomy_level: autonomy,
      }),
      codeArtifact(file, line, "registry"),
    );
    fragment.relationships.push(makeEdge("DEFINED_IN", agentId, code));
    if (agent.owner) {
      const humanId = ids.human(agent.owner);
      fragment.nodes.push(
        makeNode(humanId, "HumanOwner", {
          name: agent.owner,
          email: agent.owner.toLowerCase(),
          team: "unknown",
          status: "ACTIVE",
        }),
      );
      fragment.relationships.push(makeEdge("OWNS", humanId, agentId));
    }
    for (const server of agent.mcp_servers ?? []) {
      const serverId = ids.mcp(server);
      fragment.nodes.push(makeNode(serverId, "MCPServer", { name: server }));
      fragment.relationships.push(makeEdge("USES_MCP", agentId, serverId));
    }
  }
  return fragment;
}
