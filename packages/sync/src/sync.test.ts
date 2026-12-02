import { SNAPSHOT_VERSION, type Snapshot } from "@aegisgraph/core";
import { describe, expect, it } from "vitest";
import { syncSnapshot } from "./sync.js";

describe("syncSnapshot", () => {
  it("sends schema and merges, and keeps going when a schema statement is rejected", async () => {
    const snapshot: Snapshot = {
      version: SNAPSHOT_VERSION,
      embedder: "local",
      nodes: [{ id: "agent:docs-helper", labels: ["AIAgent"], properties: { id: "agent:docs-helper", name: "docs-helper" } }],
      relationships: [],
    };
    const statements: string[] = [];
    const result = await syncSnapshot(snapshot, {
      async run(statement) {
        if (statement.startsWith("CREATE VECTOR")) throw new Error("vector unsupported");
        statements.push(statement);
      },
    });
    expect(result.schemaSkipped).toHaveLength(1);
    expect(statements.some((statement) => statement.includes("MERGE (n:AIAgent"))).toBe(true);
    expect(result.applied).toBe(statements.length);
  });
});
