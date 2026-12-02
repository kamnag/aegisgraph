# NHIM-002 — Offboarded owner of a stale hardcoded production key

**Severity:** critical

A human with `status: OFFBOARDED` owns an identity. A credential with `is_hardcoded = true` and `age_days >= 90` grants that identity. The identity is bound to a policy that permits `ADMIN` on a `PROD` resource.

In Acme Fintech:

```text
alex.intern@acme.io → svc-legacy-ci → LEGACY_API_KEY → legacy-prod-admin → rds:prod-legacy-warehouse
```

The key is a literal in `.github/workflows/deploy.yml`. The age comes from the sibling env var `LEGACY_API_KEY_AGE_DAYS`. YAML comments are discarded by a YAML parser, so age is an explicit `*_AGE_DAYS` variable or a Kubernetes annotation `aegisgraph.io/age-days`.

`sam.contractor@acme.io` is also offboarded and owns `role-sandbox-demo`. That role can only read a dev bucket, so NHIM-002 does not fire. The offboarded status alone is not the bug. The production admin grant is.

## Remediation

Revoke the key, replace the literal with a reference to a secret store, and remove the offboarded owner. `aegis impact LEGACY_API_KEY` lists the files that still contain it.

## False positives

An identity can have more than one owner. If any owner is offboarded, the rule fires. Transfer ownership in `owners.csv` before you suppress the finding.
