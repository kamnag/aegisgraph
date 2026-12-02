import type { GraphBackend, ImpactConsumer, ImpactReport } from "@aegisgraph/core";

function text(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return null;
}

export async function credentialImpact(backend: GraphBackend, name: string): Promise<ImpactReport | null> {
  const found = await backend.query(
    `MATCH (cred:Credential)
     WHERE cred.name = $name OR cred.id = $name OR cred.fingerprint_sha256 = $name OR cred.id = 'credential:' + $name
     RETURN cred.id AS id, cred.name AS name, cred.fingerprint_sha256 AS fingerprint,
            cred.is_hardcoded AS hardcoded, cred.age_days AS age
     LIMIT 1`,
    { name },
  );
  const credential = found.rows[0];
  if (!credential) return null;
  const id = String(credential.id);
  const consumers = await backend.query(
    `MATCH (src)-[auth:AUTHENTICATES_WITH]->(cred:Credential {id: $id})
     RETURN src.id AS id, labels(src)[0] AS label, coalesce(src.name, src.file_path, src.id) AS name,
            src.file_path AS filePath, src.line_number AS lineNumber, auth.injection_method AS injection`,
    { id },
  );
  const files = await backend.query(
    `MATCH (cred:Credential {id: $id})-[:DEFINED_IN]->(code:CodeArtifact)
     RETURN code.file_path AS filePath, code.line_number AS lineNumber`,
    { id },
  );
  const downstream = await backend.query(
    `MATCH (cred:Credential {id: $id})-[:GRANTS_IDENTITY]->(nhi:NHIdentity)
     OPTIONAL MATCH (nhi)-[:CAN_ASSUME*0..3]->(elev:NHIdentity)-[:BOUND_TO]->(:Policy)-[:PERMITS]->(res:Resource)
     RETURN collect(DISTINCT nhi.name) AS identities, collect(DISTINCT coalesce(res.name, res.arn_or_uri)) AS resources`,
    { id },
  );
  const downstreamRow = downstream.rows[0] ?? {};
  return {
    credentialId: id,
    credentialName: String(credential.name),
    fingerprint: text(credential.fingerprint),
    hardcoded: credential.hardcoded === true,
    ageDays: typeof credential.age === "number" ? credential.age : Number(credential.age ?? 0),
    consumers: consumers.rows.map((row) => ({
      id: String(row.id),
      label: String(row.label ?? ""),
      name: String(row.name ?? row.id),
      filePath: text(row.filePath),
      lineNumber: typeof row.lineNumber === "number" ? row.lineNumber : row.lineNumber == null ? null : Number(row.lineNumber),
      injectionMethod: text(row.injection),
    })) satisfies ImpactConsumer[],
    files: files.rows
      .map((row) => ({
        filePath: String(row.filePath ?? ""),
        lineNumber: typeof row.lineNumber === "number" ? row.lineNumber : row.lineNumber == null ? null : Number(row.lineNumber),
      }))
      .filter((file) => file.filePath.length > 0),
    identities: Array.isArray(downstreamRow.identities) ? downstreamRow.identities.map(String).filter(Boolean) : [],
    resources: Array.isArray(downstreamRow.resources) ? downstreamRow.resources.map(String).filter((item) => item && item !== "null") : [],
  };
}
