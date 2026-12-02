import { sha256Hex } from "./sha256.js";
import type {
  AegisConfig,
  AuditReport,
  Finding,
  GraphBackend,
  Rule,
  Severity,
} from "./types.js";
import { defaultConfig, todayIso } from "./types.js";

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return null;
}

function asChain(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const chain: string[] = [];
  for (const item of value) {
    const text = asString(item);
    if (!text || chain[chain.length - 1] === text) continue;
    chain.push(text);
  }
  return chain;
}

function asNodeIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => asString(item)).filter((item): item is string => item !== null);
}

function asLine(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  return null;
}

export function findingFingerprint(ruleId: string, subjectId: string, chain: string[]): string {
  return sha256Hex([ruleId, subjectId, ...chain].join("|"));
}

export function rowToFinding(rule: Rule, row: Record<string, unknown>): Finding | null {
  const subjectId = asString(row.subject_id) ?? asString(row.subjectId);
  const title = asString(row.title);
  if (!subjectId || !title) return null;
  const chain = asChain(row.chain);
  const message = asString(row.message) ?? title;
  const score = typeof row.score === "number" ? row.score : undefined;
  return {
    ruleId: rule.id,
    ruleName: rule.name,
    severity: rule.severity,
    subjectId,
    title,
    message,
    chain,
    nodeIds: asNodeIds(row.node_ids ?? row.nodeIds),
    filePath: asString(row.file_path ?? row.filePath),
    lineNumber: asLine(row.line_number ?? row.lineNumber),
    fingerprint: findingFingerprint(rule.id, subjectId, chain),
    ...(score === undefined ? {} : { score }),
  };
}

function isSuppressed(finding: Finding, config: AegisConfig): boolean {
  const today = todayIso();
  return config.suppressions.some((suppression) => {
    if (suppression.fingerprint !== finding.fingerprint) return false;
    if (suppression.until && suppression.until < today) return false;
    return true;
  });
}

function applyRuleConfig(rule: Rule, config: AegisConfig): Rule | null {
  const override = config.rules[rule.id];
  if (override?.enabled === false) return null;
  if (!override?.severity) return rule;
  return { ...rule, severity: override.severity };
}

async function runQuery(backend: GraphBackend, cypher: string, params: Record<string, unknown>) {
  return backend.query(cypher, params);
}

export async function runAudit(
  backend: GraphBackend,
  rules: Rule[],
  config: AegisConfig = defaultConfig(),
): Promise<AuditReport> {
  const started = performance.now();
  const findings: Finding[] = [];
  const suppressed: Finding[] = [];
  const errors: AuditReport["errors"] = [];
  const seen = new Set<string>();

  for (const original of rules) {
    const rule = applyRuleConfig(original, config);
    if (!rule) continue;
    try {
      const params = rule.prepare ? await rule.prepare(backend) : {};
      let result;
      try {
        result = await runQuery(backend, rule.cypher, params);
      } catch (error) {
        if (!rule.fallbackCypher) throw error;
        result = await runQuery(backend, rule.fallbackCypher, params);
      }
      const rows = rule.postProcess ? await rule.postProcess(result.rows, backend) : result.rows;
      for (const row of rows) {
        const finding = rowToFinding(rule, row);
        if (!finding || seen.has(finding.fingerprint)) continue;
        seen.add(finding.fingerprint);
        if (isSuppressed(finding, config)) suppressed.push(finding);
        else findings.push(finding);
      }
    } catch (error) {
      errors.push({
        ruleId: rule.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  findings.sort(compareFindings);
  return {
    findings,
    suppressed,
    errors,
    elapsedMs: performance.now() - started,
  };
}

function compareFindings(left: Finding, right: Finding): number {
  const rank: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
  const bySeverity = rank[right.severity] - rank[left.severity];
  if (bySeverity !== 0) return bySeverity;
  return left.ruleId.localeCompare(right.ruleId) || left.title.localeCompare(right.title);
}

export interface DiffReport {
  added: Finding[];
  removed: Finding[];
  unchanged: Finding[];
}

export function diffFindings(base: Finding[], head: Finding[]): DiffReport {
  const baseByFingerprint = new Map(base.map((finding) => [finding.fingerprint, finding]));
  const headByFingerprint = new Map(head.map((finding) => [finding.fingerprint, finding]));
  const added: Finding[] = [];
  const removed: Finding[] = [];
  const unchanged: Finding[] = [];
  for (const finding of head) {
    if (baseByFingerprint.has(finding.fingerprint)) unchanged.push(finding);
    else added.push(finding);
  }
  for (const finding of base) {
    if (!headByFingerprint.has(finding.fingerprint)) removed.push(finding);
  }
  return { added, removed, unchanged };
}
