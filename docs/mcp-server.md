# MCP server

`aegis mcp` speaks MCP over stdio. The tools call the same local store as the CLI. They do not upload the graph.

```sh
pnpm aegis mcp --db examples/acme-fintech/aegisgraph.rl
```

`--db` is the default path. Each tool also accepts a `db` argument.

## Tools

| Tool | Purpose |
|---|---|
| `aegis_audit` | Run the configured rules. Optional `failOn`. |
| `aegis_impact` | Rotation report for a credential `name`. |
| `aegis_check_tool_call` | `ALLOW` or `DENY` for `agentId` and `toolName`. |
| `aegis_query` | Read-only Cypher. Statements that contain `CREATE`, `MERGE`, `DELETE`, `SET`, `REMOVE`, `DROP`, or `LOAD` are rejected. |
| `aegis_score` | Blast-radius scores. Opens the store for write so it can persist `risk_score`. |

`aegis_score` is the one tool that writes. Do not point it at a store another process has open.

## Cursor

Add a server to `.cursor/mcp.json` in the project you are inspecting. The args must point at this repo's CLI until the package is published.

```json
{
  "mcpServers": {
    "aegisgraph": {
      "command": "pnpm",
      "args": ["--dir", "/absolute/path/to/aegisgraph", "aegis", "mcp", "--db", "/absolute/path/to/aegisgraph/examples/acme-fintech/aegisgraph.rl"]
    }
  }
}
```

Use your real paths. On macOS or Linux, `pnpm --dir` works the same way.

## Claude Desktop

```json
{
  "mcpServers": {
    "aegisgraph": {
      "command": "pnpm",
      "args": ["--dir", "/absolute/path/to/aegisgraph", "aegis", "mcp", "--db", "/absolute/path/to/aegisgraph.rl"]
    }
  }
}
```

Restart the desktop app after editing the config. The first call is slower because pnpm and tsx start. Later calls reuse the process.

## What an agent should do with a denial

`aegis_check_tool_call` returns JSON. If `effect` is `DENY`, do not call the underlying tool. Show `attackChain` to the user. The MCP server cannot see tools it does not wrap; the check is only as strong as the agent that consults it. For a hard guarantee, use `withAegisGuard` inside the process that actually executes the tool. See [Guardrail](guardrail.md).
