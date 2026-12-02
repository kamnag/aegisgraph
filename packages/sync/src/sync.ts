import type { Snapshot } from "@aegisgraph/core";
import { loadStatements } from "@aegisgraph/ingest";

export interface CypherRunner {
  run(statement: string, params?: Record<string, unknown>): Promise<void>;
}

export interface SyncResult {
  applied: number;
  schemaSkipped: string[];
}

/** Idempotent MERGE of a snapshot. Schema statements that the target rejects are skipped. */
export async function syncSnapshot(snapshot: Snapshot, runner: CypherRunner): Promise<SyncResult> {
  const schemaSkipped: string[] = [];
  let applied = 0;
  for (const statement of loadStatements(snapshot)) {
    const isSchema = Object.keys(statement.params).length === 0;
    try {
      await runner.run(statement.statement, statement.params);
      applied += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isSchema) throw error;
      schemaSkipped.push(message.split("\n")[0] ?? message);
    }
  }
  return { applied, schemaSkipped };
}

export interface Neo4jTarget {
  uri: string;
  username: string;
  password: string;
  database?: string;
}

export async function syncToNeo4j(snapshot: Snapshot, target: Neo4jTarget): Promise<SyncResult> {
  const neo4j = await import("neo4j-driver");
  const driver = neo4j.driver(target.uri, neo4j.auth.basic(target.username, target.password));
  const session = driver.session(target.database ? { database: target.database } : undefined);
  try {
    return await syncSnapshot(snapshot, {
      async run(statement, params) {
        await session.run(statement, params ?? {});
      },
    });
  } finally {
    await session.close();
    await driver.close();
  }
}
