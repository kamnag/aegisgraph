# Configuration

`aegis audit`, `aegis diff`, and `aegis demo` look for `aegis.config.yaml`, `aegis.config.yml`, or `aegis.config.json` in the working directory and up to eight parents. `aegis init` writes the YAML form.

```yaml
version: 1
failOn: high
rules:
  NHIM-001:
    enabled: true
    severity: critical
  NHIM-004:
    enabled: false
suppressions:
  - fingerprint: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
    until: 2026-12-31
    justification: Shared billing key, rotation scheduled
customRulesDir: ./aegis-rules
```

## failOn

`critical`, `high`, `medium`, `low`, `info`, or `none`. A finding fails the command when its severity is at least this level. `none` never fails. The CLI flag `--fail-on` overrides the file for that invocation. `aegis check` ignores this field and exits 1 on every denial.

## rules

Keys are rule ids. `enabled: false` skips the rule. `severity` replaces the built-in severity for display, SARIF level, and the gate. Unknown ids are kept and apply if a custom rule uses that id.

## suppressions

A suppression hides one finding. The fingerprint is the `fingerprint` field in JSON or Markdown output, 64 hex characters. It is a hash of the rule id, the subject id, and the chain, so an edit to the path produces a new fingerprint and the suppression stops matching.

`until` is an `YYYY-MM-DD` date. On that date and after, the finding is visible again. Omit `until` to suppress until someone deletes the entry. `justification` is required in spirit; a missing value is stored as `unspecified`.

Suppressed findings are omitted from the table and from SARIF. JSON output lists them under `suppressed`. The terminal table prints a count.

## customRulesDir

See [Writing custom rules](rules/writing-custom-rules.md). The path is relative to the config file, not the shell's current directory.

## What the file does not do

It does not choose the embedder or the database path. Those are CLI flags. It does not disable redaction. Redaction is not configurable.
