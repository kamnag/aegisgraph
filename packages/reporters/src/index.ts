import type { AuditReport, Finding, ImpactReport, Severity } from "@aegisgraph/core";
import Table from "cli-table3";
import pc from "picocolors";

const SEVERITY_COLOR: Record<Severity, (text: string) => string> = {
  critical: (text) => pc.bgRed(pc.white(text)),
  high: pc.red,
  medium: pc.yellow,
  low: pc.cyan,
  info: pc.dim,
};

function location(finding: Finding): string {
  if (!finding.filePath) return "";
  return finding.lineNumber ? `${finding.filePath}:${finding.lineNumber}` : finding.filePath;
}

export function toTable(report: AuditReport): string {
  const table = new Table({
    head: ["Severity", "Rule", "Finding", "Where"].map((cell) => pc.bold(cell)),
    colWidths: [12, 12, 64, 36],
    wordWrap: true,
  });
  if (report.findings.length === 0) {
    return pc.green("No findings.\n");
  }
  for (const finding of report.findings) {
    table.push([
      SEVERITY_COLOR[finding.severity](finding.severity.toUpperCase()),
      finding.ruleId,
      `${finding.title}\n${pc.dim(finding.chain.join(" → "))}`,
      location(finding),
    ]);
  }
  const suppressed = report.suppressed.length ? pc.dim(`\n${report.suppressed.length} suppressed`) : "";
  const errors = report.errors.length
    ? `\n${pc.red(`${report.errors.length} rule error(s):`)} ${report.errors.map((error) => `${error.ruleId}: ${error.message}`).join("; ")}`
    : "";
  return `${table.toString()}${suppressed}${errors}\n`;
}

export function toJson(report: AuditReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

export function toMarkdown(report: AuditReport): string {
  const lines = ["# AegisGraph NHIM audit", "", `Findings: ${report.findings.length}`, ""];
  if (report.findings.length === 0) lines.push("No findings.");
  for (const finding of report.findings) {
    lines.push(`## ${finding.severity.toUpperCase()} ${finding.ruleId} — ${finding.title}`, "");
    lines.push(finding.message, "");
    if (finding.chain.length) lines.push(`Chain: \`${finding.chain.join(" → ")}\``, "");
    if (finding.filePath) lines.push(`Source: \`${location(finding)}\``, "");
    lines.push(`Fingerprint: \`${finding.fingerprint}\``, "");
    lines.push("---", "");
  }
  if (report.errors.length) {
    lines.push("## Rule errors", "");
    for (const error of report.errors) lines.push(`- ${error.ruleId}: ${error.message}`);
  }
  return `${lines.join("\n")}\n`;
}

function sarifLevel(severity: Severity): "error" | "warning" | "note" {
  if (severity === "critical" || severity === "high") return "error";
  if (severity === "medium") return "warning";
  return "note";
}

export function toSarif(report: AuditReport): string {
  const rules = new Map<string, Finding>();
  for (const finding of report.findings) if (!rules.has(finding.ruleId)) rules.set(finding.ruleId, finding);
  const document = {
    version: "2.1.0",
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    runs: [
      {
        tool: {
          driver: {
            name: "AegisGraph NHIM",
            version: "1.0.0",
            informationUri: "https://github.com/aegisgraph/aegisgraph",
            rules: [...rules.values()].map((finding) => ({
              id: finding.ruleId,
              name: finding.ruleName,
              shortDescription: { text: finding.ruleName },
              defaultConfiguration: { level: sarifLevel(finding.severity) },
            })),
          },
        },
        results: report.findings.map((finding) => ({
          ruleId: finding.ruleId,
          level: sarifLevel(finding.severity),
          message: { text: `${finding.title}. ${finding.message}. Chain: ${finding.chain.join(" -> ")}` },
          fingerprints: { aegisFingerprint: finding.fingerprint },
          locations: finding.filePath
            ? [
                {
                  physicalLocation: {
                    artifactLocation: { uri: finding.filePath },
                    region: { startLine: Math.max(1, finding.lineNumber ?? 1) },
                  },
                },
              ]
            : [],
        })),
      },
    ],
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function formatReport(report: AuditReport, format: "table" | "json" | "markdown" | "sarif"): string {
  if (format === "json") return toJson(report);
  if (format === "markdown") return toMarkdown(report);
  if (format === "sarif") return toSarif(report);
  return toTable(report);
}

export function formatImpact(report: ImpactReport): string {
  const table = new Table({ head: ["Consumer", "Kind", "Injection", "Defined at"].map((cell) => pc.bold(cell)), wordWrap: true });
  for (const consumer of report.consumers) {
    table.push([consumer.name, consumer.label, consumer.injectionMethod ?? "", consumer.filePath ? `${consumer.filePath}:${consumer.lineNumber ?? 1}` : ""]);
  }
  const files = report.files.map((file) => `  - ${file.filePath}:${file.lineNumber ?? 1}`).join("\n");
  return [
    pc.bold(report.credentialName),
    `fingerprint ${report.fingerprint ? `sha256:${report.fingerprint.slice(0, 16)}…` : "n/a"}  hardcoded ${report.hardcoded ? "yes" : "no"}  age ${report.ageDays}d`,
    "",
    pc.bold("Consumers that authenticate with this credential"),
    table.toString(),
    "",
    pc.bold("Files that will break if it is rotated"),
    files || "  (no file anchors)",
    "",
    pc.bold("Identities granted"),
    report.identities.length ? report.identities.map((name) => `  - ${name}`).join("\n") : "  (none)",
    "",
    pc.bold("Resources those identities can reach"),
    report.resources.length ? report.resources.map((name) => `  - ${name}`).join("\n") : "  (none)",
    "",
  ].join("\n");
}
