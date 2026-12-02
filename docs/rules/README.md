# Detection rules

`aegis audit` runs the built-in rules and any custom rules in your config. A rule is a Cypher query that returns a fixed set of columns, plus an optional fallback query and a TypeScript post-process step. The runner deduplicates on a SHA-256 of the rule id, the subject id, and the chain.

Returned columns:

| Column | Required | Meaning |
|---|---|---|
| `subject_id` | yes | Node id the finding is about |
| `title` | yes | One line in the table |
| `message` | no | Longer explanation |
| `chain` | no | List of display names, in path order |
| `node_ids` | no | List of node ids, used by the explorer to highlight |
| `file_path`, `line_number` | no | Where to point a human or a SARIF result |

| Rule | Severity | Story |
|---|---|---|
| [NHIM-001](nhim-001.md) | critical | Agent reaches production PII or PCI |
| [NHIM-002](nhim-002.md) | critical | Offboarded owner, stale hardcoded production admin key |
| [NHIM-003](nhim-003.md) | high | Read-only name, administrator-shaped policy |
| [NHIM-004](nhim-004.md) | high | One credential, many consumers |
| [NHIM-005](nhim-005.md) | high | Unverified MCP admin tool with a hardcoded secret |

The Acme control case, `docs-helper` calling `search_kb`, is not a detection rule. It is the path that must stay clean. The explorer has a card for it, and the guardrail demo expects `ALLOW`.

To add your own query, see [Writing custom rules](writing-custom-rules.md).

The exact Cypher lives in `packages/rules/src/builtin.ts`. The pages here describe the pattern and the remediation so they stay readable when the query is edited.
