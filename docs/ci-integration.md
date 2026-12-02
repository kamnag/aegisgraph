# CI integration

Two mechanisms exist. Use `aegis diff` when you have a baseline graph and you only want to fail on new findings. Use `aegis audit --fail-on` when any finding at that severity should fail the job.

## SARIF

```sh
pnpm aegis audit --db aegisgraph.rl --format sarif --output aegis.sarif --fail-on none
```

The document is SARIF 2.1.0. Each rule id used by a finding is declared on the tool driver. Critical and high results are SARIF `error`, medium is `warning`, low and info are `note`. The location is the file and line the parser recorded. The fingerprint is `fingerprints.aegisFingerprint`.

`--fail-on none` on this command means "write the file even if there are findings". A later step can still fail the job.

GitHub can show the file with the code scanning upload action:

```yaml
- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: aegis.sarif
```

## Diff gate

Build a graph on the base revision and on the head revision, then compare:

```sh
pnpm aegis diff base.rl head.rl --fail-on high
```

Exit 1 when a finding in the head was not in the base and its severity is high or critical. Fixed findings are printed and do not fail the job.

The two stores are different files, so one process can open both read-only.

## Composite action

`.github/actions/aegis-gate` is a composite action for this repository. It installs dependencies, scans, writes SARIF, and either audits at `--fail-on` or diffs against `base-db`.

```yaml
jobs:
  nhim:
    runs-on: ubuntu-latest
    permissions:
      security-events: write
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/aegis-gate
        with:
          path: .
          fail-on: high
```

Do not point this action at `examples/acme-fintech` with `fail-on: high`. That tree contains critical findings on purpose, and the job will fail. The repository's own CI workflow runs the test suite instead, which asserts those findings exist.

`base-db` is optional. When it is set, the action fails on new findings only.

The action assumes the workflow is running inside a checkout of AegisGraph, because it calls `pnpm aegis`. To gate a different repository, check this repo out beside it or publish the CLI and call that binary.
