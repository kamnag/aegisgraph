import { describe, expect, it } from "vitest";
import { diffFindings, runAudit } from "./engine.js";
import type { Finding, GraphBackend, Rule } from "./types.js";

const rule: Rule = {
  id: "NHIM-TEST",
  name: "Test rule",
  severity: "high",
  summary: "test",
  remediation: "fix it",
  cypher: "RETURN 1",
};

function backend(rows: Array<Record<string, unknown>>): GraphBackend {
  return {
    async query() {
      return { columns: [], rows, elapsedMs: 0.4 };
    },
  };
}

const row = {
  subject_id: "agent:support-copilot",
  title: "support-copilot can reach rds:prod-customer-pii",
  message: "5 hop path",
  chain: ["support-copilot", "billing-mcp", "support-copilot"],
  node_ids: ["agent:support-copilot"],
  file_path: "agents/mcp.json",
  line_number: 4,
};

describe("runAudit", () => {
  it("maps rows, drops adjacent duplicate chain entries, and dedupes fingerprints", async () => {
    const report = await runAudit(backend([row, row]), [rule]);
    expect(report.errors).toEqual([]);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.chain).toEqual(["support-copilot", "billing-mcp", "support-copilot"]);
    expect(report.findings[0]?.filePath).toBe("agents/mcp.json");
    expect(report.findings[0]?.fingerprint).toHaveLength(64);
  });

  it("suppresses a finding until the configured date and skips disabled rules", async () => {
    const active = await runAudit(backend([row]), [rule], {
      version: 1,
      failOn: "none",
      rules: {},
      suppressions: [
        { fingerprint: (await runAudit(backend([row]), [rule])).findings[0]!.fingerprint, until: "2999-01-01", justification: "tracked" },
      ],
    });
    expect(active.findings).toHaveLength(0);
    expect(active.suppressed).toHaveLength(1);

    const expired = await runAudit(backend([row]), [rule], {
      version: 1,
      failOn: "none",
      rules: {},
      suppressions: [
        { fingerprint: active.suppressed[0]!.fingerprint, until: "2000-01-01", justification: "expired" },
      ],
    });
    expect(expired.findings).toHaveLength(1);

    const disabled = await runAudit(backend([row]), [rule], {
      version: 1,
      failOn: "high",
      rules: { "NHIM-TEST": { enabled: false } },
      suppressions: [],
    });
    expect(disabled.findings).toHaveLength(0);
  });

  it("uses the fallback query when the primary query throws", async () => {
    let calls = 0;
    const flaky: GraphBackend = {
      async query() {
        calls += 1;
        if (calls === 1) throw new Error("no vector index");
        return { columns: [], rows: [row], elapsedMs: 1 };
      },
    };
    const report = await runAudit(flaky, [{ ...rule, fallbackCypher: "RETURN 2" }]);
    expect(calls).toBe(2);
    expect(report.findings).toHaveLength(1);
    expect(report.errors).toEqual([]);
  });
});

describe("diffFindings", () => {
  it("classifies added, removed, and unchanged fingerprints", () => {
    const kept = { fingerprint: "a" } as Finding;
    const gone = { fingerprint: "b" } as Finding;
    const fresh = { fingerprint: "c" } as Finding;
    const diff = diffFindings([kept, gone], [kept, fresh]);
    expect(diff.unchanged.map((finding) => finding.fingerprint)).toEqual(["a"]);
    expect(diff.removed.map((finding) => finding.fingerprint)).toEqual(["b"]);
    expect(diff.added.map((finding) => finding.fingerprint)).toEqual(["c"]);
  });
});
