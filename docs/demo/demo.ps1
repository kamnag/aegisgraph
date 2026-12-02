# Records the Acme Fintech walkthrough with a short pause between steps.
# Set AEGIS_DEMO_PAUSE=0 to skip the pauses.

$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot "..\.."))

function Show-Step([string]$Title) {
  Write-Host ""
  Write-Host "== $Title ==" -ForegroundColor Cyan
  if ($env:AEGIS_DEMO_PAUSE -ne "0") { Start-Sleep -Seconds 2 }
}

Show-Step "Scan"
pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Show-Step "Audit"
pnpm aegis audit --db examples/acme-fintech/aegisgraph.rl
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Show-Step "Rotation impact"
pnpm aegis impact STRIPE_LIVE_KEY --db examples/acme-fintech/aegisgraph.rl
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Show-Step "Agent guardrail"
pnpm demo:agent
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Show-Step "Done. Start the explorer with: pnpm explorer"
