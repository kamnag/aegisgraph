import { diffFindings, failsThreshold, runAudit, type Finding, type Severity } from "@aegisgraph/core";
import { AegisRuntimeGuardrail, approveToolCall } from "@aegisgraph/guardrail";
import { createEmbedder, ingestSources, type EmbedderKind } from "@aegisgraph/ingest";
import { readRepoFiles, readSnapshotFile, RelateStore, writeSnapshotFile } from "@aegisgraph/ingest/node";
import { formatImpact, formatReport } from "@aegisgraph/reporters";
import { credentialImpact, scoreIdentities } from "@aegisgraph/rules";
import { configTemplate, loadProject } from "@aegisgraph/rules/node";
import { syncToNeo4j } from "@aegisgraph/sync";
import { cancel, intro, isCancel, outro, select } from "@clack/prompts";
import { Command } from "commander";
import pc from "picocolors";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runProductDemo } from "./demo.js";
import { resolveDb } from "./paths.js";

const program = new Command();
program.name("aegis").description("Embedded non-human identity control plane on Relate").version("1.0.0");

function failOn(value: string): Severity | "none" {
  const allowed = ["critical", "high", "medium", "low", "info", "none"];
  if (!allowed.includes(value)) throw new Error(`--fail-on must be one of ${allowed.join(", ")}`);
  return value as Severity | "none";
}

function gate(findings: Finding[], threshold: Severity | "none"): number {
  return findings.some((finding) => failsThreshold(finding.severity, threshold)) ? 1 : 0;
}

program
  .command("scan")
  .argument("[path]", "repository to scan", ".")
  .option("--out <file>", "Relate store to write")
  .option("--snapshot <file>", "also write a portable JSON snapshot")
  .option("--embedder <kind>", "local, hash, or minilm", "local")
  .action(async (scanPath: string, options: { out?: string; snapshot?: string; embedder: string }) => {
    const root = resolve(scanPath);
    const out = resolve(options.out ?? `${root}/aegisgraph.rl`);
    const started = performance.now();
    const embedder = await createEmbedder(options.embedder as EmbedderKind);
    const ingested = await ingestSources(readRepoFiles(root), embedder);
    const store = RelateStore.create(out);
    store.load(ingested.snapshot);
    if (options.snapshot) writeSnapshotFile(resolve(options.snapshot), ingested.snapshot);
    process.stdout.write(
      `${pc.green("✓")} ${ingested.stats.files} files · ${ingested.stats.nodes} nodes · ${ingested.stats.relationships} edges · ${ingested.stats.secretsRedacted} secrets redacted\n`,
    );
    process.stdout.write(`${pc.green("✓")} ${out} in ${((performance.now() - started) / 1000).toFixed(2)}s\n`);
    for (const diagnostic of ingested.diagnostics.filter((item) => item.level === "error")) {
      process.stderr.write(`${diagnostic.file}: ${diagnostic.message}\n`);
    }
    if (ingested.diagnostics.some((item) => item.level === "error")) process.exitCode = 2;
  });

program
  .command("audit")
  .option("--db <file>", "Relate store")
  .option("--format <format>", "table, json, markdown, or sarif", "table")
  .option("--output <file>", "write the report to a file")
  .option("--fail-on <severity>", "exit 1 at this severity")
  .action(async (options: { db?: string; format: string; output?: string; failOn?: string }) => {
    const project = loadProject();
    const store = RelateStore.open(resolveDb(options.db), { readOnly: true });
    const report = await runAudit(store.backend(), project.rules, project.config);
    const format = options.format as "table" | "json" | "markdown" | "sarif";
    const rendered = formatReport(report, format);
    if (options.output) writeFileSync(resolve(options.output), rendered);
    else process.stdout.write(rendered);
    if (report.errors.length) process.exitCode = 2;
    else process.exitCode = gate(report.findings, options.failOn ? failOn(options.failOn) : project.config.failOn);
  });

program
  .command("impact")
  .argument("<credential>", "credential name, id, or fingerprint")
  .option("--db <file>", "Relate store")
  .option("--format <format>", "table or json", "table")
  .action(async (credential: string, options: { db?: string; format: string }) => {
    const store = RelateStore.open(resolveDb(options.db), { readOnly: true });
    const report = await credentialImpact(store.backend(), credential);
    if (!report) {
      process.stderr.write(`No credential matching ${credential}\n`);
      process.exitCode = 2;
      return;
    }
    process.stdout.write(options.format === "json" ? `${JSON.stringify(report, null, 2)}\n` : formatImpact(report));
  });

program
  .command("score")
  .option("--db <file>", "Relate store")
  .option("--format <format>", "table or json", "table")
  .action(async (options: { db?: string; format: string }) => {
    const store = RelateStore.open(resolveDb(options.db));
    const scores = await scoreIdentities(store.backend());
    if (options.format === "json") {
      process.stdout.write(`${JSON.stringify(scores, null, 2)}\n`);
      return;
    }
    for (const score of scores.slice(0, 30)) {
      const tone = score.breakdown.score >= 60 ? pc.red : score.breakdown.score >= 30 ? pc.yellow : pc.green;
      process.stdout.write(
        `${tone(score.breakdown.score.toFixed(1).padStart(5))}  ${score.name}  ${pc.dim(`B${score.breakdown.reach} H${score.breakdown.credentialHygiene} E${score.breakdown.escalation} O${score.breakdown.orphan}`)}\n`,
      );
    }
  });

program
  .command("check")
  .requiredOption("--agent <id>", "agent id or name")
  .requiredOption("--tool <name>", "tool name")
  .option("--db <file>", "Relate store")
  .action(async (options: { agent: string; tool: string; db?: string }) => {
    const guard = AegisRuntimeGuardrail.open(resolveDb(options.db));
    const decision = await guard.check(options.agent, options.tool);
    const effect = decision.effect === "ALLOW" ? pc.green("ALLOW") : pc.red("DENY");
    process.stdout.write(`${effect} ${decision.latencyMs.toFixed(2)} ms  ${decision.reason}\n`);
    process.exitCode = decision.effect === "DENY" ? 1 : 0;
  });

program
  .command("approve")
  .description("Let the agent's owner allow a denied tool call until a date")
  .requiredOption("--agent <id>", "agent id or name")
  .requiredOption("--tool <name>", "tool name")
  .requiredOption("--until <date>", "YYYY-MM-DD, the last day the approval works")
  .option("--by <email>", "owner email, required when the agent has more than one owner")
  .option("--justification <text>", "why the call is allowed", "approved")
  .option("--db <file>", "Relate store")
  .action(async (options: { agent: string; tool: string; until: string; by?: string; justification: string; db?: string }) => {
    const store = RelateStore.open(resolveDb(options.db));
    const result = await approveToolCall(store.backend(), {
      agentId: options.agent,
      toolName: options.tool,
      until: options.until,
      justification: options.justification,
      ...(options.by ? { ownerEmail: options.by } : {}),
    });
    process.stdout.write(`${pc.green("ALLOW")} ${options.agent} ${options.tool} until ${options.until} by ${result.owner}\n`);
  });

program
  .command("diff")
  .argument("<base>", "baseline .rl or snapshot")
  .argument("<head>", "head .rl or snapshot")
  .option("--fail-on <severity>", "exit 1 when a new finding reaches this severity", "high")
  .option("--format <format>", "table or json", "table")
  .action(async (basePath: string, headPath: string, options: { failOn: string; format: string }) => {
    const open = (file: string) => {
      const resolved = resolve(file);
      if (resolved.endsWith(".json")) {
        throw new Error("diff reads .rl stores; export is not required");
      }
      return RelateStore.open(resolved, { readOnly: true });
    };
    const project = loadProject();
    const baseReport = await runAudit(open(basePath).backend(), project.rules, project.config);
    const headReport = await runAudit(open(headPath).backend(), project.rules, project.config);
    const diff = diffFindings(baseReport.findings, headReport.findings);
    if (options.format === "json") process.stdout.write(`${JSON.stringify(diff, null, 2)}\n`);
    else {
      process.stdout.write(`${pc.red(`+ ${diff.added.length} new`)}  ${pc.green(`- ${diff.removed.length} fixed`)}  ${pc.dim(`${diff.unchanged.length} unchanged`)}\n`);
      for (const finding of diff.added) process.stdout.write(`  ${pc.red("+")} ${finding.severity} ${finding.ruleId} ${finding.title}\n`);
      for (const finding of diff.removed) process.stdout.write(`  ${pc.green("-")} ${finding.severity} ${finding.ruleId} ${finding.title}\n`);
    }
    process.exitCode = gate(diff.added, failOn(options.failOn));
  });

program
  .command("export")
  .requiredOption("--out <file>", "snapshot json path")
  .option("--db <file>", "Relate store")
  .action((options: { out: string; db?: string }) => {
    const store = RelateStore.open(resolveDb(options.db), { readOnly: true });
    writeSnapshotFile(resolve(options.out), store.readSnapshot());
    process.stdout.write(`${pc.green("✓")} ${resolve(options.out)}\n`);
  });

program
  .command("import")
  .requiredOption("--snapshot <file>", "snapshot json")
  .requiredOption("--out <file>", "Relate store to create")
  .action((options: { snapshot: string; out: string }) => {
    const snapshot = readSnapshotFile(resolve(options.snapshot));
    const store = RelateStore.create(resolve(options.out));
    store.load(snapshot);
    process.stdout.write(`${pc.green("✓")} ${snapshot.nodes.length} nodes → ${resolve(options.out)}\n`);
  });

program
  .command("sync")
  .option("--db <file>", "Relate store")
  .option("--uri <uri>", "Neo4j URI", process.env.NEO4J_URI)
  .option("--username <user>", "Neo4j username", process.env.NEO4J_USERNAME ?? "neo4j")
  .option("--password <password>", "Neo4j password", process.env.NEO4J_PASSWORD)
  .option("--database <name>", "Neo4j database", process.env.NEO4J_DATABASE)
  .action(async (options: { db?: string; uri?: string; username: string; password?: string; database?: string }) => {
    if (!options.uri || !options.password) {
      process.stderr.write("Set NEO4J_URI and NEO4J_PASSWORD, or pass --uri and --password.\n");
      process.exitCode = 2;
      return;
    }
    const store = RelateStore.open(resolveDb(options.db), { readOnly: true });
    const result = await syncToNeo4j(store.readSnapshot(), {
      uri: options.uri,
      username: options.username,
      password: options.password,
      ...(options.database ? { database: options.database } : {}),
    });
    process.stdout.write(`${pc.green("✓")} applied ${result.applied} statements\n`);
    for (const skipped of result.schemaSkipped) process.stderr.write(`${pc.yellow("schema skipped")} ${skipped}\n`);
  });

program
  .command("mcp")
  .option("--db <file>", "default store path exposed to tools")
  .action(async (options: { db?: string }) => {
    if (options.db) process.env.AEGIS_DB = resolve(options.db);
    const { serveStdio } = await import("@aegisgraph/mcp-server");
    await serveStdio();
  });

program.command("demo").description("Scan the Acme Fintech example, audit it, and run the agent guardrail").action(async () => {
  process.exitCode = await runProductDemo();
});

program
  .command("init")
  .option("--yes", "write defaults without prompting")
  .action(async (options: { yes?: boolean }) => {
    const target = resolve("aegis.config.yaml");
    if (existsSync(target)) {
      process.stderr.write(`${target} already exists\n`);
      process.exitCode = 2;
      return;
    }
    if (!options.yes && process.stdout.isTTY) {
      intro("AegisGraph");
      const level = await select({
        message: "Fail CI when a finding reaches",
        options: ["high", "critical", "medium", "none"].map((value) => ({ value, label: value })),
      });
      if (isCancel(level)) {
        cancel("init cancelled");
        process.exitCode = 2;
        return;
      }
      writeFileSync(target, configTemplate().replace("failOn: high", `failOn: ${String(level)}`));
      outro(`Wrote ${target}`);
      return;
    }
    writeFileSync(target, configTemplate());
    process.stdout.write(`${pc.green("✓")} ${target}\n`);
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 2;
});
