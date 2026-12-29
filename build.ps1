param(
    [ValidateSet('release', 'debug')][string]$Mode = 'release',
    [switch]$Run,
    [switch]$SkipInstall
)
$ErrorActionPreference = 'Stop'
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $Utf8NoBom
$global:OutputEncoding = $Utf8NoBom

Push-Location -LiteralPath $PSScriptRoot
try {
    . (Join-Path $PSScriptRoot 'scripts/build-environment.ps1')
    Initialize-BuildEnvironment
    if (-not $SkipInstall -and -not (Test-Path 'node_modules/esbuild/package.json')) {
        Write-Host '==> npm ci'
        npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    }
    Write-Host '==> Bundling front end'
    node scripts/build-desktop.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Front-end build failed' }

    Write-Host "==> Compiling desktop app ($Mode)"
    $cargoArgs = @('build', '--locked', '--manifest-path', 'src-tauri/Cargo.toml')
    if ($Mode -eq 'release') { $cargoArgs += '--release' }
    $exe = Join-Path $PSScriptRoot "src-tauri/target/$Mode/terrypet-desktop.exe"
    Stop-TerryPetExecutable $exe
    cargo.exe @cargoArgs
    if ($LASTEXITCODE -ne 0) { throw 'cargo build failed' }

    $dist = New-Item -ItemType Directory -Force -Path 'dist'
    $out = Join-Path $dist.FullName 'TerryPet.exe'
    $staged = Join-Path $dist.FullName ([System.IO.Path]::GetRandomFileName())
    try {
        Copy-Item -LiteralPath $exe -Destination $staged
        Stop-TerryPetExecutable $out
        if (Test-Path -LiteralPath $out -PathType Leaf) {
            [System.IO.File]::Replace($staged, $out, [System.Management.Automation.Language.NullString]::Value)
        } else {
            [System.IO.File]::Move($staged, $out)
        }
    } finally {
        if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Force }
    }
    Write-Host "==> Done: $out" -ForegroundColor Green
    if ($Run) { Start-Process -FilePath $out }
} catch {
    Write-Host "Build failed: $_" -ForegroundColor Red
    exit 1
} finally {
    Pop-Location
}
