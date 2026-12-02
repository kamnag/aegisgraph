# Architecture

AegisGraph is a pnpm workspace. Libraries are TypeScript source. The CLI runs them through `tsx`, so `pnpm install` is enough to execute `pnpm demo`. The browser app is built with Vite.

```text
configs (tf, yaml, json, csv)
        |
        v
  packages/ingest          parsers, SHA-256 redaction, local embeddings
        |
        v
  aegisgraph.rl            Relate, single file, one writer process
        |
        +----> packages/rules        Cypher rules, impact, scores
        +----> packages/guardrail    read-only check before tool execute
        +----> packages/mcp-server   the same checks as MCP tools
        +----> packages/cli          aegis scan | audit | impact | ...
        |
        +----> JSON snapshot -------> apps/wasm-explorer (Relate WASM)
        |
        +----> aegis sync -----------> Neo4j or AuraDB, only when asked
```

## Why the file lock matters

`@relate/relate` allows one writer for a store. The Node client does not expose a close call, so the lock lasts until the process exits. A second `Database.open` of the same path in that process fails.

Consequences:

- `aegis scan` and `aegis audit` must be separate processes. The shell examples do that.
- `pnpm demo` opens the store once and reuses the connection for the audit, the impact query, and the guardrail.
- Two different `.rl` files can be open together. `aegis diff` relies on that.
- Read-only opens work after the writer has exited. The guardrail uses `{ readOnly: true }`.

## Backends

Rules talk to a `GraphBackend` with one method, `query(cypher, params)`. Three implementations exist:

| Backend | Used by |
|---|---|
| `@relate/relate` | CLI, guardrail, MCP server, tests |
| `@relate/relate-wasm` | Explorer worker |
| `neo4j-driver` | `aegis sync` writes; it does not run the rules itself |

A conformance test loads one snapshot into Node and into WASM and compares a Cypher result. See `tests/wasm.test.ts`.

## What Day 1 proved about Relate 1.5

These calls work in `@relate/relate` 1.5 on Windows x64:

- `Database.open("file.rl")` and, after that process exits, `Database.open("file.rl", { readOnly: true })`
- `CREATE CONSTRAINT ... IF NOT EXISTS`, `CREATE VECTOR INDEX`, `CREATE FULLTEXT INDEX`
- `vector.similarity.cosine` and `CALL db.index.vector.queryNodes`
- `CALL db.index.fulltext.queryNodes`
- Variable-length relationships such as `-[:CAN_ASSUME*0..3]->`
- `UNWIND $rows AS row MERGE ... SET n += row.props`
- Transactions via `begin`, `commit`, and `rollback`

A read-only open while the writer is still alive returns an internal error. That is expected. Do not treat it as a corrupt file.

## Embeddings

The default embedder is local and deterministic. It does not download a model. Policy text that says "allow all actions" or "AdministratorAccess" is placed near a shared basis so NHIM-003 has a stable cosine similarity above 0.82 and below 0.97 on the Acme policies.

`aegis scan --embedder hash` is a non-semantic hash, useful when you want determinism without the admin cluster. `--embedder minilm` loads `Xenova/all-MiniLM-L6-v2` through `@huggingface/transformers`. That package is optional and not installed by default. The first run downloads the model.

## Zero-upload boundary

Parsers, the Relate file, the guardrail, the MCP server, and the WASM explorer all run where the configs already are. The only network path in the product is `aegis sync`, and only when you pass a URI. The explorer's WASM module is loaded from the same origin as the page. Query execution does not call `fetch`.
