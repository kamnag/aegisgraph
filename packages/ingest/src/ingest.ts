import { SNAPSHOT_VERSION, type GraphNode, type Snapshot } from "@aegisgraph/core";
import type { Embedder } from "./embedder.js";
import { combineFragments, type Diagnostic, type Fragment } from "./model.js";
import { parseAgents } from "./parsers/agents.js";
import { parseGitHubActions } from "./parsers/github.js";
import { parseKubernetes } from "./parsers/kubernetes.js";
import { parseMcp } from "./parsers/mcp.js";
import { parseOwners } from "./parsers/owners.js";
import { parseTerraform } from "./parsers/terraform.js";

export interface SourceFile {
  path: string;
  text: string;
}

export interface IngestStats {
  files: number;
  nodes: number;
  relationships: number;
  secretsRedacted: number;
}

export interface IngestResult {
  snapshot: Snapshot;
  diagnostics: Diagnostic[];
  stats: IngestStats;
}

export type SourceKind = "terraform" | "kubernetes" | "github" | "mcp" | "agents" | "owners";

export function classifySource(path: string, text: string): SourceKind | null {
  const normalized = path.replace(/\\/g, "/");
  const base = normalized.split("/").pop() ?? normalized;
  if (normalized.endsWith(".tf")) return "terraform";
  if (base === "owners.csv") return "owners";
  if (base === "mcp.json" || (base.endsWith(".json") && text.includes('"mcpServers"'))) return "mcp";
  if (base === "registry.json" || (normalized.includes("/agents/") && base.endsWith(".json"))) return "agents";
  if (normalized.includes("/.github/workflows/") && /\.ya?ml$/.test(normalized)) return "github";
  if (/\.ya?ml$/.test(normalized) && /\nkind:/.test(`\n${text}`)) return "kubernetes";
  if (/\.ya?ml$/.test(normalized) && text.includes("\njobs:")) return "github";
  return null;
}

function parseSource(file: SourceFile): Fragment | null {
  const kind = classifySource(file.path, file.text);
  if (!kind) return null;
  if (kind === "terraform") return parseTerraform(file.path, file.text);
  if (kind === "kubernetes") return parseKubernetes(file.path, file.text);
  if (kind === "github") return parseGitHubActions(file.path, file.text);
  if (kind === "mcp") return parseMcp(file.path, file.text);
  if (kind === "agents") return parseAgents(file.path, file.text);
  return parseOwners(file.path, file.text);
}

async function applyEmbeddings(nodes: GraphNode[], embedder: Embedder): Promise<void> {
  for (const node of nodes) {
    const label = node.labels[0];
    const text =
      label === "Policy"
        ? String(node.properties.raw_summary ?? node.properties.name ?? "")
        : label === "Tool"
          ? String(node.properties.description ?? node.properties.name ?? "")
          : "";
    if (!text) continue;
    node.properties.embedding = await embedder.embed(text);
  }
}

export async function ingestSources(files: SourceFile[], embedder: Embedder): Promise<IngestResult> {
  const order: Record<SourceKind, number> = { terraform: 0, kubernetes: 1, github: 2, mcp: 3, agents: 4, owners: 5 };
  const sorted = [...files].sort((left, right) => {
    const leftKind = classifySource(left.path, left.text);
    const rightKind = classifySource(right.path, right.text);
    return (leftKind ? order[leftKind] : 9) - (rightKind ? order[rightKind] : 9) || left.path.localeCompare(right.path);
  });
  const fragments = sorted.map(parseSource).filter((fragment): fragment is Fragment => fragment !== null);
  const combined = combineFragments(fragments);
  await applyEmbeddings(combined.nodes, embedder);
  const snapshot: Snapshot = {
    version: SNAPSHOT_VERSION,
    embedder: embedder.id,
    nodes: combined.nodes,
    relationships: combined.relationships,
  };
  return {
    snapshot,
    diagnostics: combined.diagnostics,
    stats: {
      files: fragments.length,
      nodes: snapshot.nodes.length,
      relationships: snapshot.relationships.length,
      secretsRedacted: combined.secretsRedacted,
    },
  };
}
