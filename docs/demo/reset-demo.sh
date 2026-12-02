#!/usr/bin/env bash
# Deletes generated graph files so the next scan shows them being created.
set -euo pipefail
cd "$(dirname "$0")/../.."

paths=(
  examples/acme-fintech/aegisgraph.rl
  examples/acme-fintech/aegisgraph.snapshot.json
  apps/wasm-explorer/public/aegisgraph.snapshot.json
)

for path in "${paths[@]}"; do
  if [[ -f "$path" ]]; then
    rm -f "$path"
    printf 'removed %s\n' "$path"
  fi
done

printf 'Next: pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl\n'
printf 'Restore checked-in files with: git checkout -- %s\n' "${paths[*]}"
