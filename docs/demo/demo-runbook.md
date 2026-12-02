# Demo runbook

Use this when you are recording or walking a reviewer through Acme Fintech. The scripted form is [demo.ps1](demo.ps1) and [demo.sh](demo.sh). They pause between steps. Set `AEGIS_DEMO_PAUSE=0` to skip the pauses.

From the repository root, after `pnpm install`:

## 1. Scan

```sh
pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl
```

Expect about 14 files, 340 or more nodes, 340 or more edges, and 6 redacted secrets. The command finishes in a few seconds. It replaces the `.rl` file.

If this command reports an internal error, a previous process still holds the file. Close that terminal. [Troubleshooting](../troubleshooting.md) has the details.

## 2. Audit

```sh
pnpm aegis audit --db examples/acme-fintech/aegisgraph.rl
```

Expect five rows:

| Rule | Title contains |
|---|---|
| NHIM-001 critical | `support-copilot` and `rds:prod-customer-pii` |
| NHIM-002 critical | `alex.intern@acme.io` and `LEGACY_API_KEY` |
| NHIM-003 high | `svc-bi-readonly` |
| NHIM-004 high | `STRIPE_LIVE_KEY` reused across several consumers |
| NHIM-005 high | `billing-mcp` exposes `export_billing_records` |

`docs-helper` must not be in the table. Exit code is 0 because the example has no `aegis.config.yaml` and the default gate is `none`.

## 3. Impact

```sh
pnpm aegis impact STRIPE_LIVE_KEY --db examples/acme-fintech/aegisgraph.rl
```

Expect the payments, billing-api, and refunds deployments, `billing-export.yml`, and both Stripe MCP servers. The fingerprint is a prefix of a SHA-256, not the key.

## 4. Guardrail

```sh
pnpm demo:agent
```

Expect:

```text
ALLOW  docs-helper        search_kb
DENY   support-copilot    export_billing_records
       support-copilot → billing-mcp → OAUTH_BILLING_BOT → role-support-ops → role-prod-billing-admin → rds:prod-customer-pii
```

The times are engine times. On a quiet laptop they are under 1 ms. `pnpm bench` prints p50 and p95 over 50 calls. The product target is under 2 ms. Do not read a 0.5 ms result as a failure to match a slide that says 1.4 ms. Both are inside the target.

## 5. Browser

```sh
pnpm explorer
```

Open `http://localhost:5173`. Click "Runaway agent reaches production sensitive data". The path turns red. Click "Clean least-privilege agent". That path turns green. Run the query already in the console and point at the badge that says the query was local and made 0 network requests.

## One command

`pnpm demo` runs the scan, the audit, the impact, and the guardrail in one process. Use it when you are not showing separate shell commands. Use the four commands above when the recording needs a visible prompt between them.

## Reset

[reset-demo.ps1](reset-demo.ps1) and [reset-demo.sh](reset-demo.sh) delete the generated `.rl` and snapshot files so the next scan shows creation. Restore the checked-in copies with git if you need them back before the next scan:

```sh
git checkout -- examples/acme-fintech/aegisgraph.rl examples/acme-fintech/aegisgraph.snapshot.json apps/wasm-explorer/public/aegisgraph.snapshot.json
```
