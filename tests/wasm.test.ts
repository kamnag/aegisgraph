import { SNAPSHOT_VERSION, type Snapshot } from "@aegisgraph/core";
import { loadStatements } from "@aegisgraph/ingest";
import { RelateStore } from "@aegisgraph/ingest/node";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const snapshot: Snapshot = {
  version: SNAPSHOT_VERSION,
  embedder: "hash",
  nodes: [
    { id: "agent:docs-helper", labels: ["AIAgent"], properties: { id: "agent:docs-helper", name: "docs-helper", framework: "vercel-ai-sdk", autonomy_level: "READ_ONLY" } },
    { id: "mcp:kb-mcp", labels: ["MCPServer"], properties: { id: "mcp:kb-mcp", name: "kb-mcp", transport: "stdio", verified: true } },
  ],
  relationships: [
    { id: "USES_MCP:agent:docs-helper->mcp:kb-mcp", type: "USES_MCP", from: "agent:docs-helper", to: "mcp:kb-mcp", properties: {} },
  ],
};

describe("node and wasm backends", () => {
  it("answer the same Cypher for a snapshot", async () => {
    const store = RelateStore.open(":memory:");
    store.load(snapshot);
    const nodeRows = (await store.backend().query("MATCH (a:AIAgent)-[:USES_MCP]->(m) RETURN a.name AS agent, m.name AS mcp ORDER BY agent")).rows;

    const require = createRequire(import.meta.url);
    const wasm = await import("@relate/relate-wasm");
    await wasm.default(readFileSync(require.resolve("@relate/relate-wasm/relate_bg.wasm")));
    const db = new wasm.RelateDb();
    for (const statement of loadStatements(snapshot)) {
      const envelope = JSON.parse(db.execute(statement.statement, JSON.stringify(statement.params))) as { error?: string | null };
      if (envelope.error && Object.keys(statement.params).length > 0) throw new Error(envelope.error);
    }
    const wasmEnvelope = JSON.parse(db.execute("MATCH (a:AIAgent)-[:USES_MCP]->(m) RETURN a.name AS agent, m.name AS mcp ORDER BY agent", null)) as {
      error?: string | null;
      rows?: Array<Record<string, unknown>>;
    };
    expect(wasmEnvelope.error ?? null).toBeNull();
    expect(wasmEnvelope.rows).toEqual(nodeRows);
  });
});
