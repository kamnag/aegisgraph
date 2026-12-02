# NHIM-004 — Credential reused across trust boundaries

**Severity:** high

A credential has four or more incoming `AUTHENTICATES_WITH` edges. Rotating it blindly breaks every consumer.

In Acme Fintech, `STRIPE_LIVE_KEY` is shared by:

- Deployments `payments`, `billing-api`, and `refunds`
- The GitHub Actions workflow `billing-export`
- MCP servers `stripe-mcp` and `payments-mcp`

The secret object and the workflow file are additional anchors, so the fan-out number is higher than six. `aegis impact STRIPE_LIVE_KEY` is the rotation view: file, line, and consumer. The audit row is the detection. The chain is sorted so the fingerprint does not change when the database returns consumers in a different order.

## Remediation

Issue one credential per consumer, then rotate. The impact report is the checklist.

## False positives

A platform secret that is deliberately shared by a small fleet will fire once it hits four consumers. That may be accepted debt. Suppress the fingerprint with an expiry and a justification, and keep the impact report next to the rotation plan.
