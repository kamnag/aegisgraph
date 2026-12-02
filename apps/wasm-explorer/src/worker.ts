import type { Snapshot } from "@aegisgraph/core";
import { loadStatements } from "@aegisgraph/ingest";
import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";

interface Envelope {
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  error?: string | null;
}

let db: RelateDb | null = null;
let snapshot: Snapshot | null = null;
let ready: Promise<void> | null = null;

function boot(): Promise<void> {
  ready ??= init(wasmUrl).then(() => undefined);
  return ready;
}

function execute(statement: string, params?: Record<string, unknown>): Envelope {
  if (!db) throw new Error("database is not open");
  const raw = db.execute(statement, params ? JSON.stringify(params) : null);
  return JSON.parse(raw) as Envelope;
}

async function load(next: Snapshot, persistent: boolean): Promise<string[]> {
  await boot();
  db = persistent ? await RelateDb.open("opfs://aegisgraph") : new RelateDb();
  if (persistent) db.reset();
  snapshot = next;
  const warnings: string[] = [];
  for (const statement of loadStatements(next)) {
    const envelope = execute(statement.statement, statement.params);
    if (envelope.error) {
      if (Object.keys(statement.params).length === 0) warnings.push(envelope.error);
      else throw new Error(envelope.error);
    }
  }
  return warnings;
}

self.onmessage = (event: MessageEvent) => {
  const message = event.data as {
    id: number;
    type: "load" | "query" | "opfs";
    snapshot?: Snapshot;
    cypher?: string;
    params?: Record<string, unknown>;
  };
  const started = performance.now();
  const finish = (body: Record<string, unknown>) => {
    self.postMessage({ id: message.id, elapsedMs: performance.now() - started, networkRequests: 0, ...body });
  };
  void (async () => {
    try {
      if (message.type === "load" && message.snapshot) {
        const warnings = await load(message.snapshot, false);
        finish({ ok: true, warnings });
        return;
      }
      if (message.type === "opfs") {
        if (!snapshot) throw new Error("load a snapshot before saving to browser storage");
        const warnings = await load(snapshot, true);
        finish({ ok: true, warnings });
        return;
      }
      if (!db) throw new Error("load a graph first");
      const envelope = execute(message.cypher ?? "RETURN 1", message.params);
      if (envelope.error) throw new Error(envelope.error);
      finish({ ok: true, columns: envelope.columns ?? [], rows: envelope.rows ?? [] });
    } catch (error) {
      finish({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  })();
};
