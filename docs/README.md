# AegisGraph documentation

Start with [Getting started](getting-started.md) if you want to scan a repository. Start with [the demo runbook](demo/demo-runbook.md) if you are recording or judging the Acme Fintech example.

| Guide | What it covers |
|---|---|
| [Getting started](getting-started.md) | Install, scan your own repo, read the first audit |
| [Architecture](architecture.md) | Packages, data flow, and the process boundary |
| [Ontology](ontology.md) | Node labels, relationships, and the Cypher schema |
| [Risk scoring](risk-scoring.md) | The blast-radius formula and a worked example |
| [Rules](rules/README.md) | NHIM-001 through NHIM-005, plus custom rules |
| [CLI reference](cli-reference.md) | Every command, flag, and exit code |
| [Configuration](configuration.md) | `aegis.config.yaml`, suppressions, custom rules |
| [Guardrail](guardrail.md) | `withAegisGuard`, fail-closed behavior, latency |
| [MCP server](mcp-server.md) | Tools an agent can call, Cursor and Claude config |
| [WASM explorer](wasm-explorer.md) | Browser UI, snapshots, OPFS, static hosting |
| [CI integration](ci-integration.md) | SARIF, `aegis diff`, the GitHub Action |
| [Neo4j sync](neo4j-sync.md) | Push a snapshot to AuraDB or any Neo4j server |
| [Security model](security-model.md) | What is stored, what is redacted, what is not a promise |
| [Troubleshooting](troubleshooting.md) | Locks, missing files, embedders |
| [Contributing](contributing.md) | Layout, tests, changesets |
| [Demo runbook](demo/demo-runbook.md) | Exact commands and the output to expect |
| [Video script](demo/video-script.md) | Three-minute recording script |
| [Judge quickstart](demo/judge-quickstart.md) | Shortest path to a working demo |
| [Devpost checklist](devpost-submission.md) | Submission fields for the Relate hackathon |
