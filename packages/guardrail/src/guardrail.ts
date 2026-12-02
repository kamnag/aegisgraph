import type { GraphBackend, GuardrailDecision } from "@aegisgraph/core";
import { RelateStore } from "@aegisgraph/ingest/node";
import { GUARDRAIL_CYPHER } from "@aegisgraph/rules";
import { statSync } from "node:fs";

export class AegisDeniedError extends Error {
  readonly decision: GuardrailDecision;

  constructor(decision: GuardrailDecision) {
    super(decision.reason);
    this.name = "AegisDeniedError";
    this.decision = decision;
  }
}

export interface GuardrailOptions {
  /** When the check itself throws, deny the call. Default true. */
  failClosed?: boolean;
}

function text(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  return null;
}

function chainFrom(row: Record<string, unknown>): string[] {
  const values = [row.agent, row.mcp, row.credential, row.identity, row.elevated, row.resource];
  const chain: string[] = [];
  for (const value of values) {
    const item = text(value);
    if (!item || chain[chain.length - 1] === item) continue;
    chain.push(item);
  }
  return chain;
}

/**
 * Read-only policy check embedded in the agent process.
 * Relate answers the variable-length traversal in-process; nothing leaves the machine.
 */
export class AegisRuntimeGuardrail {
  private readonly cache = new Map<string, GuardrailDecision>();
  private seenRevision = -1;

  private constructor(
    private readonly backend: GraphBackend,
    private readonly path: string | null,
    private readonly failClosed: boolean,
  ) {}

  static open(path: string, options?: GuardrailOptions): AegisRuntimeGuardrail {
    const store = RelateStore.open(path, { readOnly: true });
    return new AegisRuntimeGuardrail(store.backend(), path, options?.failClosed !== false);
  }

  static fromBackend(backend: GraphBackend, options?: GuardrailOptions): AegisRuntimeGuardrail {
    return new AegisRuntimeGuardrail(backend, null, options?.failClosed !== false);
  }

  async check(agentId: string, toolName: string, options?: { useCache?: boolean }): Promise<GuardrailDecision> {
    const revision = this.revision();
    if (revision !== this.seenRevision) {
      this.cache.clear();
      this.seenRevision = revision;
    }
    const key = `${agentId}\u0000${toolName}`;
    const useCache = options?.useCache !== false;
    const cached = this.cache.get(key);
    if (useCache && cached) return { ...cached, cached: true };

    const started = performance.now();
    try {
      const result = await this.backend.query(GUARDRAIL_CYPHER, { agentId, toolName });
      const row = result.rows[0];
      const attackChain = row ? chainFrom(row) : [];
      const decision: GuardrailDecision = row
        ? {
            effect: "DENY",
            agentId,
            toolName,
            latencyMs: result.elapsedMs,
            attackChain,
            reason: `Blocked ${toolName}: ${attackChain.join(" → ")}`,
            cached: false,
          }
        : {
            effect: "ALLOW",
            agentId,
            toolName,
            latencyMs: result.elapsedMs,
            attackChain: [],
            reason: `${agentId} may call ${toolName}`,
            cached: false,
          };
      this.cache.set(key, decision);
      return decision;
    } catch (error) {
      const decision: GuardrailDecision = {
        effect: this.failClosed ? "DENY" : "ALLOW",
        agentId,
        toolName,
        latencyMs: performance.now() - started,
        attackChain: [],
        reason: this.failClosed
          ? `Guardrail failed closed: ${error instanceof Error ? error.message : String(error)}`
          : `Guardrail failed open: ${error instanceof Error ? error.message : String(error)}`,
        cached: false,
      };
      return decision;
    }
  }

  private revision(): number {
    if (!this.path) return 0;
    try {
      return statSync(this.path).mtimeMs;
    } catch {
      return 0;
    }
  }
}

type ExecutableTool<Args extends unknown[]> = {
  execute?: (...args: Args) => Promise<unknown> | unknown;
};

/**
 * Wrap a Vercel AI SDK tool so `execute` cannot run when the agent's MCP
 * credential can reach production PII or PCI with write or admin privilege.
 */
export function withAegisGuard<Tool extends ExecutableTool<never[]>>(
  guard: AegisRuntimeGuardrail,
  agentId: string,
  toolName: string,
  baseTool: Tool,
): Tool {
  if (!baseTool.execute) return baseTool;
  const execute = baseTool.execute;
  return {
    ...baseTool,
    execute: async (...args: never[]) => {
      const decision = await guard.check(agentId, toolName);
      if (decision.effect === "DENY") throw new AegisDeniedError(decision);
      return execute(...args);
    },
  };
}
