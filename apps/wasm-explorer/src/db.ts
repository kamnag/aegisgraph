import type { GraphBackend, QueryResult, Snapshot } from "@aegisgraph/core";

interface ResponseBody {
  id: number;
  ok: boolean;
  elapsedMs: number;
  networkRequests: number;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  warnings?: string[];
  error?: string;
}

export class ExplorerDb {
  readonly networkRequests = 0;
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, (value: ResponseBody) => void>();

  constructor() {
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (event: MessageEvent<ResponseBody>) => {
      const resolve = this.pending.get(event.data.id);
      if (!resolve) return;
      this.pending.delete(event.data.id);
      resolve(event.data);
    };
  }

  private call(message: Record<string, unknown>): Promise<ResponseBody> {
    const id = this.next++;
    const response = new Promise<ResponseBody>((resolve) => this.pending.set(id, resolve));
    this.worker.postMessage({ id, ...message });
    return response;
  }

  async load(snapshot: Snapshot): Promise<string[]> {
    const response = await this.call({ type: "load", snapshot });
    if (!response.ok) throw new Error(response.error ?? "load failed");
    return response.warnings ?? [];
  }

  async persist(): Promise<void> {
    const response = await this.call({ type: "opfs" });
    if (!response.ok) throw new Error(response.error ?? "browser storage failed");
  }

  async query(cypher: string, params?: Record<string, unknown>): Promise<QueryResult> {
    const response = await this.call({ type: "query", cypher, params });
    if (!response.ok) throw new Error(response.error ?? "query failed");
    return { columns: response.columns ?? [], rows: response.rows ?? [], elapsedMs: response.elapsedMs };
  }

  backend(): GraphBackend {
    return { query: (cypher, params) => this.query(cypher, params) };
  }
}
