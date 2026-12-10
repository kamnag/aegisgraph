import { failsThreshold, runAudit, type Severity } from "@aegisgraph/core";
import { AegisRuntimeGuardrail } from "@aegisgraph/guardrail";
import { RelateStore } from "@aegisgraph/ingest/node";
import { credentialImpact, scoreIdentities } from "@aegisgraph/rules";
import { loadProject } from "@aegisgraph/rules/node";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const WRITE = /\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|LOAD)\b/i;

function resolveDb(explicit?: string): string {
  if (explicit) return resolve(explicit);
  if (process.env.AEGIS_DB) return resolve(process.env.AEGIS_DB);
  const local = resolve("aegisgraph.rl");
  if (existsSync(local)) return local;
  const example = resolve("examples/acme-fintech/aegisgraph.rl");
  return existsSync(example) ? example : local;
}

function text(data: unknown): { content: Array<{ type: "text"; text: string }> } {
  return { content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] };
}

const guards = new Map<string, AegisRuntimeGuardrail>();

function guardFor(db?: string): AegisRuntimeGuardrail {
  const path = resolveDb(db);
  const existing = guards.get(path);
  if (existing) return existing;
  const guard = AegisRuntimeGuardrail.open(path);
  guards.set(path, guard);
  return guard;
}

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: "aegisgraph", version: "1.0.0" });
  const dbSchema = z.string().optional().describe("Path to an aegisgraph.rl store");

  server.registerTool(
    "aegis_audit",
    {
      description: "Run the NHIM rules against a local Relate store. Nothing is uploaded.",
      inputSchema: { db: dbSchema, failOn: z.enum(["critical", "high", "medium", "low", "info", "none"]).optional() },
    },
    async ({ db, failOn }) => {
      const project = loadProject();
      const store = RelateStore.open(resolveDb(db), { readOnly: true });
      const report = await runAudit(store.backend(), project.rules, project.config);
      const threshold = (failOn ?? project.config.failOn) as Severity | "none";
      return text({ ...report, failed: report.findings.some((finding) => failsThreshold(finding.severity, threshold)) });
    },
  );

  server.registerTool(
    "aegis_impact",
    {
      description: "List every consumer, file, and resource that breaks if a credential is rotated.",
      inputSchema: { name: z.string().describe("Credential name, id, or SHA-256 fingerprint"), db: dbSchema },
    },
    async ({ name, db }) => {
      const store = RelateStore.open(resolveDb(db), { readOnly: true });
      const report = await credentialImpact(store.backend(), name);
      return text(report ?? { error: `No credential named ${name}` });
    },
  );

  server.registerTool(
    "aegis_check_tool_call",
    {
      description: "ALLOW or DENY an agent tool call by traversing the local graph.",
      inputSchema: { agentId: z.string(), toolName: z.string(), db: dbSchema },
    },
    async ({ agentId, toolName, db }) => {
      return text(await guardFor(db).check(agentId, toolName));
    },
  );

  server.registerTool(
    "aegis_query",
    {
      description: "Run a read-only Cypher query against the local store.",
      inputSchema: { cypher: z.string(), db: dbSchema },
    },
    async ({ cypher, db }) => {
      if (WRITE.test(cypher)) return text({ error: "aegis_query only runs read-only Cypher" });
      const store = RelateStore.open(resolveDb(db), { readOnly: true });
      return text(await store.backend().query(cypher));
    },
  );

  server.registerTool(
    "aegis_score",
    {
      description: "Compute the blast-radius score for every non-human identity.",
      inputSchema: { db: dbSchema },
    },
    async ({ db }) => {
      const store = RelateStore.open(resolveDb(db));
      return text(await scoreIdentities(store.backend()));
    },
  );

  return server;
}

export async function serveStdio(): Promise<void> {
  const server = createMcpServer();
  await server.connect(new StdioServerTransport());
}

const isDirectRun = process.argv[1]?.replace(/\\/g, "/").endsWith("mcp-server/src/index.ts");
if (isDirectRun) {
  await serveStdio();
}
