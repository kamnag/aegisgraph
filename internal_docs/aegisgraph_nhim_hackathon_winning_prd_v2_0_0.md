# Product Requirements Document (PRD): AegisGraph NHIM
## Hackathon-Winning Blueprint — Embedded Non-Human Identity & Agentic Blast-Radius Control Plane on Relate by Neo4j

---

## Document Control & Versioning

| Field | Value |
|---|---|
| **Document ID** | `PRD-AEGISGRAPH-NHIM-WIN-002` |
| **Version** | `v2.0.0-hackathon-gold` |
| **Status** | Locked for 8-Day Sprint Execution |
| **Sprint Window** | December 3, 2026 – December 11, 2026 (6:00 PM PST Deadline) |
| **Hackathon Target** | Relate by Neo4j Hackathon — *"Context, connected"* (`relate.devpost.com`) |
| **Stack** | Unified Node.js 20+ / TypeScript Monorepo (`pnpm`, `@relate/relate`, `@relate/relate-wasm`, Vercel AI SDK, `@modelcontextprotocol/sdk`, React + Vite) |
| **Primary Artifact** | Single-file persistent Relate graph (`examples/acme-fintech/aegisgraph.rl`) |

### Changelog

| Version | Date | Summary of Changes |
|---|---|---|
| `v1.0.0` | 2026-11-28 | Initial enterprise PRD on Python (`relate-db`). |
| `v1.1.0` | 2026-11-28 | Migrated to unified Node.js / TypeScript monorepo (`@relate/relate`, `@relate/relate-wasm`, Vercel AI SDK). |
| `v2.0.0` | 2026-12-03 | **Hackathon-Winning Edition:** Ruthlessly scoped for an 8-day sprint. Added strict P0 vs. Cut list, exact 5-scenario synthetic dataset specs, `< 2ms` live agent guardrail demo architecture, zero-install WASM judge playground, and beat-by-beat 3-minute Devpost video script. |

---

## 1. The Winning Thesis (Why This Takes 1st Place)

Most hackathon submissions will treat Relate as a generic memory store for a chatbot. **AegisGraph NHIM wins 1st place because it uses Relate for a problem that *cannot* be solved cleanly without an embedded, single-file graph database:**

1. **Multi-Hop Connected Context (30/30 pts):** Non-Human Identity (NHI) risk is inherently a 4-to-7 hop graph problem (`AI Agent → MCP Server → Hardcoded OAuth Token → IAM Role → AssumeRole → Prod PII DB`). SQL joins and pure vector databases fail at transitive blast-radius traversal.
2. **Why Embedded Matters:** Security teams refuse to upload IAM policies, Terraform states, and secret references to third-party SaaS clouds. Running `@relate/relate` in-process inside a developer's CLI, CI runner, and AI agent runtime guarantees **zero data exfiltration** and **sub-2ms runtime policy checks**.
3. **The Unforgettable "Hero Moment":** During the live demo, an autonomous Vercel AI SDK support agent attempts to execute a seemingly innocent tool call. AegisGraph intercepts it in **1.4 ms**, blocks execution deterministically, and renders the exact 5-hop attack chain it just prevented—all backed by a single `.rl` file checked right into Git.
4. **Zero-Friction Judge Experience:** Judges can either run `pnpm demo` in 10 seconds *or* open the hosted **React + `@relate/relate-wasm`** browser explorer to drag-and-drop `aegisgraph.rl` and run live Cypher 25 queries with zero local setup.

---

## 2. Ruthless 8-Day Scope: P0 (Build) vs. Cut (Post-Hackathon)

To guarantee a bug-free, polished submission by **December 11**, engineering is strictly gated:

### P0 — Must Ship to Win 1st Prize
- [x] **Unified `pnpm` TypeScript Monorepo** (`packages/core`, `packages/ingest`, `packages/guardrail`, `packages/cli`, `apps/wasm-explorer`).
- [x] **Local Zero-Upload Ingester (`aegis scan`):** Parses 4 concrete config formats in `examples/acme-fintech/` (Terraform `.tf`, Kubernetes `.yaml`, GitHub Actions `.yml`, `mcp.json`) + `owners.csv`, redacts raw secrets with SHA-256 fingerprints, generates local 384-dim embeddings via `@huggingface/transformers`, and writes `aegisgraph.rl` in a single ACID transaction.
- [x] **5 Lethal NHIM Detection Rules (`aegis audit`):** 4 pure multi-hop Cypher 25 rules + 1 Hybrid Vector + Graph Shadow Admin rule, outputting a crisp color-coded terminal table and JSON/Markdown report.
- [x] **Safe Secret Rotation Impact CLI (`aegis impact`):** Instant downstream breakage tree for any leaked credential.
- [x] **Live Vercel AI SDK Runtime Guardrail (`withAegisGuard`) + Relate MCP Server:** Interactive CLI/UI demo showing the *Runaway Support Agent* getting blocked in `< 2ms` and the *Scoped Read-Only Agent* passing with `ALLOW`.
- [x] **Zero-Install Browser WASM Explorer (`apps/wasm-explorer`):** Hosted static site (Vercel/Cloudflare Pages) using `@relate/relate-wasm` + OPFS + React Flow/Cytoscape.js with pre-loaded `acme-fintech/aegisgraph.rl`, one-click attack path highlighting, and a live Cypher 25 query box.

### Explicitly CUT for Hackathon (Do Not Build Before Dec 11)
- ~~Neo4j AuraDB Federation (`aegis sync`)~~ — Mention as "Enterprise Roadmap" in README only.
- ~~SARIF 2.1.0 & GitHub Action Diff Gate (`aegis diff`)~~ — Terminal + Markdown output is faster to build and better for video demos.
- ~~15+ Compliance Rules~~ — 5 deeply visualizable, realistic attack scenarios beat 15 shallow regex rules.
- ~~Multi-tenant Auth / Login / Backend API~~ — Everything runs locally in Node.js or client-side in WASM.

---

## 3. System Architecture & Monorepo Layout

### 3.1 Architecture Diagram

```text
+---------------------------------------------------------------------------------+
|                   ZERO-EXFILTRATION LOCAL / BROWSER BOUNDARY                    |
|                                                                                 |
|  [examples/acme-fintech/]               [packages/ingest (Node.js / TS)]        |
|  - infra/iam.tf                         +------------------------------------+  |
|  - k8s/rbac.yaml                  --->  | Parsers + SHA-256 Secret Redactor  |  |
|  - .github/workflows/deploy.yml         | + Local MiniLM Embedder (ONNX)     |  |
|  - agents/mcp.json                      +-----------------+------------------+  |
|  - hr/owners.csv                                          | ACID Tx (C FFI)     |
|                                                           v                     |
|                                         +------------------------------------+  |
|                                         |   Relate by Neo4j (@relate/relate) |  |
|                                         |         [ aegisgraph.rl ]          |  |
|                                         |  • Cypher 25 Property Graph        |  |
|                                         |  • Vector Index (384-dim cosine)   |  |
|                                         |  • Full-Text Index (Identifiers)   |  |
|                                         +-----+--------------------+------+--+  |
|                                               |                    |      |     |
|           +-----------------------------------+                    |      |     |
|           v                                                        v      v     |
|  +----------------------+                               +---------------+ +---+ |
|  | packages/cli         |                               | packages/     | |WASM|
|  | • aegis scan         |                               | guardrail     | |App |
|  | • aegis audit        |                               | (readOnly)    | |OPFS|
|  | • aegis impact       |                               | • Vercel AI   | |UI  |
|  +----------------------+                               |   SDK Wrapper | +---+ |
|                                                         | • Relate MCP  |       |
|                                                         +-------+-------+       |
|                                                                 ^ (<2ms check)  |
|                                                         +-------+-------+       |
|                                                         | Live AI Agent |       |
|                                                         | (Demo Runner) |       |
|                                                         +---------------+       |
+---------------------------------------------------------------------------------+
```

### 3.2 Exact Monorepo Directory Structure

```text
aegisgraph-nhim/
├── packages/
│   ├── core/                     # Shared TS types, Cypher 25 queries, risk scoring (Node + Browser safe)
│   │   ├── src/schema.ts         # Cypher 25 DDL (constraints, vector & fulltext indexes)
│   │   ├── src/queries.ts        # All 5 audit queries, impact query, guardrail query
│   │   ├── src/risk.ts           # Composite Blast-Radius Score (R_NHI) calculator
│   │   └── src/types.ts          # Zod schemas & GraphNode/GraphEdge interfaces
│   ├── ingest/                   # Local IaC parsers, redactor, Transformers.js embedder
│   │   ├── src/parsers/          # terraform.ts, k8s.ts, githubActions.ts, mcp.ts, owners.ts
│   │   ├── src/redactor.ts       # Strict zero-plaintext SHA-256 credential fingerprinter
│   │   ├── src/embedder.ts       # @huggingface/transformers (Xenova/all-MiniLM-L6-v2)
│   │   └── src/loader.ts         # @relate/relate ACID batch loader -> aegisgraph.rl
│   ├── guardrail/                # Embedded runtime policy engine
│   │   ├── src/guardrail.ts      # AegisRuntimeGuardrail (Database.open(..., { readOnly: true }))
│   │   ├── src/vercelAdapter.ts  # withAegisGuard() wrapper for Vercel AI SDK tools
│   │   └── src/demoAgent.ts      # Runnable live demo: Runaway Agent (DENY) vs Clean Agent (ALLOW)
│   └── cli/                      # Executable CLI (`aegis`)
│       └── src/index.ts          # Commander + Clack UI for scan, audit, impact, demo
├── apps/
│   └── wasm-explorer/            # Vite + React + Tailwind + Cytoscape.js + @relate/relate-wasm
│       ├── public/aegisgraph.rl  # Pre-loaded snapshot for instant 1-click judge demo
│       └── src/                  # OPFS loader, interactive attack-path graph, Cypher console
├── examples/
│   └── acme-fintech/             # Realistic synthetic enterprise repo + checked-in aegisgraph.rl
├── package.json
└── pnpm-workspace.yaml
```

---

## 4. Graph Ontology & Cypher 25 Specification

### 4.1 Core Nodes (8 Focused Labels)
- `:HumanOwner` (`id`, `email`, `team`, `status`: `ACTIVE | OFFBOARDED`)
- `:AIAgent` (`id`, `name`, `framework`, `autonomy_level`: `READ_ONLY | AUTONOMOUS`)
- `:MCPServer` (`id`, `name`, `transport`, `verified`)
- `:Tool` (`id`, `name`, `action_type`: `READ | WRITE | ADMIN`, `description`, `embedding`)
- `:Credential` (`id`, `name`, `fingerprint_sha256`, `cred_type`, `is_hardcoded`, `age_days`)
- `:NHIdentity` (`id`, `name`, `nhi_type`, `provider`, `risk_score`)
- `:Policy` (`id`, `name`, `actions`, `wildcard_score`, `raw_summary`, `embedding`)
- `:Resource` (`id`, `arn_or_uri`, `resource_type`, `environment`: `PROD | STAGING | DEV`, `data_classification`: `PII | PCI | PUBLIC`, `criticality`: `1..10`)
- `:CodeArtifact` (`id`, `file_path`, `line_number`, `artifact_type`)

### 4.2 Core Relationships
- `(:HumanOwner)-[:OWNS]->(:NHIdentity | :AIAgent)`
- `(:AIAgent)-[:USES_MCP]->(:MCPServer)`
- `(:MCPServer)-[:EXPOSES]->(:Tool)`
- `(:MCPServer | :CodeArtifact)-[:AUTHENTICATES_WITH {injection_method}]->(:Credential)`
- `(:Credential)-[:GRANTS_IDENTITY]->(:NHIdentity)`
- `(:NHIdentity)-[:CAN_ASSUME {cross_account}]->(:NHIdentity)`
- `(:NHIdentity)-[:BOUND_TO]->(:Policy)`
- `(:Policy)-[:PERMITS {privilege_level}]->(:Resource)`
- `(:NHIdentity | :Credential | :Policy)-[:DEFINED_IN]->(:CodeArtifact)`

### 4.3 Composite Blast-Radius Score ($R_{\text{NHI}}$)
Every identity receives an explainable score $R_{\text{NHI}} \in [0, 100]$:

$$R_{\text{NHI}} = \min\left(100,\; 0.40 \cdot B_{\text{reach}} + 0.25 \cdot H_{\text{cred}} + 0.20 \cdot E_{\text{esc}} + 0.15 \cdot O_{\text{orphan}}\right)$$

Where $B_{\text{reach}} = \sum_{r} \frac{C(r) \cdot P(r)}{d(\text{NHI}, r)}$ discounts resource criticality $C(r)$ and privilege level $P(r) \in \{1, 2.5, 5\}$ by shortest graph hop distance $d(\text{NHI}, r)$.

---

## 5. The 5 Synthetic Enterprise Attack Scenarios (`examples/acme-fintech/`)

The pre-populated `examples/acme-fintech/aegisgraph.rl` (120+ nodes, 260+ edges) is engineered so every single query produces a crystal-clear, memorable story for judges:

| # | Scenario Name | Rule ID | Graph Pattern & Why It Wows Judges |
|---|---|---|---|
| **1** | **The Runaway Support Agent** *(Hero Demo)* | `NHIM-001` | `AIAgent("support-copilot") → MCPServer("billing-mcp") → Credential("OAUTH_BILLING_BOT") → NHIdentity("role-support-ops") → [:CAN_ASSUME] → NHIdentity("role-prod-billing-admin") → Resource("rds:prod-customer-pii")`. **5-hop transitive escalation** blocked live in `< 2ms`. |
| **2** | **The Ghost Intern Key** | `NHIM-002` | `HumanOwner("alex.intern@acme.io", status: "OFFBOARDED") → [:OWNS] → NHIdentity("svc-legacy-ci")` authenticated via a **240-day-old hardcoded API key** in `.github/workflows/deploy.yml` with `PROD` `ADMIN` access. |
| **3** | **The Shadow Admin** *(Hybrid Vector + Graph)* | `NHIM-003` | `NHIdentity("svc-bi-readonly")` looks harmless by name, but its attached policy (`"Allow all actions across billing, IAM, and S3 buckets"`) has **0.89 cosine similarity** to `AdministratorAccess` via Relate's native `CREATE VECTOR INDEX`. |
| **4** | **The Blast-Radius Bomb** *(Rotation Impact)* | `NHIM-004` | `Credential("STRIPE_LIVE_KEY")` is shared across 3 microservices, 1 GitHub Action, and 2 MCP servers. Running `aegis impact` maps every exact file and line number that will break if rotated blindly. |
| **5** | **The Clean Least-Privilege Agent** *(Control Case)* | `PASS` | `AIAgent("docs-helper") → MCPServer("kb-mcp") → Resource("s3:public-docs", environment: "DEV", classification: "PUBLIC")`. Passes `withAegisGuard` with `ALLOW` in `< 1.5ms` to prove zero false positives. |

---

## 6. Key Implementation Specs

### 6.1 Embedded Vercel AI SDK Guardrail (`packages/guardrail/src/guardrail.ts`)
- Opens `aegisgraph.rl` via `Database.open(dbPath, { readOnly: true })` (in-process Rust FFI).
- Wraps any Vercel AI SDK `tool()` using `withAegisGuard(agentId, toolName, baseTool)`.
- Before `execute()` runs, executes a parameterized Cypher 25 query checking if the agent's MCP server has any transitive `WRITE/ADMIN` path to `PROD` `PII/PCI` resources.
- Measures and returns exact `latencyMs` (target: `0.8ms – 2.5ms`) alongside the exact `attackChain` array of node names.

### 6.2 Zero-Install Browser WASM Explorer (`apps/wasm-explorer/`)
- **Auto-loads** `/aegisgraph.rl` on page open so judges see the live graph in **under 2 seconds** without uploading anything (plus a drag-and-drop zone for custom `.rl` files).
- **Left Panel:** 5 clickable Attack Scenario cards (clicking a card runs the live Cypher 25 query in `@relate/relate-wasm` and highlights the exact red attack path on the canvas).
- **Center Canvas:** Interactive Cytoscape.js / React Flow graph colored by node type (Purple = AI Agent, Orange = Credential, Red = Prod PII DB).
- **Bottom Drawer:** Live Cypher 25 Console + Latency badge (`Executed in 1.2ms locally in WASM — 0 network requests`).

---

## 7. Day-by-Day 8-Day Execution Plan (Dec 3 – Dec 11, 2026)

| Day | Date | Milestone & Deliverable |
|---|---|---|
| **Day 1** | **Thu, Dec 3** | Initialize `pnpm` TypeScript monorepo. Install `@relate/relate`. Build `packages/core` (Cypher 25 DDL, types, 5 core queries). Verify single-file `.rl` creation and query execution. |
| **Day 2** | **Fri, Dec 4** | Create realistic `examples/acme-fintech/` IaC files (Terraform, K8s, GH Actions, `mcp.json`, `owners.csv`). Build `packages/ingest` parsers + SHA-256 secret redactor. |
| **Day 3** | **Sat, Dec 5** | Add local `@huggingface/transformers` (`all-MiniLM-L6-v2`) embeddings to `packages/ingest` and wire Relate's `CREATE VECTOR INDEX`. Generate and commit `examples/acme-fintech/aegisgraph.rl`. |
| **Day 4** | **Sun, Dec 6** | Build `packages/cli` (`aegis scan`, `aegis audit`, `aegis impact`) with polished terminal output (`@clack/prompts` + `cli-table3`). Verify all 5 scenarios pass with 100% accuracy. |
| **Day 5** | **Mon, Dec 7** | Build `packages/guardrail` (`AegisRuntimeGuardrail`, `withAegisGuard` for Vercel AI SDK) + runnable `pnpm demo:agent` showing live `DENY` vs. `ALLOW` + `relate serve --mcp stdio --read-only` test. |
| **Day 6** | **Tue, Dec 8** | Build `apps/wasm-explorer` (Vite + React + `@relate/relate-wasm` + Cytoscape.js). Wire the 5 one-click attack-path buttons and live Cypher console. |
| **Day 7** | **Wed, Dec 9** | Deploy `wasm-explorer` to Vercel/Cloudflare Pages. Write `vitest` test suite for core queries and guardrail. Polish README to match exact Devpost template. |
| **Day 8** | **Thu, Dec 10 – Fri, Dec 11** | Record and edit the crisp **3-minute demo video**. Final end-to-end clean-clone test (`git clone` -> `pnpm install` -> `pnpm demo`). Add GitHub topic `relate`. Submit on `relate.devpost.com` **at least 4 hours before 6:00 PM PST**. |

---

## 8. Beat-by-Beat 3-Minute Winning Demo Video Script

*Target length: 2:45 – 3:00. High energy, zero fluff, 1080p zoomed-in terminal & browser.*

- **0:00 – 0:25 | The Hook (The Problem):**
  - *Visual:* Split screen showing an AI coding/support agent calling an MCP tool, then a flash of an IAM spiderweb.
  - *Voiceover:* "Non-human identities now outnumber humans 50 to 1—and AI agents with MCP tools are making it exponentially worse. Traditional scanners only find where a key lives. They have no idea what an AI agent can *transitively* reach—and enterprises refuse to upload IAM configs to SaaS clouds."
- **0:25 – 0:55 | Zero-Upload Scan into Single-File Relate (`aegis scan` & `audit`):**
  - *Visual:* Terminal runs `pnpm aegis scan ./examples/acme-fintech` (completes in ~1.8s, creates `aegisgraph.rl`), then `pnpm aegis audit`.
  - *Voiceover:* "Meet AegisGraph NHIM, powered by Relate by Neo4j. In under two seconds, it parses Terraform, Kubernetes, GitHub Actions, and MCP configs locally—redacting raw secrets—into a single portable `.rl` graph file. Zero cloud uploads. Instantly, Cypher 25 surfaces a 5-hop attack chain from our support agent to Production PII, an offboarded intern's hardcoded key, and—using Relate's native vector index—a Shadow Admin disguised as a read-only account."
- **0:55 – 1:45 | The Hero Moment (Live `< 2ms` Agent Guardrail):**
  - *Visual:* Run `pnpm demo:agent`. First, `docs-helper` calls `search_kb` → **GREEN ALLOW (1.1 ms)**. Next, `support-copilot` attempts to call `export_billing_records` → **RED BLOCKED (1.4 ms)** printing the exact 5-hop chain (`support-copilot → billing-mcp → OAUTH_BILLING_BOT → role-support-ops → role-prod-billing-admin → rds:prod-customer-pii`).
  - *Voiceover:* "Because Relate runs in-process inside Node.js via C FFI, we embed `aegisgraph.rl` directly inside our Vercel AI SDK agent as a read-only guardrail. Watch: the scoped docs agent is allowed in 1.1 milliseconds. When the runaway support agent tries to invoke a billing tool, Relate traverses 5 hops in 1.4 milliseconds and deterministically blocks it before the tool ever executes."
- **1:45 – 2:30 | Zero-Install Browser WASM Explorer:**
  - *Visual:* Switch to live hosted React + `@relate/relate-wasm` app. Click **"Scenario 1: Runaway Support Agent"** → red attack path lights up. Run a live Cypher query in the bottom console showing `0 network requests`.
  - *Voiceover:* "Because the entire security posture lives in one `.rl` file, incident responders—and you as judges—can open it directly in our browser WASM explorer. Click any finding to trace the blast radius visually, or run live Cypher 25 queries completely offline."
- **2:30 – 2:55 | Closing & Reproducibility:**
  - *Visual:* Show GitHub repo with `examples/acme-fintech/aegisgraph.rl` checked in and `pnpm demo` command.
  - *Voiceover:* "AegisGraph NHIM turns Relate by Neo4j into an embedded security brain for the agentic era. Clone the repo, run `pnpm demo`, or try the live WASM explorer right now."

---

## 9. Mandatory Devpost Submission Checklist

- [ ] **GitHub Topic Tag:** `relate` (mandatory) + `relate-neo4j-hackathon` added to public repo.
- [ ] **Checked-In `.rl` Store:** `examples/acme-fintech/aegisgraph.rl` committed directly to Git so judges can inspect it immediately.
- [ ] **Exact README Sections:** `# AegisGraph NHIM`, `## Use case`, `## How it uses Relate` (explicitly naming `single file` + `WASM` modes), `## Setup and run`, `## Where the data lives`.
- [ ] **Live WASM URL:** Hosted static link included at the very top of the Devpost submission and GitHub README.
- [ ] **Public Demo Video:** Under 3 minutes, YouTube/Vimeo, no login wall.

---
*End of Document — `PRD-AEGISGRAPH-NHIM-WIN-002` (`v2.0.0-hackathon-gold`)*