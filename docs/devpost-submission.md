# Devpost submission

Hackathon: Relate by Neo4j, "Context, connected" (`relate.devpost.com`). Deadline on the PRD: 11 December 2026, 6:00 PM Pacific. Submit at least four hours earlier.

## Checklist

- [ ] Public GitHub repository.
- [ ] GitHub topics `relate` and `relate-neo4j-hackathon`.
- [ ] `examples/acme-fintech/aegisgraph.rl` is in the repository, not only generated on a laptop.
- [ ] README contains the headings `AegisGraph NHIM`, `Use case`, `How it uses Relate`, `Setup and run`, and `Where the data lives`. The root README already does.
- [ ] Live explorer URL at the top of the Devpost form and the README. This repo does not deploy itself. Deploy `apps/wasm-explorer` using [wasm-explorer.md](wasm-explorer.md) and paste the URL.
- [ ] Demo video under three minutes, public on YouTube or Vimeo, no login wall. Script: [video-script.md](demo/video-script.md).

## Suggested Devpost text

**Title:** AegisGraph NHIM

**Tagline:** An embedded blast-radius control plane for AI agents, in one Relate file.

**About:**

Most agent demos use a graph as chatbot memory. Non-human identity risk is a graph whether or not you store it as one: an agent, an MCP server, a hardcoded token, a role, the role that role can assume, and a production database. AegisGraph parses Terraform, Kubernetes, GitHub Actions, and MCP configs locally, redacts secrets, and writes a single `.rl` file. Cypher finds the multi-hop paths. The same file, opened read-only inside a Vercel AI SDK process, blocks the dangerous tool call before it runs. Judges can also load a snapshot in a WASM explorer and run Cypher in the browser.

**Built with:** Relate by Neo4j (`@relate/relate`, `@relate/relate-wasm`), TypeScript, the Vercel AI SDK, the Model Context Protocol SDK, React, Cytoscape.

## What is intentionally more than the hackathon cut line

The original sprint plan deferred SARIF, diff gating, a GitHub Action, an MCP server, custom rules, and AuraDB sync. Those are in this repository because the product was built past the demo. The demo path does not require them. Mention sync as an explicit opt-in, not as the way the scan works.
