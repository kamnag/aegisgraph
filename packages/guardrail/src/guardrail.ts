import { sha256Hex, todayIso, type GraphBackend, type GuardrailDecision } from "@aegisgraph/core";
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
  /** Write each decision into the Relate store. Default true. A read-only store skips the write. */
  record?: boolean;
}

export interface ApprovalInput {
  agentId: string;
  toolName: string;
  until: string;
  justification: string;
  ownerEmail?: string;
}

const BASIS_CYPHER = `
  MATCH (n)
  WHERE NOT n:ToolDecision
  WITH n ORDER BY n.id
  WITH collect(n.id + '|' + coalesce(toString(n.status), '') + '|' + coalesce(toString(n.verified), '') + '|' + coalesce(toString(n.is_hardcoded), '') + '|' + coalesce(n.environment, '')) AS nodes
  MATCH (a)-[r]->(b)
  WHERE type(r) <> 'DECIDED' AND type(r) <> 'APPROVES'
  WITH nodes, r, a, b ORDER BY a.id, type(r), b.id
  RETURN nodes, collect(type(r) + ':' + a.id + '->' + b.id + ':' + coalesce(r.privilege_level, '')) AS edges
`;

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

function stable(value: unknown): string {
  if (value === undefined || value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`).join(",")}}`;
}

export function argsHash(args: unknown): string {
  return sha256Hex(stable(args)).slice(0, 16);
}

function asChain(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * Policy check embedded in the agent process.
 * Each allow or deny is stored on the agent in the Relate file.
 * The same agent, tool, and arguments replay that decision until the access graph changes.
 * A DENY stays until the human who owns the agent approves it, and that approval expires.
 */
export class AegisRuntimeGuardrail {
  private readonly cache = new Map<string, GuardrailDecision>();
  private seenRevision = -1;

  private constructor(
    private readonly backend: GraphBackend,
    private readonly path: string | null,
    private readonly failClosed: boolean,
    private readonly record: boolean,
  ) {}

  static open(path: string, options?: GuardrailOptions): AegisRuntimeGuardrail {
    const record = options?.record !== false;
    const store = RelateStore.open(path, record ? undefined : { readOnly: true });
    return new AegisRuntimeGuardrail(store.backend(), path, options?.failClosed !== false, record);
  }

  static fromBackend(backend: GraphBackend, options?: GuardrailOptions): AegisRuntimeGuardrail {
    return new AegisRuntimeGuardrail(backend, null, options?.failClosed !== false, options?.record !== false);
  }

  async check(agentId: string, toolName: string, options?: { useCache?: boolean; args?: unknown }): Promise<GuardrailDecision> {
    const revision = this.revision();
    if (revision !== this.seenRevision) {
      this.cache.clear();
      this.seenRevision = revision;
    }
    const hash = argsHash(options?.args);
    const key = `${agentId}\u0000${toolName}\u0000${hash}`;
    const useCache = options?.useCache !== false;
    const cached = this.cache.get(key);
    if (useCache && cached) return this.withApproval({ ...cached, cached: true });

    const started = performance.now();
    try {
      const basis = await this.basis();
      if (useCache) {
        const stored = await this.readStored(agentId, toolName, hash);
        if (stored && stored.basis === basis) return this.withApproval({ ...stored.decision, cached: true });
      }
      const result = await this.backend.query(GUARDRAIL_CYPHER, { agentId, toolName });
      const row = result.rows[0];
      const attackChain = row ? chainFrom(row) : [];
      const decision: GuardrailDecision = row
        ? {
            effect: "DENY",
            agentId,
            toolName,
            argsHash: hash,
            latencyMs: result.elapsedMs,
            attackChain,
            reason: `Blocked ${toolName}: ${attackChain.join(" → ")}`,
            cached: false,
            approvedUntil: null,
          }
        : {
            effect: "ALLOW",
            agentId,
            toolName,
            argsHash: hash,
            latencyMs: result.elapsedMs,
            attackChain: [],
            reason: `${agentId} may call ${toolName}`,
            cached: false,
            approvedUntil: null,
          };
      if (this.record) await this.writeDecision(decision, basis);
      this.cache.set(key, decision);
      return this.withApproval(decision);
    } catch (error) {
      const decision: GuardrailDecision = {
        effect: this.failClosed ? "DENY" : "ALLOW",
        agentId,
        toolName,
        argsHash: hash,
        latencyMs: performance.now() - started,
        attackChain: [],
        reason: this.failClosed
          ? `Guardrail failed closed: ${error instanceof Error ? error.message : String(error)}`
          : `Guardrail failed open: ${error instanceof Error ? error.message : String(error)}`,
        cached: false,
        approvedUntil: null,
      };
      return decision;
    }
  }

  private async withApproval(decision: GuardrailDecision): Promise<GuardrailDecision> {
    if (decision.effect !== "DENY") return decision;
    const approval = await this.activeApproval(decision.agentId, decision.toolName, decision.argsHash);
    if (!approval) return decision;
    return {
      ...decision,
      effect: "ALLOW",
      approvedUntil: approval.until,
      reason: `Approved by ${approval.email} until ${approval.until}`,
    };
  }

  private async basis(): Promise<string> {
    const result = await this.backend.query(BASIS_CYPHER);
    const row = result.rows[0];
    return sha256Hex(stable(row ?? {}));
  }

  private decisionId(agentId: string, toolName: string, hash: string): string {
    return `decision:${agentId}:${toolName}:${hash}`;
  }

  private async readStored(agentId: string, toolName: string, hash: string): Promise<{ basis: string; decision: GuardrailDecision } | null> {
    const result = await this.backend.query(
      `MATCH (d:ToolDecision {id: $id})
       RETURN d.effect AS effect, d.reason AS reason, d.attack_chain AS attackChain, d.basis AS basis, d.latency_ms AS latencyMs`,
      { id: this.decisionId(agentId, toolName, hash) },
    );
    const row = result.rows[0];
    if (!row || typeof row.basis !== "string") return null;
    const effect = row.effect === "ALLOW" ? "ALLOW" : "DENY";
    return {
      basis: row.basis,
      decision: {
        effect,
        agentId,
        toolName,
        argsHash: hash,
        latencyMs: typeof row.latencyMs === "number" ? row.latencyMs : 0,
        attackChain: asChain(row.attackChain),
        reason: typeof row.reason === "string" ? row.reason : "",
        cached: true,
        approvedUntil: null,
      },
    };
  }

  private async activeApproval(agentId: string, toolName: string, hash: string): Promise<{ email: string; until: string } | null> {
    const result = await this.backend.query(
      `MATCH (owner:HumanOwner)-[:OWNS]->(agent:AIAgent)
       WHERE agent.id = $agentId OR agent.name = $agentId
       MATCH (owner)-[a:APPROVES]->(d:ToolDecision {id: $id})
       WHERE a.until >= $today
       RETURN owner.email AS email, a.until AS until
       LIMIT 1`,
      { agentId, id: this.decisionId(agentId, toolName, hash), today: todayIso() },
    );
    const row = result.rows[0];
    if (!row || typeof row.email !== "string" || typeof row.until !== "string") return null;
    return { email: row.email, until: row.until };
  }

  private async writeDecision(decision: GuardrailDecision, basis: string): Promise<void> {
    const id = this.decisionId(decision.agentId, decision.toolName, decision.argsHash);
    try {
      await this.backend.query(
        `MERGE (d:ToolDecision {id: $id})
         SET d.effect = $effect,
             d.agent_id = $agentId,
             d.tool_name = $toolName,
             d.args_hash = $argsHash,
             d.attack_chain = $attackChain,
             d.reason = $reason,
             d.basis = $basis,
             d.latency_ms = $latencyMs,
             d.decided_at = $decidedAt,
             d.name = $name
         WITH d
         MATCH (agent:AIAgent)
         WHERE agent.id = $agentId OR agent.name = $agentId
         MERGE (agent)-[r:DECIDED {id: $edgeId}]->(d)
         SET r.id = $edgeId`,
        {
          id,
          effect: decision.effect,
          agentId: decision.agentId,
          toolName: decision.toolName,
          argsHash: decision.argsHash,
          attackChain: decision.attackChain,
          reason: decision.reason,
          basis,
          latencyMs: decision.latencyMs,
          decidedAt: new Date().toISOString(),
          name: `${decision.agentId} ${decision.toolName}`,
          edgeId: `DECIDED:${decision.agentId}->${id}`,
        },
      );
    } catch {
      // A read-only store cannot record the decision. The check result still stands.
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

export async function approveToolCall(backend: GraphBackend, input: ApprovalInput): Promise<{ owner: string; decisions: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.until)) throw new Error("--until must be YYYY-MM-DD");
  const owners = await backend.query(
    `MATCH (owner:HumanOwner)-[:OWNS]->(agent:AIAgent)
     WHERE agent.id = $agentId OR agent.name = $agentId
     RETURN owner.email AS email, owner.id AS id`,
    { agentId: input.agentId },
  );
  const matches = owners.rows.filter((row) => typeof row.email === "string" && typeof row.id === "string");
  const owner = input.ownerEmail
    ? matches.find((row) => String(row.email).toLowerCase() === input.ownerEmail?.toLowerCase())
    : matches.length === 1
      ? matches[0]
      : undefined;
  if (!owner) {
    throw new Error(
      matches.length === 0
        ? `No human owner is linked to ${input.agentId}`
        : `Pass --by with one of: ${matches.map((row) => row.email).join(", ")}`,
    );
  }
  const decisions = await backend.query(
    `MATCH (d:ToolDecision)
     WHERE d.agent_id = $agentId AND d.tool_name = $toolName
     RETURN d.id AS id`,
    { agentId: input.agentId, toolName: input.toolName },
  );
  if (decisions.rows.length === 0) throw new Error(`No stored decision for ${input.agentId} calling ${input.toolName}. Run aegis check first.`);
  for (const row of decisions.rows) {
    const decisionId = String(row.id);
    const edgeId = `APPROVES:${owner.id}->${decisionId}`;
    await backend.query(
      `MATCH (owner:HumanOwner {id: $ownerId}), (d:ToolDecision {id: $decisionId})
       MERGE (owner)-[a:APPROVES {id: $edgeId}]->(d)
       SET a.until = $until, a.justification = $justification, a.id = $edgeId`,
      { ownerId: owner.id, decisionId, edgeId, until: input.until, justification: input.justification },
    );
  }
  return { owner: String(owner.email), decisions: decisions.rows.length };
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
      const decision = await guard.check(agentId, toolName, { args });
      if (decision.effect === "DENY") throw new AegisDeniedError(decision);
      return execute(...args);
    },
  };
}
