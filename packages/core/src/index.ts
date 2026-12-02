export { cosineSimilarity, asNumberArray } from "./cosine.js";
export { diffFindings, findingFingerprint, rowToFinding, runAudit } from "./engine.js";
export type { DiffReport } from "./engine.js";
export { ids } from "./ids.js";
export { blastRadiusScore, PRIVILEGE_WEIGHT } from "./risk.js";
export { FULLTEXT_INDEX, schemaStatements, VECTOR_INDEX } from "./schema.js";
export { sha256Hex } from "./sha256.js";
export {
  defaultConfig,
  EMBEDDING_DIMENSIONS,
  failsThreshold,
  LABELS,
  RELATIONSHIP_TYPES,
  SEVERITY_RANK,
  SHADOW_ADMIN_THRESHOLD,
  SNAPSHOT_VERSION,
  graphNodeSchema,
  graphRelationshipSchema,
  severitySchema,
  snapshotSchema,
  todayIso,
} from "./types.js";
export type {
  AegisConfig,
  AuditReport,
  Finding,
  GraphBackend,
  GraphNode,
  GraphRelationship,
  GuardrailDecision,
  ImpactConsumer,
  ImpactReport,
  Privilege,
  PropertyValue,
  QueryResult,
  ReachResource,
  RiskBreakdown,
  RiskInput,
  Rule,
  RuleError,
  Severity,
  Snapshot,
  Suppression,
} from "./types.js";
