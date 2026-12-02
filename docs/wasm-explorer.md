# WASM explorer

The explorer is `apps/wasm-explorer`. It is a static site. Relate runs in a dedicated web worker as WebAssembly. The page does not send Cypher anywhere.

```sh
pnpm explorer
```

Open `http://localhost:5173`. The production build is:

```sh
pnpm --filter @aegisgraph/wasm-explorer build
```

Output is `apps/wasm-explorer/dist`. Any static host can serve it. `vite preview` serves that directory locally.

## What loads on open

`public/aegisgraph.snapshot.json` is fetched from the same origin and inserted into an in-memory WASM database. `pnpm build:example` and `pnpm demo` refresh that file from the Acme corpus. The `.rl` file itself is not opened in the browser. The WASM build of Relate 1.5 has no API for `.rl` files. It has an in-memory database and an OPFS database.

## Using the page

- The left column lists NHIM-001 through NHIM-005 and the clean-agent card. A click runs the rule in WASM and colors the path. Attack paths are red. The clean path is green.
- The canvas is Cytoscape. Agents are purple, credentials are orange, production PII or PCI resources are red, other resources are green.
- The bottom drawer is a Cypher console. The badge reports the time spent in the worker and states that the query made 0 network requests. The WASM binary is loaded once from the same origin when the worker starts. That load is not counted as a query.
- Drop a `.json` snapshot, a `.zip` of a repo, or a folder of configs. Snapshots load directly. Anything else is parsed in the browser with the same ingest package the CLI uses, including the local embedder, and then loaded.
- "Save into browser storage" copies the current graph into OPFS under `opfs://aegisgraph`. That call only works in the worker, which is where the database already runs. The data stays in the browser profile.

## Snapshot shape

```json
{
  "version": "1.0.0",
  "embedder": "local",
  "nodes": [{ "id": "agent:docs-helper", "labels": ["AIAgent"], "properties": {} }],
  "relationships": [{ "id": "...", "type": "USES_MCP", "from": "...", "to": "...", "properties": {} }]
}
```

`aegis export` writes this file from a `.rl` store. `aegis import` loads it back.

## Deploy

The build is static. For Vercel or Cloudflare Pages, set the project root to `apps/wasm-explorer`, the install command to `pnpm install` from the repo root (this is a workspace), and the output directory to `apps/wasm-explorer/dist`.

A typical Vercel setting when the repository root is the monorepo:

- Install: `pnpm install`
- Build: `pnpm --filter @aegisgraph/wasm-explorer build`
- Output: `apps/wasm-explorer/dist`

Ship the snapshot in `public/` or the page opens with an error asking you to run `pnpm build:example`. There is no hosted URL in this repository until you deploy it. Put that URL at the top of the README when you have one.

The WASM file is about 7 MB uncompressed. The first page load downloads it from your host. Queries after that stay on the machine.
