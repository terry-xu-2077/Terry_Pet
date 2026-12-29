# Project-local build toolchain. Dot-source this file before running Node or Cargo.
$ErrorActionPreference = 'Stop'
$ToolchainRoot = Join-Path (Split-Path -Parent $PSScriptRoot) 'work/toolchain'
$NodeVersion = '22.22.2'
$NodeName = "node-v$NodeVersion-win-x64"
$NodeRoot = Join-Path $ToolchainRoot $NodeName
$LocalCargo = Join-Path $ToolchainRoot 'cargo'
$LocalRustup = Join-Path $ToolchainRoot 'rustup'

# Stop only the copy that Windows would lock during this build or replacement.
function Stop-TerryPetExecutable([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return }
    $target = (Get-Item -LiteralPath $Path).FullName
    $name = [System.IO.Path]::GetFileNameWithoutExtension($target)
    foreach ($app in (Get-Process -Name $name -ErrorAction SilentlyContinue)) {
        if ($app.Path -ne $target -or $app.HasExited) { continue }
        Write-Host "==> Closing $target (PID $($app.Id))"
        try {
            if ($app.CloseMainWindow() -and $app.WaitForExit(5000)) { continue }
            if (-not $app.HasExited) { Stop-Process -InputObject $app -Force -ErrorAction Stop }
            if (-not $app.WaitForExit(5000)) { throw "Timed out closing $target" }
        } catch {
            if (-not $app.HasExited) { throw }
        }
    }
}

function Add-ToolPath([string]$Path) {
    if ((Test-Path -LiteralPath $Path -PathType Container) -and ($env:Path -split ';' -notcontains $Path)) {
        $env:Path = "$Path;$env:Path"
    }
}

function Get-VerifiedDownload([string]$Url, [string]$Destination, [string]$Hash) {
    try { Invoke-WebRequest -Uri $Url -OutFile $Destination -UseBasicParsing }
    catch { throw "Download failed: $Url. First-time setup requires network access. $($_.Exception.Message)" }
    if ((Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ne $Hash) {
        throw "SHA256 verification failed: $Url"
    }
}

function Get-ChecksumText([string]$Url, [string]$Name) {
    $file = Join-Path $ToolchainRoot $Name
    try { Invoke-WebRequest -Uri $Url -OutFile $file -UseBasicParsing }
    catch { throw "Download failed: $Url. First-time setup requires network access. $($_.Exception.Message)" }
    return (Get-Content -LiteralPath $file -Raw)
}

function Test-NodeEnvironment {
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue) -or -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { return $false }
    $version = & node.exe --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v(\d+)\.\d+\.\d+') { return $false }
    return ([int]$Matches[1] -ge 22)
}

function Initialize-BuildEnvironment {
    # Also discover tools installed since the parent shell was started.
    Add-ToolPath (Join-Path $env:ProgramFiles 'nodejs')
    Add-ToolPath (Join-Path $HOME '.cargo/bin')
    Add-ToolPath $NodeRoot
    if (-not (Test-NodeEnvironment)) {
        Write-Host "==> Installing portable Node.js $NodeVersion with npm"
        New-Item -ItemType Directory -Force -Path $ToolchainRoot | Out-Null
        $base = "https://nodejs.org/dist/v$NodeVersion"
        $zip = "$NodeName.zip"
        $zipPath = Join-Path $ToolchainRoot $zip
        $sums = Get-ChecksumText "$base/SHASUMS256.txt" 'node-SHASUMS256.txt'
        $line = ($sums -split '\r?\n' | Where-Object { $_ -match "^[a-fA-F0-9]{64}\s+\*?$([regex]::Escape($zip))$" } | Select-Object -First 1)
        if (-not $line) { throw "Node.js checksum not found for $zip" }
        Get-VerifiedDownload "$base/$zip" $zipPath ($line -split '\s+')[0]
        Expand-Archive -LiteralPath $zipPath -DestinationPath $ToolchainRoot -Force
        Add-ToolPath $NodeRoot
    }
    if (-not (Test-NodeEnvironment)) { throw 'Node.js 22+ and npm are required.' }

    # Reuse a complete local Rust installation; otherwise prefer the system one.
    if (Test-Path (Join-Path $LocalCargo 'bin/cargo.exe')) {
        $env:CARGO_HOME = $LocalCargo
        $env:RUSTUP_HOME = $LocalRustup
        Add-ToolPath (Join-Path $LocalCargo 'bin')
    }
    if (-not (Get-Command cargo.exe -ErrorAction SilentlyContinue) -or -not (Get-Command rustc.exe -ErrorAction SilentlyContinue)) {
        Write-Host '==> Installing local Rust stable (x86_64-pc-windows-msvc)'
        New-Item -ItemType Directory -Force -Path $ToolchainRoot | Out-Null
        $env:CARGO_HOME = $LocalCargo
        $env:RUSTUP_HOME = $LocalRustup
        $url = 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe'
        $installer = Join-Path $ToolchainRoot 'rustup-init.exe'
        $sum = (Get-ChecksumText "$url.sha256" 'rustup-init.exe.sha256').Trim()
        $hash = ($sum -split '\s+')[0]
        if ($hash -notmatch '^[a-fA-F0-9]{64}$') { throw 'Rust installer checksum not found.' }
        Get-VerifiedDownload $url $installer $hash
        & $installer -y --no-modify-path --default-host x86_64-pc-windows-msvc --default-toolchain stable --profile minimal
        if ($LASTEXITCODE -ne 0) { throw "Rust installation failed ($LASTEXITCODE)." }
        Add-ToolPath (Join-Path $LocalCargo 'bin')
    }
    & cargo.exe --version
    if ($LASTEXITCODE -ne 0) { throw 'Cargo is not usable. Check the Rust toolchain installation.' }
    & rustc.exe --version
    if ($LASTEXITCODE -ne 0) { throw 'Rust compiler is not usable.' }
    Write-Host "==> Node.js $(& node.exe --version), npm $(& npm.cmd --version)"
}
