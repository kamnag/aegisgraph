# Guardrail

`AegisRuntimeGuardrail` opens `aegisgraph.rl` read-only and answers a yes or no before a tool's `execute` function runs. The decision includes the Relate engine time in `latencyMs` and, on denial, the chain of names.

The check matches the NHIM-001 pattern, scoped to one agent and one tool. If the MCP server that exposes that tool has a transitive `WRITE` or `ADMIN` path to production PII or PCI, the call is denied. The tool's own `action_type` does not soften the decision. A read tool on a tainted server is still denied, because the server's credential can reach the data. `docs-helper` is allowed because its server cannot.

On a warm store the engine time is typically well under 2 ms. `pnpm bench` prints p50 and p95. The demo warms the query once and prints the next measurement.

## Wrap a tool

```ts
import { tool } from "ai";
import { z } from "zod";
import { AegisDeniedError, AegisRuntimeGuardrail, withAegisGuard } from "@aegisgraph/guardrail";

const guard = AegisRuntimeGuardrail.open("./aegisgraph.rl");

const search = withAegisGuard(
  guard,
  "docs-helper",
  "search_kb",
  tool({
    description: "Search public docs",
    inputSchema: z.object({ query: z.string() }),
    execute: async ({ query }) => ({ hits: [query] }),
  }),
);
```

`withAegisGuard` returns the same tool with `execute` replaced. On `DENY` it throws `AegisDeniedError`. The `decision` property has `effect`, `latencyMs`, `attackChain`, and `reason`. Catch that error in the agent loop and show it to the operator. Do not catch it and continue into the underlying API.

The wrapper is structural. It does not depend on a particular AI SDK version beyond the tool having an `execute` function. The demo also calls `generateText` when you opt in.

## Fail closed

The default is fail closed. If the Cypher query throws, the decision is `DENY` and the reason contains the error. Pass `{ failClosed: false }` to `open` or `fromBackend` to allow the call and report the error in `reason`. Use fail-open only when you have another control in front of the tool and you would rather have an outage in the graph than an outage in the agent.

## Cache

Decisions are cached for the process, keyed by agent and tool. The cache drops when the `.rl` file's modified time changes. `check(agent, tool, { useCache: false })` always hits the database. The demo does that so the printed number is an engine time, not a map lookup.

## Scripted demo and a real model

`pnpm demo:agent` uses no API key. It invokes the wrapped tools directly: `search_kb` for `docs-helper`, then `export_billing_records` for `support-copilot`.

To also send a prompt through a provider:

```sh
pnpm add @ai-sdk/openai
# or @ai-sdk/anthropic, which is not a default dependency
```

```sh
set AEGIS_LLM_PROVIDER=openai
set AEGIS_LLM_MODEL=gpt-4o-mini
set OPENAI_API_KEY=...
pnpm demo:agent
```

`AEGIS_LLM_PROVIDER=anthropic` loads `@ai-sdk/anthropic`. If the package is missing, the script prints an install hint and still exits based on the scripted decisions.

## In-process versus a new process

`AegisRuntimeGuardrail.open(path)` needs the writer to have exited. Inside `pnpm demo`, the guardrail is constructed with `fromBackend` on the connection the scan already holds. Use `fromBackend` when your process built the graph and cannot reopen the file.
