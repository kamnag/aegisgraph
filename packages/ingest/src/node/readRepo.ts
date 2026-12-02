import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { SourceFile } from "../ingest.js";

const SKIP = new Set(["node_modules", "dist", "coverage", ".git"]);

export function readRepoFiles(root: string): SourceFile[] {
  const files: SourceFile[] = [];
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue;
      if (entry.name.startsWith(".") && entry.name !== ".github") continue;
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!/\.(tf|ya?ml|json|csv)$/.test(entry.name)) continue;
      if (entry.name.endsWith(".snapshot.json") || entry.name.endsWith(".rl")) continue;
      const info = statSync(full);
      if (info.size > 1_000_000) continue;
      const path = relative(root, full).split(sep).join("/");
      files.push({ path, text: readFileSync(full, "utf8") });
    }
  };
  walk(root);
  return files.sort((left, right) => left.path.localeCompare(right.path));
}
