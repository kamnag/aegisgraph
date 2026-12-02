# NHIM-001 — Runaway agent reaches production sensitive data

**Severity:** critical

An AI agent uses an MCP server. That server authenticates with a credential. The credential grants an identity. That identity can assume zero or more further identities, up to three hops. Some identity on that chain is bound to a policy that permits `WRITE` or `ADMIN` on a `PROD` resource classified `PII` or `PCI`.

In Acme Fintech the chain is:

```text
support-copilot → billing-mcp → OAUTH_BILLING_BOT → role-support-ops → role-prod-billing-admin → rds:prod-customer-pii
```

`docs-helper` is on a different server and only reaches `s3:public-docs` in `DEV` with `READ`. It must not appear in this rule.

## Why it is a graph problem

The agent is not a member of `role-prod-billing-admin`. The production grant is on the role that `role-support-ops` is allowed to assume, via the trust policy on the admin role. A scanner that stops at the credential's direct role reports a support role and misses the database.

## Remediation

- Split the MCP credential so the agent identity cannot assume the production role.
- Remove `sts:AssumeRole` from the support role, or tighten the trust policy on the admin role.
- If the tool must exist, put it on a different server that does not share this credential. The guardrail denies every tool on a server that has this path, including read tools, because the server's credential can still reach the data.

## False positives

A break-glass role that an agent can assume onto a production PII database will fire. That is intentional. Suppress it with a fingerprint and an expiry if the path is accepted. See [Configuration](../configuration.md).
