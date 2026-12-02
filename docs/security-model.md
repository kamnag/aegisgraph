# Security model

## What the scanner promises

- Secret literals that match the known shapes (cloud access keys, `sk_live_`, `ak_live_`, GitHub tokens, Slack tokens, JWTs, PEM private keys) are not written into the graph, the snapshot, or the logs. The credential node stores `sha256:` of the trimmed literal and `is_hardcoded: true`.
- Values that are only references are not hashed as if they were secrets. References look like `${NAME}` or `${{ secrets.NAME }}`. They become credentials with `is_hardcoded: false` and an empty fingerprint.
- The scanner does not rewrite your files. The plaintext stays where you left it. AegisGraph's job is to stop copying it into the graph.
- The default path does not open a network connection. MiniLM embeddings and `aegis sync` are the exceptions, and both require you to ask.

The Acme test serializes the snapshot and asserts that the example's raw key strings are absent.

## What it does not promise

- It does not find every secret. A custom encoding, a secret split across lines, or a value that does not match the patterns can be stored as an ordinary string if some other field captured it. Do not point the scanner at a dump of a password vault and assume the output is clean. Scan infrastructure and agent config.
- It does not prove an identity is safe because no rule fired. The five rules are specific stories. `aegis score` is a separate, broader view.
- `verified: true` on an MCP server is an annotation a human set. The tool trusts it for NHIM-005 only.
- Custom Cypher is executed as written. Do not accept rule files from people you would not accept a shell script from.
- The guardrail sees the graph you last scanned. A role attached in the cloud and not in the scanned files is invisible.
- Fail-open mode will allow a tool call when the database errors. The default is fail-closed.

## Threats the design is aimed at

- An agent tool call that looks narrow and is one assume-role hop away from production customer data.
- A key left in a workflow after the person who owned the identity is gone.
- A policy that is administrator-shaped and named as if it were read-only.
- A live key copied into several services, so a rotation has a blast radius nobody listed.
- An MCP server that was never reviewed and still has an admin tool plus a hardcoded token.

## Threats it is not aimed at

- A malicious parser input trying to escape the process. The HCL parser is a subset parser, not a sandbox. Scan repos you already trust enough to have on disk.
- Supply chain attacks on Node dependencies.
- A person who already has the `.rl` file and the Relate tools. The file is the security map. Protect it like a Terraform state that has been redacted, not like a public dashboard.
