import { z } from "zod";

export const EMBEDDING_DIMENSIONS = 384;
export const SNAPSHOT_VERSION = "1.0.0";
export const SHADOW_ADMIN_THRESHOLD = 0.82;

export const severitySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export type Severity = z.infer<typeof severitySchema>;

export const SEVERITY_RANK: Record<Severity, number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export const propertyValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.number()),
  z.array(z.string()),
]);
export type PropertyValue = z.infer<typeof propertyValueSchema>;

export const graphNodeSchema = z.object({
  id: z.string().min(1),
  labels: z.array(z.string().min(1)).min(1),
  properties: z.record(propertyValueSchema),
});
export type GraphNode = z.infer<typeof graphNodeSchema>;

export const graphRelationshipSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  properties: z.record(propertyValueSchema).default({}),
});
export type GraphRelationship = z.infer<typeof graphRelationshipSchema>;

export const snapshotSchema = z.object({
  version: z.literal(SNAPSHOT_VERSION),
  embedder: z.string(),
  nodes: z.array(graphNodeSchema),
  relationships: z.array(graphRelationshipSchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const LABELS = [
  "HumanOwner",
  "AIAgent",
  "MCPServer",
  "Tool",
  "Credential",
  "NHIdentity",
  "Policy",
  "Resource",
  "CodeArtifact",
  "ToolDecision",
] as const;

export const RELATIONSHIP_TYPES = [
  "OWNS",
  "USES_MCP",
  "EXPOSES",
  "AUTHENTICATES_WITH",
  "GRANTS_IDENTITY",
  "CAN_ASSUME",
  "BOUND_TO",
  "PERMITS",
  "DEFINED_IN",
  "DECIDED",
  "APPROVES",
] as const;

export interface QueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  elapsedMs: number;
}

export interface GraphBackend {
  query(cypher: string, params?: Record<string, unknown>): Promise<QueryResult>;
}

export interface Rule {
  id: string;
  name: string;
  severity: Severity;
  summary: string;
  remediation: string;
  cypher: string;
  fallbackCypher?: string;
  prepare?(backend: GraphBackend): Promise<Record<string, unknown>>;
  postProcess?(
    rows: Array<Record<string, unknown>>,
    backend: GraphBackend,
  ): Promise<Array<Record<string, unknown>>>;
}

export interface Finding {
  ruleId: string;
  ruleName: string;
  severity: Severity;
  subjectId: string;
  title: string;
  message: string;
  chain: string[];
  nodeIds: string[];
  filePath: string | null;
  lineNumber: number | null;
  fingerprint: string;
  score?: number;
}

export interface RuleError {
  ruleId: string;
  message: string;
}

export interface AuditReport {
  findings: Finding[];
  suppressed: Finding[];
  errors: RuleError[];
  elapsedMs: number;
}

export interface Suppression {
  fingerprint: string;
  until?: string;
  justification: string;
}

export interface AegisConfig {
  version: 1;
  failOn: Severity | "none";
  rules: Record<string, { enabled?: boolean; severity?: Severity }>;
  suppressions: Suppression[];
  customRulesDir?: string;
}

export const defaultConfig = (): AegisConfig => ({
  version: 1,
  failOn: "none",
  rules: {},
  suppressions: [],
});

export interface ImpactConsumer {
  id: string;
  label: string;
  name: string;
  filePath: string | null;
  lineNumber: number | null;
  injectionMethod: string | null;
}

export interface ImpactReport {
  credentialId: string;
  credentialName: string;
  fingerprint: string | null;
  hardcoded: boolean;
  ageDays: number;
  consumers: ImpactConsumer[];
  files: Array<{ filePath: string; lineNumber: number | null }>;
  identities: string[];
  resources: string[];
}

export type Privilege = "READ" | "WRITE" | "ADMIN";

export interface ReachResource {
  criticality: number;
  privilege: Privilege;
  distance: number;
}

export interface RiskInput {
  resources: ReachResource[];
  hardcoded: boolean;
  credentialAgeDays: number;
  /** Longest CAN_ASSUME chain. 0 means this identity cannot assume another. */
  assumeHops: number;
  ownerOffboarded: boolean;
  hasOwner: boolean;
}

export interface RiskBreakdown {
  score: number;
  reach: number;
  credentialHygiene: number;
  escalation: number;
  orphan: number;
  reachRaw: number;
}

export interface GuardrailDecision {
  effect: "ALLOW" | "DENY";
  agentId: string;
  toolName: string;
  /** Stable hash of the tool arguments. The same hash replays the stored decision. */
  argsHash: string;
  latencyMs: number;
  attackChain: string[];
  reason: string;
  cached: boolean;
  /** Set when a HumanOwner approval turned a stored DENY into ALLOW. */
  approvedUntil: string | null;
}

export function failsThreshold(severity: Severity, failOn: Severity | "none"): boolean {
  if (failOn === "none") return false;
  return SEVERITY_RANK[severity] >= SEVERITY_RANK[failOn];
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
