import { createLocalEmbedder, ingestSources } from "@aegisgraph/ingest";
import { readRepoFiles, RelateStore } from "@aegisgraph/ingest/node";
import { AegisRuntimeGuardrail, approveToolCall } from "@aegisgraph/guardrail";
import { credentialImpact, scoreIdentities } from "@aegisgraph/rules";
import { loadProject } from "@aegisgraph/rules/node";
import { runAudit } from "@aegisgraph/core";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../examples/acme-fintech/", import.meta.url));
const STRIPE = "sk_live_51AcmeFintechDemoKeyDoNotUse0000000000000001";
const LEGACY = "ak_live_legacy_ci_demo_key_do_not_use_0001";
const OAUTH = "eyJhbGciOiJub25lIn0.eyJzdWIiOiJiaWxsaW5nLWJvdCJ9.signaturedemo";

describe("Acme Fintech corpus", () => {
  it("builds the five scenarios without retaining secret plaintext", async () => {
    const ingested = await ingestSources(readRepoFiles(root), await createLocalEmbedder());
    expect(ingested.diagnostics.filter((item) => item.level === "error")).toEqual([]);
    expect(ingested.stats.nodes).toBeGreaterThanOrEqual(120);
    expect(ingested.stats.relationships).toBeGreaterThanOrEqual(260);
    const serialized = JSON.stringify(ingested.snapshot);
    expect(serialized).not.toContain(STRIPE);
    expect(serialized).not.toContain(LEGACY);
    expect(serialized).not.toContain(OAUTH);

    const store = RelateStore.open(":memory:");
    store.load(ingested.snapshot);
    const project = loadProject(root);
    const report = await runAudit(store.backend(), project.rules, { ...project.config, failOn: "none", suppressions: [] });
    expect(report.errors).toEqual([]);
    const titles = (id: string) => report.findings.filter((finding) => finding.ruleId === id).map((finding) => finding.title);
    expect(titles("NHIM-001").join(" ")).toContain("support-copilot");
    expect(titles("NHIM-001").join(" ")).toContain("rds:prod-customer-pii");
    expect(titles("NHIM-001").join(" ")).not.toContain("docs-helper");
    expect(titles("NHIM-002").join(" ")).toContain("alex.intern@acme.io");
    expect(titles("NHIM-002").join(" ")).toContain("LEGACY_API_KEY");
    expect(titles("NHIM-003").join(" ")).toContain("svc-bi-readonly");
    expect(titles("NHIM-004").join(" ")).toContain("STRIPE_LIVE_KEY");
    expect(titles("NHIM-005").join(" ")).toContain("billing-mcp");

    const guard = AegisRuntimeGuardrail.fromBackend(store.backend());
    await guard.check("docs-helper", "search_kb", { useCache: false });
    const allowed = await guard.check("docs-helper", "search_kb", { useCache: false });
    const denied = await guard.check("support-copilot", "export_billing_records", { useCache: false });
    expect(allowed.effect).toBe("ALLOW");
    expect(denied.effect).toBe("DENY");
    expect(denied.attackChain).toEqual([
      "support-copilot",
      "billing-mcp",
      "OAUTH_BILLING_BOT",
      "role-support-ops",
      "role-prod-billing-admin",
      "rds:prod-customer-pii",
    ]);
    const samples = [];
    for (let index = 0; index < 20; index++) {
      samples.push((await guard.check("support-copilot", "export_billing_records", { useCache: false })).latencyMs);
    }
    samples.sort((left, right) => left - right);
    const p95 = samples[Math.floor(samples.length * 0.95)] ?? samples[samples.length - 1];
    expect(p95).toBeLessThan(30);

    const stored = await store.backend().query(
      "MATCH (agent:AIAgent {name: 'support-copilot'})-[:DECIDED]->(d:ToolDecision {tool_name: 'export_billing_records'}) RETURN d.effect AS effect, d.attack_chain AS chain",
    );
    expect(stored.rows[0]?.effect).toBe("DENY");
    const replay = await guard.check("support-copilot", "export_billing_records", { args: { customer: "acme" } });
    const again = await guard.check("support-copilot", "export_billing_records", { args: { customer: "acme" } });
    expect(again.cached).toBe(true);
    expect(again.effect).toBe("DENY");
    expect(again.argsHash).toBe(replay.argsHash);
    const different = await guard.check("support-copilot", "export_billing_records", { args: { customer: "other" }, useCache: false });
    expect(different.cached).toBe(false);
    expect(different.argsHash).not.toBe(replay.argsHash);

    await approveToolCall(store.backend(), {
      agentId: "support-copilot",
      toolName: "export_billing_records",
      until: "2099-01-01",
      justification: "bridge",
      ownerEmail: "priya.sre@acme.io",
    });
    const released = await guard.check("support-copilot", "export_billing_records", { args: { customer: "acme" }, useCache: false });
    expect(released.effect).toBe("ALLOW");
    expect(released.approvedUntil).toBe("2099-01-01");
    await approveToolCall(store.backend(), {
      agentId: "support-copilot",
      toolName: "export_billing_records",
      until: "2000-01-01",
      justification: "expired",
      ownerEmail: "priya.sre@acme.io",
    });
    const expired = await guard.check("support-copilot", "export_billing_records", { args: { customer: "acme" }, useCache: false });
    expect(expired.effect).toBe("DENY");

    const impact = await credentialImpact(store.backend(), "STRIPE_LIVE_KEY");
    const files = impact?.files.map((file) => file.filePath) ?? [];
    expect(files).toContain("k8s/stripe-secret.yaml");
    expect(files.some((file) => file.includes("billing-export"))).toBe(true);
    expect(files).toContain("agents/mcp.json");
    expect(impact?.consumers.length).toBeGreaterThanOrEqual(4);

    const scores = await scoreIdentities(store.backend());
    expect(scores.length).toBeGreaterThan(10);
    expect(scores.some((score) => score.breakdown.score > 0)).toBe(true);
  });
});
