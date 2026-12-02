# Ontology

The graph is a property graph. Node ids are stable strings such as `agent:support-copilot` and `credential:STRIPE_LIVE_KEY`, derived from the source name. Re-scanning the same files produces the same ids, which is what makes `aegis diff` and checked-in snapshots quiet.

## Nodes

| Label | Identity | Properties |
|---|---|---|
| `HumanOwner` | email | `email`, `team`, `status` (`ACTIVE` or `OFFBOARDED`) |
| `AIAgent` | name | `framework`, `autonomy_level` (`READ_ONLY` or `AUTONOMOUS`) |
| `MCPServer` | name | `transport`, `verified` |
| `Tool` | server + name | `action_type` (`READ`, `WRITE`, `ADMIN`), `description`, `embedding` |
| `Credential` | name | `fingerprint_sha256`, `cred_type`, `is_hardcoded`, `age_days` |
| `NHIdentity` | name | `nhi_type`, `provider`, `risk_score` |
| `Policy` | name | `actions`, `wildcard_score`, `raw_summary`, `embedding` |
| `Resource` | display name | `arn_or_uri`, `resource_type`, `environment` (`PROD`, `STAGING`, `DEV`), `data_classification` (`PII`, `PCI`, `PUBLIC`), `criticality` |
| `CodeArtifact` | file + line | `file_path`, `line_number`, `artifact_type` |

`risk_score` is 0 until you run `aegis score`, which writes it back.

## Relationships

| Type | From | To | Properties |
|---|---|---|---|
| `OWNS` | HumanOwner | NHIdentity or AIAgent | |
| `USES_MCP` | AIAgent | MCPServer | |
| `EXPOSES` | MCPServer | Tool | |
| `AUTHENTICATES_WITH` | MCPServer, CodeArtifact, or NHIdentity | Credential | `injection_method` |
| `GRANTS_IDENTITY` | Credential | NHIdentity | |
| `CAN_ASSUME` | NHIdentity | NHIdentity | `cross_account` |
| `BOUND_TO` | NHIdentity | Policy | |
| `PERMITS` | Policy | Resource | `privilege_level` (`READ`, `WRITE`, `ADMIN`) |
| `DEFINED_IN` | almost anything | CodeArtifact | |

`CAN_ASSUME` from a trust policy points from the principal to the role that trusts it. A workload that sets `serviceAccountName` also gets a `CAN_ASSUME` edge to that service account. That is a modeling choice: the pod can act as the account. It is documented so score explanations stay readable.

## Schema statements

`packages/core/src/schema.ts` emits:

- A uniqueness constraint on `id` for every label
- `CREATE VECTOR INDEX policy_embedding` on `Policy.embedding`, 384 dimensions, cosine
- `CREATE FULLTEXT INDEX identifier_ft` on `name`, `id`, and `email`

The loader runs those statements, then `UNWIND` batches of `MERGE` for nodes and relationships, inside one transaction, then checkpoints. The browser loader runs the same statement list without a multi-statement transaction, because the WASM API executes one statement at a time.

## Ids

```text
human:<email>
agent:<name>
mcp:<name>
tool:<server>:<tool>
credential:<name>
identity:<name>
policy:<name>
resource:<display name>
code:<file>:<line>
```

Edge ids are `<TYPE>:<fromId>-><toId>`.

## Classification heuristics

Environment is `PROD` when the name or an explicit tag contains `prod`, `STAGING` when it contains `stag`, otherwise `DEV`. Classification is `PCI` for card or payment names, `PII` for customer or pii names, otherwise `PUBLIC`. A `tags.data` value overrides the name. Criticality is 10 for production PII or PCI, 6 for non-production PII or PCI, 4 for other production resources, and 1 otherwise.

Privilege is `ADMIN` for `*` or an action ending in `:*`, `WRITE` for put/delete/create/update style actions, and `READ` otherwise.
