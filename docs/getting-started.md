# Getting started

## Install

Use Node.js 20 or newer. Enable pnpm if it is not on your PATH:

```sh
npm install -g pnpm
```

From a checkout of this repository:

```sh
pnpm install
pnpm demo
```

`pnpm demo` is the Acme Fintech walkthrough. To point the scanner at your own tree, use the CLI.

## Scan a repository

```sh
pnpm aegis scan ./path-to-your-repo --out ./aegisgraph.rl
pnpm aegis audit --db ./aegisgraph.rl
```

The scanner looks for:

| File | What it becomes |
|---|---|
| `*.tf` | IAM roles, policies, attachments, S3 buckets, RDS instances |
| Kubernetes YAML with a `kind` | Service accounts, roles, secrets, deployments |
| `.github/workflows/*.yml` | Workflow env secrets |
| `mcp.json` | MCP servers, tools, and credentials |
| `agents/registry.json` | AI agents and the MCP servers they use |
| `owners.csv` | Humans and the identities they own |

Files that do not match are skipped. A parse error is reported and does not abort the rest of the scan.

Supported Terraform is the subset the example uses: `resource` blocks, quoted strings, maps, and JSON policy documents stored as strings. It is not a general HCL interpreter. Keep policy JSON inside a quoted string, as `examples/acme-fintech/infra/iam.tf` does.

## Read the audit

Findings are sorted by severity. Each row has a rule id, a title, the chain of names, and the file that defined the credential or policy when that file is known.

```sh
pnpm aegis audit --db ./aegisgraph.rl --format markdown --output audit.md
pnpm aegis audit --db ./aegisgraph.rl --format sarif --output aegis.sarif --fail-on high
```

`--fail-on` defaults to the `failOn` value in `aegis.config.yaml`, or `none` when that file is absent. Exit code 1 means a finding reached the threshold. Exit code 2 means the command itself failed.

## Ask what a rotation breaks

```sh
pnpm aegis impact STRIPE_LIVE_KEY --db ./aegisgraph.rl
```

Pass a credential name, a node id such as `credential:STRIPE_LIVE_KEY`, or a SHA-256 fingerprint.

## Put a check in front of a tool

See [Guardrail](guardrail.md). The short version is: open the `.rl` file read-only in the agent process and wrap each AI SDK tool with `withAegisGuard`.

## Try it without installing the graph engine locally

You still need this repo to build the UI, but the running page does not open a server-side database:

```sh
pnpm explorer
```

Open `http://localhost:5173`. The Acme snapshot is already loaded.
