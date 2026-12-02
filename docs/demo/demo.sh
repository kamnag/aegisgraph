#!/usr/bin/env bash
# Records the Acme Fintech walkthrough with a short pause between steps.
# Set AEGIS_DEMO_PAUSE=0 to skip the pauses.
set -euo pipefail
cd "$(dirname "$0")/../.."

step() {
  printf '\n== %s ==\n' "$1"
  if [[ "${AEGIS_DEMO_PAUSE:-1}" != "0" ]]; then
    sleep 2
  fi
}

step "Scan"
pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl

step "Audit"
pnpm aegis audit --db examples/acme-fintech/aegisgraph.rl

step "Rotation impact"
pnpm aegis impact STRIPE_LIVE_KEY --db examples/acme-fintech/aegisgraph.rl

step "Agent guardrail"
pnpm demo:agent

step "Done. Start the explorer with: pnpm explorer"
