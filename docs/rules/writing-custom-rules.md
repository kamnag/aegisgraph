# Writing custom rules

Custom rules are local files. The audit does not fetch them. Treat the Cypher as code you trust, the same way you trust a policy repository.

## Config

```yaml
# aegis.config.yaml
version: 1
failOn: high
customRulesDir: ./aegis-rules
```

The directory is resolved relative to the config file.

## Rule file

`aegis-rules/orphan-prod.yaml`:

```yaml
id: CUSTOM-ORPHAN-PROD
name: Production identity with no owner
severity: medium
summary: An identity that can touch production has no human owner.
remediation: Add the owner to owners.csv.
cypher: |
  MATCH (n:NHIdentity)-[:BOUND_TO]->(:Policy)-[perm:PERMITS]->(res:Resource)
  WHERE res.environment = 'PROD' AND NOT EXISTS { MATCH (:HumanOwner)-[:OWNS]->(n) }
  RETURN n.id AS subject_id,
         n.name + ' has no owner' AS title,
         'Production privilege ' + perm.privilege_level AS message,
         [n.name, coalesce(res.name, res.arn_or_uri)] AS chain,
         [n.id, res.id] AS node_ids,
         null AS file_path,
         null AS line_number
```

Ids must match `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`. Severity is `critical`, `high`, `medium`, `low`, or `info`. JSON files work too.

You can disable a built-in rule without deleting it:

```yaml
rules:
  NHIM-004:
    enabled: false
  NHIM-005:
    severity: critical
```

## Fallback and post-process

Those hooks exist on the `Rule` type in `@aegisgraph/core` for rules written in TypeScript. YAML rules are Cypher only. If you need a hybrid rule, add it beside `builtinRules` in a local fork or import the runner from `@aegisgraph/core` and pass your own rule list. The built-in shadow-admin rule is the pattern: try an index query, catch the error, run `fallbackCypher`, then `postProcess`.

## Suppressions

Suppressions are for accepted findings, not for broken queries. See [Configuration](../configuration.md).
