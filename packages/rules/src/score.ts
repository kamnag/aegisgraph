import { blastRadiusScore, type GraphBackend, type Privilege, type RiskBreakdown } from "@aegisgraph/core";

export interface IdentityScore {
  id: string;
  name: string;
  breakdown: RiskBreakdown;
}

function asNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  return 0;
}

function privilege(value: unknown): Privilege {
  if (value === "ADMIN" || value === "WRITE" || value === "READ") return value;
  return "READ";
}

export async function scoreIdentities(backend: GraphBackend): Promise<IdentityScore[]> {
  const identities = await backend.query(
    `MATCH (n:NHIdentity)
     OPTIONAL MATCH (human:HumanOwner)-[:OWNS]->(n)
     WITH n, collect(human.status) AS statuses
     OPTIONAL MATCH (cred:Credential)-[:GRANTS_IDENTITY]->(n)
     WITH n, statuses, max(CASE WHEN cred.is_hardcoded THEN 1 ELSE 0 END) AS hardcoded, max(cred.age_days) AS age
     OPTIONAL MATCH path = (n)-[:CAN_ASSUME*1..4]->(:NHIdentity)
     RETURN n.id AS id, n.name AS name, statuses,
            hardcoded AS hardcoded, age AS age, max(length(path)) AS hops`,
  );
  const reaches = await backend.query(
    `MATCH path = (n:NHIdentity)-[:CAN_ASSUME*0..4]->(:NHIdentity)-[:BOUND_TO]->(:Policy)-[perm:PERMITS]->(res:Resource)
     RETURN n.id AS id, res.criticality AS criticality, perm.privilege_level AS privilege,
            size([rel IN relationships(path) WHERE type(rel) = 'CAN_ASSUME']) + 1 AS distance`,
  );
  const resources = new Map<string, Array<{ criticality: number; privilege: Privilege; distance: number }>>();
  for (const row of reaches.rows) {
    const id = String(row.id);
    const list = resources.get(id) ?? [];
    list.push({
      criticality: asNumber(row.criticality),
      privilege: privilege(row.privilege),
      distance: Math.max(1, asNumber(row.distance)),
    });
    resources.set(id, list);
  }
  const scores: IdentityScore[] = identities.rows.map((row) => {
    const statuses = Array.isArray(row.statuses) ? row.statuses.map(String) : [];
    const breakdown = blastRadiusScore({
      resources: resources.get(String(row.id)) ?? [],
      hardcoded: asNumber(row.hardcoded) > 0,
      credentialAgeDays: asNumber(row.age),
      assumeHops: asNumber(row.hops),
      ownerOffboarded: statuses.includes("OFFBOARDED"),
      hasOwner: statuses.some((status) => status === "ACTIVE" || status === "OFFBOARDED"),
    });
    return { id: String(row.id), name: String(row.name ?? row.id), breakdown };
  });
  scores.sort((left, right) => right.breakdown.score - left.breakdown.score || left.name.localeCompare(right.name));
  if (scores.length > 0) {
    await backend.query("UNWIND $rows AS row MATCH (n:NHIdentity {id: row.id}) SET n.risk_score = row.score", {
      rows: scores.map((score) => ({ id: score.id, score: score.breakdown.score })),
    });
  }
  return scores;
}
