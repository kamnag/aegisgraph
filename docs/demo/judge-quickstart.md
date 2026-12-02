# Judge quickstart

You need Node.js 20 or newer and pnpm.

```sh
pnpm install
pnpm demo
```

That scans the synthetic company, prints five findings, shows what breaks if the shared key is rotated, and blocks one agent tool call while allowing another. No API key. No database server.

Then, if you want the picture:

```sh
pnpm explorer
```

Open `http://localhost:5173`. Click a scenario on the left. The query runs in the browser.

The graph file is already in the repo at `examples/acme-fintech/aegisgraph.rl`. You can audit it without rescanning:

```sh
pnpm aegis audit --db examples/acme-fintech/aegisgraph.rl
```

What "good" looks like:

- NHIM-001 names `support-copilot` and `rds:prod-customer-pii`.
- NHIM-002 names `alex.intern@acme.io`.
- The guardrail prints `ALLOW` for `docs-helper` and `DENY` for `support-copilot`.
- The denial chain has six names and ends at the customer database.

More context is in the [runbook](demo-runbook.md). The product docs start at [the documentation index](../README.md).
