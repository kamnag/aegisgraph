# Three-minute video script

Target length 2:45 to 3:00. Record the terminal and the browser at 1080p, zoomed so the chain fits. Speak the lines below. The timings are the ones to hit, not a claim that every machine prints 1.4 ms. If the live number is lower, say the number on screen. The sentence that matters is that the check finished in the agent process, before the tool ran, in well under 2 ms.

## 0:00 – 0:25 The hook

Show a support agent calling an MCP tool, then the graph.

> Non-human identities now outnumber humans 50 to 1, and AI agents with MCP tools make that worse. Traditional scanners find where a key lives. They do not know what an agent can reach through other roles. Enterprises also will not upload IAM configs to a SaaS scanner.

## 0:25 – 0:55 Scan and audit

Run `pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl`, then `pnpm aegis audit --db examples/acme-fintech/aegisgraph.rl`.

> This is AegisGraph, on Relate by Neo4j. In about two seconds it parses Terraform, Kubernetes, GitHub Actions, and MCP configs locally, redacts raw secrets, and writes one `.rl` file. Nothing is uploaded. Cypher then shows a path from the support agent to production PII, an offboarded intern's hardcoded key, and, using Relate's vector index, a shadow admin that is named like a read-only account.

## 0:55 – 1:45 The guardrail

Run `pnpm demo:agent`.

> Relate runs inside the Node process. We open that same file read-only and wrap the Vercel AI SDK tools. The docs agent is allowed. When the support agent calls the billing export, Relate walks the assume-role path and blocks the call before `execute` runs. The chain on screen is the path it refused.

Read the chain if it fits: support-copilot, billing-mcp, the billing credential, role-support-ops, role-prod-billing-admin, rds:prod-customer-pii.

## 1:45 – 2:30 The browser

Switch to the explorer. Click the runaway-agent card. Run a query in the console. Show the badge.

> The whole posture is one file, so an incident responder can open a snapshot in the browser. Relate's WASM build runs the same Cypher on the machine. Click a finding to light up the path, or type a query. The badge is the point: the query did not leave the browser.

## 2:30 – 2:55 Close

Show the repo, including `examples/acme-fintech/aegisgraph.rl`, and the `pnpm demo` command.

> AegisGraph turns Relate into an embedded security brain for agents. Clone the repo and run `pnpm demo`, or open the explorer. The graph file in the example is the one you just watched.

## Shot list

- Terminal, dark background, font large enough that `rds:prod-customer-pii` is readable.
- Do not scroll past the five findings. They are the whole audit.
- Browser: click one red scenario and one green scenario. Do not tour the legend.
- End on the command, not on a slide.
