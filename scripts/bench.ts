import { AegisRuntimeGuardrail } from "@aegisgraph/guardrail";
import { resolveDb } from "../packages/cli/src/paths";

const guard = AegisRuntimeGuardrail.open(resolveDb(process.argv[2]));
await guard.check("support-copilot", "export_billing_records", { useCache: false });
const samples: number[] = [];
for (let index = 0; index < 50; index++) {
  samples.push((await guard.check("support-copilot", "export_billing_records", { useCache: false })).latencyMs);
}
samples.sort((left, right) => left - right);
const pick = (quantile: number) => samples[Math.min(samples.length - 1, Math.floor(samples.length * quantile))] ?? 0;
process.stdout.write(`samples ${samples.length}\np50 ${pick(0.5).toFixed(3)} ms\np95 ${pick(0.95).toFixed(3)} ms\nmax ${samples[samples.length - 1]?.toFixed(3)} ms\n`);
