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
    foreach ($tool in 'node', 'npm', 'cargo') {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Missing required tool: $tool" }
    }
    if (-not $SkipInstall -and -not (Test-Path 'node_modules')) {
        Write-Host '==> npm ci'
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    }
    Write-Host '==> Bundling front end'
    node scripts/build-desktop.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Front-end build failed' }

    Write-Host "==> Compiling desktop app ($Mode)"
    $cargoArgs = @('build', '--locked', '--manifest-path', 'src-tauri/Cargo.toml')
    if ($Mode -eq 'release') { $cargoArgs += '--release' }
    cargo @cargoArgs
    if ($LASTEXITCODE -ne 0) { throw 'cargo build failed' }

    $exe = Get-ChildItem -LiteralPath "src-tauri/target/$Mode" -Filter '*.exe' -File |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $exe) { throw 'Build finished but no exe was found.' }
    New-Item -ItemType Directory -Force -Path 'dist' | Out-Null
    $out = Join-Path 'dist' 'TerryPet.exe'
    Copy-Item -LiteralPath $exe.FullName -Destination $out -Force
    Write-Host "==> Done: $(Resolve-Path $out)" -ForegroundColor Green
    if ($Run) { Start-Process -FilePath (Resolve-Path $out) }
} catch {
    Write-Host "Build failed: $_" -ForegroundColor Red
    exit 1
} finally {
    Pop-Location
}
