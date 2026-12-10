# AegisGraph

AegisGraph reads Terraform, Kubernetes, GitHub Actions, MCP configs, and `owners.csv` on your machine and writes one Relate file, `aegisgraph.rl`. Cypher then answers which agent can reach production data. The same file blocks that tool call before it runs. Nothing is uploaded. The recording steps are in [demo.md](demo.md).

## Run

Node.js 20 or newer and pnpm 10.

```sh
pnpm install
pnpm demo
```

`pnpm demo` scans `examples/acme-fintech`, prints five findings, shows what breaks if `STRIPE_LIVE_KEY` is rotated, and allows `docs-helper` while denying `support-copilot`.

Point it at your own tree:

```sh
pnpm aegis scan ./your-repo --out ./aegisgraph.rl
pnpm aegis audit --db ./aegisgraph.rl
```

The scanner reads `*.tf`, Kubernetes YAML, `.github/workflows/*.yml`, `mcp.json`, `agents/registry.json`, and `owners.csv`. Other files are skipped. The HCL parser covers the example's shape: resource blocks, quoted strings, maps, and policy JSON stored as a string.

| Command | What it does |
|---|---|
| `aegis audit` | Runs the five rules. Prints a table. `--format json`, `markdown`, or `sarif`. |
| `aegis impact <credential>` | Lists who uses a credential and which files break if it is rotated. |
| `aegis score` | Writes `risk_score` on each identity. Opens the file for write. |
| `aegis check --agent <id> --tool <name>` | ALLOW or DENY. Writes a `ToolDecision`. Exit 1 on DENY. |
| `aegis approve --agent <id> --tool <name> --until YYYY-MM-DD` | The owner's approval. Add `--by email` when there is more than one owner. |
| `aegis export --out snapshot.json` | JSON snapshot for the browser. The browser cannot open `.rl`. |
| `aegis diff <base.rl> <head.rl>` | Fails when a new finding reaches `--fail-on` (default high). |
| `aegis sync --uri <bolt> --password <secret>` | Optional push to Neo4j or AuraDB. The scan does not do this. |
| `aegis mcp` | stdio MCP server: `aegis_audit`, `aegis_impact`, `aegis_check_tool_call`, `aegis_query`, `aegis_score`. |
| `aegis init` | Writes `aegis.config.yaml`. |

Exit 0 is success. Exit 1 means a finding or a denial reached the gate. Exit 2 means the command failed. `--fail-on` defaults to `none` unless the config says otherwise. `--db` defaults to `./aegisgraph.rl`, then `examples/acme-fintech/aegisgraph.rl`.

One process can hold a `.rl` file. The holder keeps the lock until it exits. `aegis check`, `aegis approve`, `aegis score`, and the guardrail open the file for write. Run `aegis audit` as its own command.

`aegis.config.yaml` can set `failOn`, disable a rule, change its severity, and list suppressions. A suppression matches a finding fingerprint and may include `until: YYYY-MM-DD` and a justification. `customRulesDir` points at extra rules. Each rule is Cypher that returns `subject_id`, `title`, and optionally `message`, `chain`, `node_ids`, `file_path`, and `line_number`.

## Rules

| Rule | Severity | What it finds |
|---|---|---|
| NHIM-001 | critical | An agent reaches production PII or PCI through MCP, a credential, and assume-role hops. |
| NHIM-002 | critical | An offboarded human still owns an identity that uses a stale hardcoded production key. |
| NHIM-003 | high | A policy named like read-only sits next to `AdministratorAccess` in the vector index. |
| NHIM-004 | high | One credential is reused across many consumers. |
| NHIM-005 | high | An unverified MCP server exposes an admin tool and a hardcoded credential. |

`docs-helper` calling `search_kb` is the clean case. It must be allowed.

`aegis score` uses `R = min(100, 0.40*B + 0.25*H + 0.20*E + 0.15*O)`. B is reach (criticality times privilege, divided by distance). Privilege weights are 1, 2.5, and 5. H is worse for an old hardcoded credential. E grows with assume-role hops. O is 100 when the owner is missing or offboarded.

## Guardrail

```ts
const guard = AegisRuntimeGuardrail.open("./aegisgraph.rl");
const wrapped = withAegisGuard(guard, "docs-helper", "search_kb", tool);
```

On DENY, `execute` throws `AegisDeniedError` and does not call the tool. The decision is stored on the agent in the `.rl` file, with the tool name, a hash of the arguments, and the path. The same arguments return that decision again. Different arguments are checked again. A change to roles, policies, or credentials drops the stored decision.

A DENY stays until the human who owns the agent approves it:

```sh
pnpm aegis approve --agent support-copilot --tool export_billing_records --until 2026-12-31 --by priya.sre@acme.io --db examples/acme-fintech/aegisgraph.rl
```

The next check is ALLOW through that date. If the query throws, the default is to deny. `{ failClosed: false }` allows the call and puts the error in `reason`. Inside `pnpm demo` the guardrail uses the connection the scan already holds.

## Graph

Node ids are stable: `agent:support-copilot`, `credential:STRIPE_LIVE_KEY`. Labels are `HumanOwner`, `AIAgent`, `MCPServer`, `Tool`, `Credential`, `NHIdentity`, `Policy`, `Resource`, `CodeArtifact`, and `ToolDecision`. The edges are `OWNS`, `USES_MCP`, `EXPOSES`, `AUTHENTICATES_WITH`, `GRANTS_IDENTITY`, `CAN_ASSUME`, `BOUND_TO`, `PERMITS`, `DEFINED_IN`, `DECIDED`, and `APPROVES`. Secret literals are stored as `sha256:` fingerprints. References such as `${VAR}` are not hashed.

The checked-in store is `examples/acme-fintech/aegisgraph.rl`. The browser copy is `aegisgraph.snapshot.json` beside it and in `apps/wasm-explorer/public/`.

## Browser

```sh
pnpm aegis export --db examples/acme-fintech/aegisgraph.rl --out apps/wasm-explorer/public/aegisgraph.snapshot.json
pnpm explorer
```

Open `http://localhost:5173`. The page loads the snapshot into Relate WASM. Scenario cards run the same rules. Stored decisions are listed under the cards. The hosted copy of the Acme snapshot is [https://aegisgraph.pages.dev](https://aegisgraph.pages.dev). A local scan does not change that site.

## CI and Neo4j

`.github/actions/aegis-gate` runs a scan and uploads SARIF. `aegis diff` fails the job on new high findings. `aegis sync` copies the graph to Neo4j with `MERGE`. It does not delete nodes that disappeared locally. Schema statements the server rejects are skipped.

## When something fails

An internal error on open means another process still holds the file. Close that terminal. An empty audit means the path is wrong, the rules are disabled, or every finding is suppressed. `minilm` needs `@huggingface/transformers`; the default embedder is `local` and does not download a model.
