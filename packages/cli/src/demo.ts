import { failsThreshold, runAudit } from "@aegisgraph/core";
import { AegisRuntimeGuardrail, formatDemo, maybeRunLiveModel, runDemo } from "@aegisgraph/guardrail";
import { createEmbedder, ingestSources } from "@aegisgraph/ingest";
import { readRepoFiles, RelateStore, writeSnapshotFile } from "@aegisgraph/ingest/node";
import { formatImpact, formatReport } from "@aegisgraph/reporters";
import { credentialImpact } from "@aegisgraph/rules";
import { loadProject } from "@aegisgraph/rules/node";
import pc from "picocolors";
import { join } from "node:path";
import { exampleRoot, explorerSnapshotPath } from "./paths.js";

export async function runProductDemo(): Promise<number> {
  const root = exampleRoot();
  const dbPath = join(root, "aegisgraph.rl");
  const started = performance.now();
  process.stdout.write(`${pc.bold("AegisGraph NHIM")}  ${pc.dim("zero-upload scan")}\n`);
  const embedder = await createEmbedder("local");
  const ingested = await ingestSources(readRepoFiles(root), embedder);
  const store = RelateStore.create(dbPath);
  store.load(ingested.snapshot);
  const snapshotPath = join(root, "aegisgraph.snapshot.json");
  writeSnapshotFile(snapshotPath, ingested.snapshot);
  writeSnapshotFile(explorerSnapshotPath(), ingested.snapshot);
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  process.stdout.write(
    `${pc.green("✓")} ${ingested.stats.files} files · ${ingested.stats.nodes} nodes · ${ingested.stats.relationships} edges · ${ingested.stats.secretsRedacted} secrets redacted\n`,
  );
  process.stdout.write(`${pc.green("✓")} wrote ${dbPath}\n`);
  process.stdout.write(`${pc.green("✓")} scan completed in ${seconds}s\n\n`);
  for (const diagnostic of ingested.diagnostics) {
    process.stderr.write(`${diagnostic.level}: ${diagnostic.file}: ${diagnostic.message}\n`);
  }

  const project = loadProject(root);
  const report = await runAudit(store.backend(), project.rules, project.config);
  process.stdout.write(`${pc.bold("Audit")}\n`);
  process.stdout.write(formatReport(report, "table"));
  process.stdout.write(pc.dim(`audit engine time ${report.elapsedMs.toFixed(1)} ms\n\n`));

  const impact = await credentialImpact(store.backend(), "STRIPE_LIVE_KEY");
  process.stdout.write(`${pc.bold("Rotation impact · STRIPE_LIVE_KEY")}\n`);
  process.stdout.write(impact ? formatImpact(impact) : "credential not found\n");

  const guard = AegisRuntimeGuardrail.fromBackend(store.backend());
  const steps = await runDemo(guard);
  process.stdout.write(`\n${formatDemo(steps)}`);
  const live = await maybeRunLiveModel(guard);
  if (live) process.stdout.write(`\n${live}\n`);

  const broken = !steps.some((step) => step.effect === "ALLOW") || !steps.some((step) => step.effect === "DENY");
  if (broken || report.errors.length > 0) return 1;
  if (report.findings.some((finding) => failsThreshold(finding.severity, project.config.failOn))) return 0;
  return 0;
}
