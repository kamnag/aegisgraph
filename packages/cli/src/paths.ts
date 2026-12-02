import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
}

export function exampleRoot(): string {
  const candidates = [resolve("examples/acme-fintech"), join(repoRoot(), "examples", "acme-fintech")];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!;
}

export function resolveDb(explicit?: string): string {
  if (explicit) return resolve(explicit);
  const local = resolve("aegisgraph.rl");
  if (existsSync(local)) return local;
  const example = join(exampleRoot(), "aegisgraph.rl");
  if (existsSync(example)) return example;
  return local;
}

export function explorerSnapshotPath(): string {
  return join(repoRoot(), "apps", "wasm-explorer", "public", "aegisgraph.snapshot.json");
}
