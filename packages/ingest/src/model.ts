import { ids, type GraphNode, type GraphRelationship, type PropertyValue } from "@aegisgraph/core";

export interface Diagnostic {
  level: "warning" | "error";
  file: string;
  message: string;
}

export interface Fragment {
  nodes: GraphNode[];
  relationships: GraphRelationship[];
  secretsRedacted: number;
  diagnostics: Diagnostic[];
}

export function emptyFragment(): Fragment {
  return { nodes: [], relationships: [], secretsRedacted: 0, diagnostics: [] };
}

export function properties(input: Record<string, PropertyValue | undefined>): Record<string, PropertyValue> {
  const output: Record<string, PropertyValue> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    output[key] = value;
  }
  return output;
}

export function makeNode(id: string, label: string, props: Record<string, PropertyValue | undefined>): GraphNode {
  return { id, labels: [label], properties: properties({ ...props, id }) };
}

export function makeEdge(
  type: string,
  from: string,
  to: string,
  props: Record<string, PropertyValue | undefined> = {},
): GraphRelationship {
  return { id: ids.edge(type, from, to), type, from, to, properties: properties(props) };
}

export function codeArtifact(file: string, line: number, artifactType: string): GraphNode {
  return makeNode(ids.code(file, line), "CodeArtifact", {
    name: `${file}:${line}`,
    file_path: file,
    line_number: line,
    artifact_type: artifactType,
  });
}

export function lineOf(text: string, needle: string): number {
  const offset = text.indexOf(needle);
  if (offset < 0) return 1;
  let line = 1;
  for (let index = 0; index < offset; index++) if (text[index] === "\n") line += 1;
  return line;
}

export function lineAtOffset(text: string, offset: number): number {
  let line = 1;
  const end = Math.min(offset, text.length);
  for (let index = 0; index < end; index++) if (text[index] === "\n") line += 1;
  return line;
}

export function combineFragments(fragments: Fragment[]): Fragment {
  const nodes = new Map<string, GraphNode>();
  const relationships = new Map<string, GraphRelationship>();
  const diagnostics: Diagnostic[] = [];
  let secretsRedacted = 0;

  for (const fragment of fragments) {
    secretsRedacted += fragment.secretsRedacted;
    diagnostics.push(...fragment.diagnostics);
    for (const node of fragment.nodes) mergeNode(nodes, node, diagnostics);
    for (const relationship of fragment.relationships) {
      const existing = relationships.get(relationship.id);
      if (!existing) relationships.set(relationship.id, relationship);
      else existing.properties = { ...existing.properties, ...relationship.properties };
    }
  }

  return {
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    relationships: [...relationships.values()].sort((a, b) => a.id.localeCompare(b.id)),
    secretsRedacted,
    diagnostics,
  };
}

function mergeNode(nodes: Map<string, GraphNode>, node: GraphNode, diagnostics: Diagnostic[]): void {
  const existing = nodes.get(node.id);
  if (!existing) {
    nodes.set(node.id, { ...node, labels: [...node.labels], properties: { ...node.properties } });
    return;
  }
  existing.labels = [...new Set([...existing.labels, ...node.labels])];
  for (const [key, value] of Object.entries(node.properties)) {
    if (key === "is_hardcoded") {
      existing.properties[key] = Boolean(existing.properties[key]) || Boolean(value);
      continue;
    }
    if (key === "age_days") {
      existing.properties[key] = Math.max(Number(existing.properties[key] ?? 0), Number(value ?? 0));
      continue;
    }
    if (key === "status") {
      existing.properties[key] = existing.properties[key] === "OFFBOARDED" || value === "OFFBOARDED" ? "OFFBOARDED" : value;
      continue;
    }
    if (key === "fingerprint_sha256") {
      const previous = existing.properties[key];
      if (typeof previous === "string" && previous.length > 0 && value !== previous && value !== "") {
        diagnostics.push({
          level: "warning",
          file: String(node.properties.file_path ?? node.id),
          message: `credential ${node.id} has two different secret values; keeping the first fingerprint`,
        });
        continue;
      }
      if (typeof previous === "string" && previous.length > 0) continue;
    }
    const current = existing.properties[key];
    const blank = current === undefined || current === null || current === "";
    if (blank && value !== undefined && value !== null) existing.properties[key] = value;
  }
}

export type Environment = "PROD" | "STAGING" | "DEV";
export type Classification = "PII" | "PCI" | "PUBLIC";

export function inferEnvironment(text: string, explicit?: string): Environment {
  const value = (explicit ?? text).toLowerCase();
  if (value.includes("prod")) return "PROD";
  if (value.includes("stag")) return "STAGING";
  return "DEV";
}

export function inferClassification(text: string, explicit?: string): Classification {
  const value = (explicit ?? text).toLowerCase();
  if (value.includes("pci") || value.includes("card") || value.includes("payment")) return "PCI";
  if (value.includes("pii") || value.includes("customer")) return "PII";
  return "PUBLIC";
}

export function criticalityFor(environment: Environment, classification: Classification): number {
  if (classification === "PII" || classification === "PCI") return environment === "PROD" ? 10 : 6;
  if (environment === "PROD") return 4;
  return 1;
}

export function privilegeOf(actions: string[]): "READ" | "WRITE" | "ADMIN" {
  const values = actions.map((action) => action.toLowerCase());
  if (values.some((action) => action === "*" || action.endsWith(":*") || action.includes("admin"))) return "ADMIN";
  if (values.some((action) => /(put|delete|write|create|update|attach|passrole|terminate)/.test(action))) return "WRITE";
  return "READ";
}

export function wildcardScore(actions: string[], resources: string[]): number {
  const actionStar = actions.some((action) => action === "*");
  const actionWild = actions.some((action) => action === "*" || action.endsWith(":*"));
  const resourceStar = resources.some((resource) => resource === "*");
  if (actionStar && resourceStar) return 1;
  if (actionStar || resourceStar) return 0.85;
  if (actionWild) return 0.7;
  return 0.15;
}

export function asStringList(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.map((item) => String(item));
  return [];
}
