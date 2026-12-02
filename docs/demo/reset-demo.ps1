# Deletes generated graph files so the next scan shows them being created.
# Restore the checked-in copies with git checkout if you need them before scanning.

$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot "..\.."))

$paths = @(
  "examples/acme-fintech/aegisgraph.rl",
  "examples/acme-fintech/aegisgraph.snapshot.json",
  "apps/wasm-explorer/public/aegisgraph.snapshot.json"
)

foreach ($path in $paths) {
  if (Test-Path $path) {
    Remove-Item $path -Force
    Write-Host "removed $path"
  }
}

Write-Host "Next: pnpm aegis scan examples/acme-fintech --out examples/acme-fintech/aegisgraph.rl"
Write-Host "Restore checked-in files with: git checkout -- $($paths -join ' ')"
