# Demo and submission

Keep this file open on a second screen. Record from the repo root.

Devpost accepts a video of at most 2 minutes. This card is the longer script. For the submission, stop after the browser beat, around 2:00, and skip the close.

Start and stop the recording with `Win+Alt+R`. Zoom the terminal with `Ctrl` and `+` until `rds:prod-customer-pii` is easy to read. Close any other terminal that has the `.rl` file open, or the scan will fail.

Do not start the explorer before the scan. Audit only prints findings. After the audit, `aegis export` writes the JSON the browser loads. The browser cannot open the `.rl` file.

Say the quoted line while you do the steps. If a live number is lower than a sentence, say the number on screen.

## 0:00 – 0:25 Hook

Leave the terminal on screen. The browser stays closed.

> When you give an agent a key, that key opens a tool, the tool is held by a role, and that role is often allowed to assume another role. Very little will tell you where the chain actually ends. A scanner can find the key, but following it is a different problem, and it is not one you should have to solve by uploading your identity configuration to someone else's cloud. So we built this to run here, on the laptop.

## 0:25 – 0:55 Scan and audit

1. Type `pnpm aegis scan examples/acme-fintech --out reports/aegisgraph.rl` and press Enter.
2. Wait for the file count, node count, edge count, and "secrets redacted." Do not scroll.
3. Type `pnpm aegis audit --db reports/aegisgraph.rl` and press Enter.
4. Leave the five rows on screen: NHIM-001 through NHIM-005. Do not scroll.

> This is AegisGraph, built on Relate by Neo4j. One command reads the Terraform, the Kubernetes manifests, the GitHub Actions workflows, and the MCP configuration, here on the machine. It removes every secret, and it writes what remains into a single file. Nothing is uploaded. The audit then walks that file and returns five findings. A support agent can reach customer data in production. An intern who left months ago still has a key sitting in a workflow. And a role named read-only is, according to Relate's vector index, effectively an administrator. That is the kind of connection a list of files will never show you.

## 0:55 – 1:45 Guardrail

5. Type `pnpm demo:agent reports/aegisgraph.rl` and press Enter.
6. Leave both lines visible: `ALLOW` for `docs-helper` / `search_kb`, then `DENY` for `support-copilot` / `export_billing_records`.
7. Read the chain under the denial: `support-copilot` → `billing-mcp` → `OAUTH_BILLING_BOT` → `role-support-ops` → `role-prod-billing-admin` → `rds:prod-customer-pii`.

> This command is a simulation: two scripted agents, and no live model. The documentation agent asks to search, and that is allowed. The support agent asks to export billing records. It does not read the database out of a file. It asks to run a tool, and the file we just built already shows that this tool reaches the customer database, through the MCP server, a token, and two roles. The call is refused before the tool runs, and that decision stays in the same file until the owner says yes. The approval expires.

Do not run `aegis approve` in the 2-minute recording. After this process exits, the follow-up is:

```sh
pnpm aegis approve --agent support-copilot --tool export_billing_records --until 2026-12-31 --by priya.sre@acme.io --db reports/aegisgraph.rl
```

## 1:45 – 2:30 Browser

8. Type `pnpm aegis export --db reports/aegisgraph.rl --out apps/wasm-explorer/public/aegisgraph.snapshot.json` and press Enter.
9. In a second terminal, type `pnpm explorer` and press Enter. Wait for `http://localhost:5173`.
10. Open that address. Wait until the left side says `341 nodes · 340 edges · local WASM`.
11. Click **NHIM-001 / Runaway agent reaches production sensitive data**. Keep the browser wide. The other nodes drop away. Six steps stay on screen, in a line, linked in red.
12. Show the badge: the query ran locally and made `0 network requests`.
13. Click **Run Cypher**. The result includes `support-copilot can reach rds:prod-customer-pii`.
14. Click **PASS / Clean least-privilege agent**. That card turns green.

> The same graph can be given to someone else. We export a snapshot, open it in a browser, and Relate runs here, in WebAssembly, on this machine. When you select the runaway agent, everything else moves aside, and the six steps remain as a single line, drawn in red. You can run the query yourself. The badge is the detail I want you to notice: the query ran locally, and it made no network requests. The security graph never left the room. The clean agent is drawn in green, because the same check should also be able to say that a path is safe.

Stop here for the Devpost upload.

## 2:30 – 2:55 Close

15. Return to the first terminal, not the one still running `pnpm explorer`.
16. Type `pnpm demo` and leave it on screen. Do not press Enter.
17. Press `Win+Alt+R` to stop.

> AegisGraph keeps every path your agents can take in one file, on your machine. Clone the repository, run `pnpm demo`, and you can see it for yourself.

Upload the file on YouTube as Unlisted, or on Vimeo so anyone with the link can watch. No login and no payment. Use your own voice. Do not use copyrighted music.

`scripts/demo.ps1` and `scripts/demo.sh` run scan, audit, impact, and the guardrail with a pause between steps. Set `AEGIS_DEMO_PAUSE=0` to skip the pauses.

## What a good run shows

- NHIM-001 names `support-copilot` and `rds:prod-customer-pii`.
- NHIM-002 names `alex.intern@acme.io`.
- NHIM-003 names `svc-bi-readonly`.
- NHIM-004 says `STRIPE_LIVE_KEY` is reused.
- NHIM-005 names `billing-mcp` and `export_billing_records`.
- The guardrail prints ALLOW for `docs-helper` and DENY for `support-copilot`.

## Devpost

Deadline: 11 December 2026, 6:00 PM Pacific.

- Public GitHub repo with topics `relate` (required) and `relate-neo4j-hackathon`.
- `examples/acme-fintech/aegisgraph.rl` committed.
- Root README has Use case, How it uses Relate, Setup and run, and Where the data lives.
- Live explorer: [https://aegisgraph.pages.dev](https://aegisgraph.pages.dev).
- Video at most 2 minutes, no login wall.
- Say the project uses Relate as a single `.rl` file and in WASM, plus TypeScript, the Vercel AI SDK, and the MCP SDK. Disclose that Cursor was used to build it. The judged path needs no API key.

**Title:** AegisGraph NHIM

**Tagline:** An embedded blast-radius control plane for AI agents, in one Relate file.

**About:** An agent, an MCP server, a credential, a role, and the role that role can assume are one path to a production database. AegisGraph parses Terraform, Kubernetes, GitHub Actions, and MCP configs locally, redacts secrets, and writes a single `.rl` file. Cypher finds the path. The same file blocks the tool call before it runs. A snapshot of that file opens in the browser.
