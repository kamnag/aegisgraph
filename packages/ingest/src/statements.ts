import { schemaStatements, type Snapshot } from "@aegisgraph/core";

export interface BoundStatement {
  statement: string;
  params: Record<string, unknown>;
}

function chunks<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) batches.push(items.slice(index, index + size));
  return batches;
}

/** Schema and batched MERGE statements shared by the Node loader and the WASM explorer. */
export function loadStatements(snapshot: Snapshot): BoundStatement[] {
  const statements: BoundStatement[] = schemaStatements().map((statement) => ({ statement, params: {} }));
  const labels = [...new Set(snapshot.nodes.flatMap((node) => node.labels))].sort();
  for (const label of labels) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(label)) {
      throw new Error(`refusing to interpolate label ${label}`);
    }
    const rows = snapshot.nodes
      .filter((node) => node.labels.includes(label))
      .map((node) => ({ id: node.id, props: node.properties }));
    for (const batch of chunks(rows, 25)) {
      statements.push({
        statement: `UNWIND $rows AS row MERGE (n:${label} {id: row.id}) SET n += row.props`,
        params: { rows: batch },
      });
    }
  }
  const types = [...new Set(snapshot.relationships.map((relationship) => relationship.type))].sort();
  for (const type of types) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(type)) throw new Error(`refusing to interpolate relationship ${type}`);
    const rows = snapshot.relationships
      .filter((relationship) => relationship.type === type)
      .map((relationship) => ({
        id: relationship.id,
        from: relationship.from,
        to: relationship.to,
        props: { ...relationship.properties, id: relationship.id },
      }));
    for (const batch of chunks(rows, 40)) {
      statements.push({
        statement: `UNWIND $rows AS row MATCH (a {id: row.from}), (b {id: row.to}) MERGE (a)-[r:${type} {id: row.id}]->(b) SET r += row.props`,
        params: { rows: batch },
      });
    }
  }
  return statements;
}
