import { createEmbedder, ingestSources } from "@aegisgraph/ingest";
import { readRepoFiles, RelateStore, writeSnapshotFile } from "@aegisgraph/ingest/node";
import { join } from "node:path";
import { exampleRoot, explorerSnapshotPath } from "../packages/cli/src/paths";

const root = exampleRoot();
const ingested = await ingestSources(readRepoFiles(root), await createEmbedder("local"));
const database = join(root, "aegisgraph.rl");
const store = RelateStore.create(database);
store.load(ingested.snapshot);
writeSnapshotFile(join(root, "aegisgraph.snapshot.json"), ingested.snapshot);
writeSnapshotFile(explorerSnapshotPath(), ingested.snapshot);
process.stdout.write(
  `${ingested.stats.nodes} nodes, ${ingested.stats.relationships} edges, ${ingested.stats.secretsRedacted} secrets redacted\n${database}\n`,
);
if (ingested.diagnostics.some((diagnostic) => diagnostic.level === "error")) process.exitCode = 2;
