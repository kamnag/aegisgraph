# NHIM-005 — Unverified MCP admin tool with a hardcoded credential

**Severity:** high

An MCP server with `verified: false` exposes a tool whose `action_type` is `ADMIN`, and it authenticates with a credential that was a literal in source.

In Acme Fintech, `billing-mcp` is unverified, exposes `export_billing_records`, and holds `OAUTH_BILLING_BOT` as a literal JWT in `agents/mcp.json`. `kb-mcp` is verified and its tool is `READ`. The Stripe MCP servers are verified and their tools are `WRITE`, so they do not match this rule. They still match NHIM-004 because the key is shared.

Verification is an annotation, not a proof. Set `aegis.verified` to true in `mcp.json` only after a person has reviewed the server. The parser defaults to false when the annotation is missing.

## Remediation

Move the secret to a `${NAME}` or `${{ secrets.NAME }}` reference, downgrade the tool if it does not need admin, and set `verified: true` only after review.

## False positives

A server you trust but forgot to mark verified will fire if it has an admin tool and a hardcoded secret. Mark it verified or remove the literal. Both are real changes, so the finding is still useful.
