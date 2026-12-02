# CLI reference

The binary is `aegis`. In this repo, `pnpm aegis` runs `packages/cli/src/index.ts` through `tsx`. After `pnpm install`, `pnpm exec aegis` also works because the package exposes a `bin`.

Global behavior:

- Exit `0` when the command succeeded and no gate tripped.
- Exit `1` when findings or a guardrail denial meet `--fail-on` or the config.
- Exit `2` when the command failed: missing file, bad flag, locked database, missing Neo4j password.

A `.rl` file stays locked by the process that created or opened it for write until that process exits. Open it read-only from a new command.

## aegis scan [path]

Parse a directory and write a store.

| Flag | Default | Meaning |
|---|---|---|
| `--out <file>` | `<path>/aegisgraph.rl` | Store to create. An existing file is replaced. |
| `--snapshot <file>` | none | Also write a JSON snapshot. |
| `--embedder <kind>` | `local` | `local`, `hash`, or `minilm`. |

## aegis audit

Run rules against a store opened read-only.

| Flag | Default | Meaning |
|---|---|---|
| `--db <file>` | `./aegisgraph.rl`, else the Acme example if it exists | Store |
| `--format <format>` | `table` | `table`, `json`, `markdown`, `sarif` |
| `--output <file>` | stdout | Write the report |
| `--fail-on <severity>` | `failOn` in config, else `none` | `critical`, `high`, `medium`, `low`, `info`, `none` |

## aegis impact <credential>

Print consumers, files, granted identities, and reachable resources. `--db` and `--format table|json`.

## aegis score

Compute blast-radius scores and write `risk_score`. This opens the store for write. `--format table|json`. The table shows the top 30 identities and the four components.

## aegis check

```sh
aegis check --agent support-copilot --tool export_billing_records --db aegisgraph.rl
```

Prints `ALLOW` or `DENY`, the engine latency, and the chain. Exit 1 on `DENY`.

## aegis diff <base.rl> <head.rl>

Compare findings. Prints new, fixed, and unchanged counts. Exit 1 when a new finding reaches `--fail-on` (default `high`).

## aegis export / import

```sh
aegis export --db aegisgraph.rl --out graph.snapshot.json
aegis import --snapshot graph.snapshot.json --out copy.rl
```

The snapshot is version `1.0.0` and contains nodes, relationships, and the embedder id. It is what the browser loads.

## aegis sync

Push the snapshot to Neo4j. See [Neo4j sync](neo4j-sync.md).

## aegis mcp

Start the stdio MCP server. See [MCP server](mcp-server.md). `--db` becomes the default store for tools that omit a path.

## aegis demo

Scan the Acme example, audit it, print the Stripe impact, and run the scripted agent. This is what `pnpm demo` calls.

## aegis init

Write `aegis.config.yaml`. Prompts for the CI threshold when stdout is a terminal. `--yes` writes the default without prompting. Refuses to overwrite an existing file.

## pnpm scripts

| Script | What it does |
|---|---|
| `pnpm demo` | Full Acme walkthrough |
| `pnpm demo:agent` | Guardrail only, against the example `.rl` file |
| `pnpm explorer` | Vite dev server for the browser UI |
| `pnpm build:example` | Rebuild the example `.rl` and both snapshot copies |
| `pnpm bench` | p50 and p95 of the support-agent check |
| `pnpm test` | Unit and integration tests |
| `pnpm typecheck` | `tsc` for libraries and the explorer |
| `pnpm build` | Production build of the explorer |
