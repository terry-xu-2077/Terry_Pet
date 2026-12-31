# Copy the exported JSON before running, or pass the JSON with -Json.
param([string]$Json, [switch]$ReadStdin)

$ErrorActionPreference = 'Stop'
if ($ReadStdin) {
    $Json = [Console]::In.ReadToEnd()
} elseif (-not $PSBoundParameters.ContainsKey('Json')) {
    $Json = Get-Clipboard -Raw
}

$payload = ConvertFrom-Json -InputObject $Json -AsHashtable -ErrorAction Stop
if ($payload -isnot [System.Collections.IDictionary] -or
    $payload.Count -ne 1 -or -not $payload.Contains('dino') -or
    $payload.dino -isnot [System.Collections.IDictionary] -or
    $payload.dino.Count -ne 1 -or -not $payload.dino.Contains('neck:bow')) {
    throw 'Expected a JSON object with only dino -> neck:bow.'
}

$changes = $payload.dino['neck:bow']
if ($changes -isnot [System.Collections.IDictionary] -or $changes.Count -eq 0) {
    throw 'neck:bow must contain at least one fit parameter.'
}

$limits = [ordered]@{
    x = @(-40, 40)
    y = @(-40, 40)
    pitch = @(-45, 45)
    z = @(-40, 40)
    yaw = @(-45, 45)
    roll = @(-45, 45)
    scale = @(0.6, 3)
}
foreach ($field in $changes.Keys) {
    $value = $changes[$field]
    if ($field -cnotin $limits.Keys) {
        throw "Unknown fit parameter '$field'."
    }
    $min, $max = $limits[$field]
    if (($value -isnot [long] -and $value -isnot [double]) -or
        -not [double]::IsFinite($value) -or $value -lt $min -or $value -gt $max) {
        throw "'$field' must be a number between $min and $max."
    }
}

$project = Split-Path -Parent $PSScriptRoot
$presetPath = Join-Path $project 'src/accessories/fit-presets.js'
$source = Get-Content -LiteralPath $presetPath -Raw -Encoding utf8
$presetPattern = '(?m)^const dinoCollarFit = \{(?<fields>[^{}\r\n]*)\};'
$matchesFound = [regex]::Matches($source, $presetPattern)
if ($matchesFound.Count -ne 1) {
    throw 'Could not locate the shared dinosaur collar preset.'
}

# The debugger exports only modified fields. Keep the other preset values.
$preset = $matchesFound[0]
$fields = [ordered]@{}
foreach ($entry in ($preset.Groups['fields'].Value -split ',')) {
    if ($entry -notmatch '^\s*(?<name>[a-z]+):\s*(?<value>-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*$' -or
        $Matches.name -cnotin $limits.Keys) {
        throw 'The shared preset has an unexpected format.'
    }
    $fields[$Matches.name] = $Matches.value
}
foreach ($field in $changes.Keys) {
    $fields[$field] = $changes[$field].ToString([Globalization.CultureInfo]::InvariantCulture)
}

$definitions = foreach ($field in $fields.Keys) { "${field}: $($fields[$field])" }
$line = 'const dinoCollarFit = {' + ($definitions -join ', ') + '};'
$updated = $source.Remove($preset.Index, $preset.Length).Insert($preset.Index, $line)

$node = Get-Command node -CommandType Application -TotalCount 1
if ($updated -cne $source) {
    Set-Content -LiteralPath $presetPath -Value $updated -Encoding utf8 -NoNewline
}
Push-Location -LiteralPath $project
try {
    & $node.Source scripts/build.mjs
    if ($LASTEXITCODE -ne 0) {
        throw 'The preset was saved, but the build failed. See the output above.'
    }
} finally {
    Pop-Location
}
Write-Host "Applied dinosaur collar fit ($($definitions -join ', '))."
