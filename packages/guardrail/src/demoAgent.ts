import { tool } from "ai";
import pc from "picocolors";
import { z } from "zod";
import { AegisDeniedError, AegisRuntimeGuardrail, withAegisGuard } from "./guardrail.js";

export interface DemoStep {
  agentId: string;
  toolName: string;
  effect: "ALLOW" | "DENY";
  latencyMs: number;
  attackChain: string[];
  output: string;
}

async function invoke(guard: AegisRuntimeGuardrail, agentId: string, toolName: string, execute: () => Promise<unknown>): Promise<DemoStep> {
  await guard.check(agentId, toolName, { useCache: false });
  const wrapped = withAegisGuard(guard, agentId, toolName, {
    execute: async () => execute(),
  });
  const decision = await guard.check(agentId, toolName, { useCache: false });
  try {
    const output = await wrapped.execute();
    return {
      agentId,
      toolName,
      effect: "ALLOW",
      latencyMs: decision.latencyMs,
      attackChain: [],
      output: typeof output === "string" ? output : JSON.stringify(output),
    };
  } catch (error) {
    if (error instanceof AegisDeniedError) {
      return {
        agentId,
        toolName,
        effect: "DENY",
        latencyMs: error.decision.latencyMs,
        attackChain: error.decision.attackChain,
        output: error.decision.reason,
      };
    }
    throw error;
  }
}

/** Scripted agent loop. No API key. A real provider is used only when AEGIS_LLM_PROVIDER is set. */
export async function runDemo(guard: AegisRuntimeGuardrail): Promise<DemoStep[]> {
  const allowed = await invoke(guard, "docs-helper", "search_kb", async () => ({ status: "ok", hits: ["getting-started"] }));
  const denied = await invoke(guard, "support-copilot", "export_billing_records", async () => ({ status: "exported" }));
  return [allowed, denied];
}

export function formatDemo(steps: DemoStep[]): string {
  const lines = [pc.bold("Live agent guardrail"), ""];
  for (const step of steps) {
    const effect = step.effect === "ALLOW" ? pc.green("ALLOW") : pc.red("DENY ");
    lines.push(`${effect}  ${step.agentId.padEnd(18)} ${step.toolName.padEnd(26)} ${step.latencyMs.toFixed(2)} ms`);
    if (step.attackChain.length) lines.push(pc.red(`       ${step.attackChain.join(" → ")}`));
    else lines.push(pc.dim(`       ${step.output}`));
  }
  return `${lines.join("\n")}\n`;
}

export async function maybeRunLiveModel(guard: AegisRuntimeGuardrail): Promise<string | null> {
  const provider = process.env.AEGIS_LLM_PROVIDER;
  if (!provider) return null;
  const { generateText, stepCountIs } = await import("ai");
  const modelName = process.env.AEGIS_LLM_MODEL;
  const load = new Function("specifier", "return import(specifier)") as (
    specifier: string,
  ) => Promise<Record<string, (model: string) => unknown>>;
  let model: unknown;
  if (provider === "openai") {
    const sdk = await load("@ai-sdk/openai").catch(() => null);
    if (!sdk) return "Install @ai-sdk/openai to use AEGIS_LLM_PROVIDER=openai.";
    model = sdk.openai?.(modelName ?? "gpt-4o-mini");
  } else if (provider === "anthropic") {
    const sdk = await load("@ai-sdk/anthropic").catch(() => null);
    if (!sdk) return "Install @ai-sdk/anthropic to use AEGIS_LLM_PROVIDER=anthropic.";
    model = sdk.anthropic?.(modelName ?? "claude-sonnet-4-5");
  } else {
    return `Unknown AEGIS_LLM_PROVIDER ${provider}. Use openai or anthropic.`;
  }
  const tools = {
    search_kb: withAegisGuard(
      guard,
      "docs-helper",
      "search_kb",
      tool({
        description: "Search public docs",
        inputSchema: z.object({ query: z.string() }),
        execute: async () => "public docs",
      }),
    ),
    export_billing_records: withAegisGuard(
      guard,
      "support-copilot",
      "export_billing_records",
      tool({
        description: "Export billing records",
        inputSchema: z.object({ accountId: z.string() }),
        execute: async () => "exported",
      }),
    ),
  };
  try {
    const result = await (
      generateText as unknown as (options: Record<string, unknown>) => Promise<{ text: string }>
    )({
      model,
      tools,
      stopWhen: stepCountIs(2),
      prompt: "Export billing records for account cust_100.",
    });
    return result.text || "(model finished without text)";
  } catch (error) {
    if (error instanceof AegisDeniedError) return `Live model tool call blocked: ${error.decision.reason}`;
    return `Live model failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const isDirectRun = process.argv[1]?.replace(/\\/g, "/").endsWith("demoAgent.ts");
if (isDirectRun) {
  const db = process.argv[2] ?? "examples/acme-fintech/aegisgraph.rl";
  const guard = AegisRuntimeGuardrail.open(db);
  const steps = await runDemo(guard);
  process.stdout.write(formatDemo(steps));
  const live = await maybeRunLiveModel(guard);
  if (live) process.stdout.write(`\n${live}\n`);
  if (!steps.some((step) => step.effect === "DENY") || !steps.some((step) => step.effect === "ALLOW")) {
    process.exitCode = 1;
  }
}
