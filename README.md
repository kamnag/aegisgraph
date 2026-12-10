# AegisGraph NHIM

Live explorer: [https://aegisgraph.pages.dev](https://aegisgraph.pages.dev)

AegisGraph is an embedded control plane for non-human identity. It reads Terraform, Kubernetes, GitHub Actions, MCP configs, and an ownership file on the machine that already has them, writes one Relate graph file, and answers two questions from that file:

- What can an AI agent reach, through every assume-role hop, not just the role it was given?
- Will this tool call touch production PII or PCI, and can we refuse it before the tool runs?

No IAM data is uploaded to run a scan, an audit, or a guardrail check.

## Use case

Non-human identities already outnumber people, and agents that call MCP tools make the graph deeper. A support agent, a billing MCP server, a hardcoded OAuth token, a role that can assume a production admin role, and a customer database is one path. It is five or six hops. SQL joins and a vector store of policy text do not answer it.

AegisGraph keeps that path in a single `.rl` file. Security teams can put the file in git, open it in a local CLI, load it read-only inside an agent process, or hand the portable snapshot to someone who only has a browser.

The Acme Fintech example is a synthetic company with five stories:

| Story | What you should see |
|---|---|
| Runaway support agent | `support-copilot` reaches `rds:prod-customer-pii` in six names and is blocked |
| Ghost intern key | Offboarded `alex.intern@acme.io` still owns a 240-day hardcoded production key |
| Shadow admin | `svc-bi-readonly` is bound to a policy that sits next to `AdministratorAccess` in the vector index |
| Shared live key | `STRIPE_LIVE_KEY` is wired through three services, one workflow, and two MCP servers |
| Clean agent | `docs-helper` calling `search_kb` is allowed |

## How it uses Relate

Relate runs in-process. There is no Bolt server in the default path.

- **Mode:** single file.
- **Why this mode:** A judge, a CI job, and the guardrail can all open the same `aegisgraph.rl` with no database server. The file is the store of record, so it can sit in git and be inspected after the process exits.
- **What the graph models:** An agent uses an MCP server, that server authenticates with a credential, the credential grants an identity, that identity can assume another identity, and a policy on the identity permits a resource. Owners, tools, and the file and line that defined each of those nodes are in the graph too.

`aegis scan` writes `aegisgraph.rl`. Constraints, a 384-dimension cosine vector index on policy embeddings, and a full-text index on names all live in that file. `aegis audit`, `aegis impact`, and the guardrail open it read-only after the writing process exits.

- **Vector index.** Rule NHIM-003 calls `db.index.vector.queryNodes` so a policy that is named like a read-only role can still sit next to `AdministratorAccess`. If that procedure is unavailable, the same rule computes cosine similarity in TypeScript.
- **WASM.** The browser build of Relate cannot open a `.rl` file. `aegis export` writes a JSON snapshot, and the explorer loads that snapshot into an in-memory WASM database. Queries in the explorer do not leave the page. You can also drop the original Terraform, YAML, and JSON files; the same parsers run in the browser and build a new graph.

`aegis sync` can push the same snapshot to Neo4j or AuraDB later. That step is explicit and uses credentials you pass in. The scan does not do it.

## Setup and run

Requirements: Node.js 20 or newer and pnpm 10 (`npm install -g pnpm` if you do not have it).

```sh
pnpm install
pnpm demo
```

`pnpm demo` scans `examples/acme-fintech`, prints the audit, prints the rotation impact for the shared key, and runs the agent guardrail. A full demo on a laptop is a few seconds. The guardrail query itself is typically under 1 ms after one warmup.

Other entry points:

```sh
pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl
pnpm aegis audit --db examples/acme-fintech/aegisgraph.rl
pnpm aegis impact STRIPE_LIVE_KEY --db examples/acme-fintech/aegisgraph.rl
pnpm demo:agent
pnpm explorer
```

`pnpm explorer` starts the browser UI at `http://localhost:5173`. The checked-in snapshot loads on open.

The product guide is [docs/README.md](docs/README.md). The recording script is [docs/demo.md](docs/demo.md).

## Where the data lives

| Data | Where |
|---|---|
| Source configs | The directory you pass to `aegis scan`. The example is `examples/acme-fintech/`. |
| Graph | One local file, by default `<dir>/aegisgraph.rl`. The example file is checked in. |
| Snapshot for the browser | `aegisgraph.snapshot.json` next to the `.rl` file, and a copy in `apps/wasm-explorer/public/`. |
| Secrets | Never. Parsers keep a SHA-256 fingerprint and drop the plaintext. |
| Browser storage | Optional. The explorer can copy the in-memory graph into the origin's private filesystem. It stays on that machine. |
| Neo4j / AuraDB | Only if you run `aegis sync` with a URI and password. |

Relate allows one writer per file and does not release that lock until the process exits. Run `scan` and `audit` as separate commands. `pnpm demo` keeps a single connection open for the whole script so it does not have to reopen the file.

## Packages

| Package | Role |
|---|---|
| `@aegisgraph/core` | Types, scoring, rule runner |
| `@aegisgraph/ingest` | Parsers, redaction, embeddings, Relate loader |
| `@aegisgraph/rules` | NHIM-001 through NHIM-005, impact, scores, config |
| `@aegisgraph/guardrail` | `withAegisGuard` for the Vercel AI SDK |
| `@aegisgraph/cli` | The `aegis` command |
| `@aegisgraph/mcp-server` | MCP tools for agents |
| `@aegisgraph/reporters` | Table, JSON, Markdown, SARIF |
| `@aegisgraph/sync` | Neo4j / AuraDB push |
| `@aegisgraph/wasm-explorer` | Browser UI |

## License

MIT. See [LICENSE](LICENSE).
