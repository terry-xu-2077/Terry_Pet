$ErrorActionPreference = 'Stop'
$node = Get-Command node -CommandType Application -TotalCount 1

Push-Location -LiteralPath $PSScriptRoot
try {
    & $node.Source scripts/build.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $node.Source scripts/debug-server.mjs
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
