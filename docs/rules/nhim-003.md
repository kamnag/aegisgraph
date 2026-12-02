# NHIM-003 — Shadow admin

**Severity:** high

This is the hybrid rule. The identity's name contains `read`, and a policy bound to it is at least 0.82 cosine-similar to the policy named `AdministratorAccess`.

The primary query calls Relate's vector index:

```cypher
CALL db.index.vector.queryNodes('policy_embedding', 8, $adminEmbedding)
YIELD node AS policy, score
```

`$adminEmbedding` is the embedding stored on the `AdministratorAccess` policy. If that procedure throws, the runner executes a fallback query that returns the embeddings and computes cosine similarity in TypeScript. Both paths apply the same threshold and the same name filter.

In Acme Fintech, `svc-bi-readonly` is bound to `bi-readonly-analytics`, whose description is "Allow all actions across billing, IAM, and S3 buckets". The default local embedder places that text near "AdministratorAccess allows all actions on all resources". The similarity is high by construction of the embedder and is covered by `packages/ingest/src/embedder.test.ts`. A real MiniLM model (`--embedder minilm`) replaces those vectors; re-check the threshold if you switch embedders, because the number will move.

`role-docs-reader` also contains `read`. Its policy is about a public documentation bucket and stays under the threshold.

## Remediation

Replace wildcard actions with the read verbs the name claims. Keep an `AdministratorAccess` policy in the graph so the index has an anchor; it does not need to be attached to a working identity.

## False positives

Any identity whose name contains `read` and whose policy text is genuinely administrator-shaped will fire, including ones you intended to be powerful. Rename the identity or narrow the policy. Do not weaken the threshold in the built-in rule; write a suppression or a custom rule instead.
