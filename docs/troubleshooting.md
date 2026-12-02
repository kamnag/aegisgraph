# Troubleshooting

## `internal error` when opening a `.rl` file

A writer is still running, or this process already opened the file for write. Relate keeps the lock until the process exits, and the Node client does not expose a close method.

- Run `scan` in one command and `audit` in the next.
- Do not open the same path twice in one script unless you reuse the first connection.
- `pnpm demo` is the supported way to do scan, audit, impact, and the guardrail in one process.

If no AegisGraph process is running and the error remains, the previous process crashed and the operating system should have released the lock. Start a new terminal and try again. Deleting the file and scanning again is safe. The source configs are the input.

## `No credential matching ...`

The name is case-sensitive and must match the env var, secret key, or Terraform tag. `aegis audit --format json` lists credential names inside findings. You can also pass `credential:NAME` or the hex fingerprint without the `sha256:` prefix.

## The audit is empty

- The store path is wrong. The default is `./aegisgraph.rl` in the current directory, not "the file I just wrote" unless that is where you are.
- Rules are disabled in `aegis.config.yaml`.
- The configs are outside the supported subset. `aegis scan` prints a count of files. Zero files means nothing matched.
- Findings were suppressed. JSON output includes a `suppressed` array.

## Vector index or shadow-admin rule errors

NHIM-003 falls back to an in-process cosine calculation when `db.index.vector.queryNodes` throws. If both the index query and the fallback throw, the audit still finishes and the error is listed as a rule error with exit code 2. The usual cause is a store that was written with embeddings of a different length than 384. Rescan with the default embedder.

## `minilm` fails immediately

`@huggingface/transformers` is not installed. Either install it or use `--embedder local`. The first MiniLM run also needs network access to download `Xenova/all-MiniLM-L6-v2`.

## Explorer says to run `pnpm build:example`

`apps/wasm-explorer/public/aegisgraph.snapshot.json` is missing. `pnpm build:example` or `pnpm demo` writes it. Rebuild the site after that if you are serving `dist/`.

## Explorer save-to-browser fails

OPFS needs a dedicated worker and a browser that implements the origin private file system. The database already runs in a worker. A page opened from `file://` will not have OPFS. Use the Vite server or a static host.

## `pnpm aegis` cannot find tsx

Install at the repo root with `pnpm install`. The CLI bin resolves `tsx` from the CLI package. Running the bin from a copy of the repo that never installed dependencies will fail.

## Tests fail on latency

The guardrail test expects p95 under 30 ms, not under 2 ms. Two milliseconds is the demo target on a quiet laptop and is what `pnpm bench` reports there. A loaded CI runner can be slower without meaning the query is wrong. If the test fails, look at the samples before changing the query.

## Windows script policy

`docs/demo/demo.ps1` is a normal script. If PowerShell refuses to run it, launch it with `powershell -ExecutionPolicy Bypass -File docs/demo/demo.ps1` from the repo root, or run the commands in the runbook yourself.
