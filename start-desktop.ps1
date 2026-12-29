if ($PSVersionTable.PSEdition -ne 'Core' -or $PSVersionTable.PSVersion.Major -ne 7) {
    throw 'Start TerryPet from PowerShell 7.'
}

$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = $Utf8NoBom
[Console]::OutputEncoding = $Utf8NoBom
$global:OutputEncoding = $Utf8NoBom
chcp.com 65001 > $null

Push-Location -LiteralPath $PSScriptRoot
try {
    . (Join-Path $PSScriptRoot 'scripts/build-environment.ps1')
    Initialize-BuildEnvironment
    if (-not (Test-Path 'node_modules/esbuild/package.json')) {
        npm.cmd ci
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    node scripts/build-desktop.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Stop-TerryPetExecutable (Join-Path $PSScriptRoot 'src-tauri/target/debug/terrypet-desktop.exe')
    cargo run --locked --manifest-path src-tauri/Cargo.toml
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
