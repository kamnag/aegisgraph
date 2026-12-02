# Neo4j sync

`aegis sync` reads a local `.rl` file and writes it to a Neo4j server, including AuraDB. The scan does not do this. You opt in with a URI and a password.

```sh
pnpm aegis sync --db examples/acme-fintech/aegisgraph.rl ^
  --uri neo4j+s://xxxx.databases.neo4j.io ^
  --username neo4j ^
  --password "$NEO4J_PASSWORD"
```

On a shell that is not `cmd`, use `\` for line continuation. Environment variables `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, and `NEO4J_DATABASE` fill the same flags when you omit them. The password is not printed.

## What gets written

The same statement list the loader uses:

1. Uniqueness constraints, the policy vector index, and the full-text index.
2. `MERGE` on node `id`, then `SET n += props`, in batches.
3. `MERGE` on relationship `id`, then set properties.

Running sync twice updates properties in place. It does not delete nodes that disappeared from the snapshot. If you need a mirror, empty the database or use a fresh Aura instance before the first sync. A later sync will not remove orphans.

Schema statements that the server rejects are skipped and printed. Data statements that fail abort the command. Aura's Cypher is close to Relate's for `MERGE` and constraints. Vector index syntax can differ by server version; a skipped vector index does not skip the nodes, and the embeddings are still stored as lists.

## When to use it

Use the local file for scans, CI, and the guardrail. Use Aura when an analyst wants Browser, Bloom, or a shared read-only Bolt endpoint, and when the organization has agreed to put this graph on that server. The graph contains fingerprints and structure, not secret values, but it is still a map of production access. Treat the Aura database as sensitive.

## Tests

`packages/sync/src/sync.test.ts` drives the statement planner with a fake runner. It does not need a live server. An integration test against Aura is intentionally not part of `pnpm test`.
