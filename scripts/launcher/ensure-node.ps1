# Finds a Node.js that Site Converter can use, or (after asking once) downloads a private copy.
# Used by "Site Converter.cmd". Writes the path of node.exe to -OutFile. Exit code 1 = no Node (declined or failed).
# The private copy goes into the tool's own folder (%APPDATA%\site-converter\runtimes), shared with the website
# builder, and is checked against nodejs.org's SHA-256 fingerprints. The computer's own Node is never changed.
param(
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][string]$OutFile
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # the progress bar makes Invoke-WebRequest very slow in Windows PowerShell
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# Version needed: what the generated websites need (template/package.json engines.node), at least 22.12.
$min = [version]'22.12.0'
try {
  $range = (Get-Content (Join-Path $Root 'template\package.json') -Raw | ConvertFrom-Json).engines.node
  if ($range -match '(\d+\.\d+\.\d+)') { if ([version]$Matches[1] -gt $min) { $min = [version]$Matches[1] } }
} catch { }

function Get-NodeVersion([string]$exe) {
  try { $v = (& $exe -p 'process.versions.node' 2>$null | Select-Object -First 1); if ($v -match '^\d+\.\d+\.\d+$') { return [version]$v } } catch { }
  return $null
}
function Use-Node([string]$exe) { Set-Content -Path $OutFile -Value $exe -Encoding ASCII; exit 0 }

$home_ = if ($env:SITE_CONVERTER_HOME) { $env:SITE_CONVERTER_HOME } else { Join-Path $env:APPDATA 'site-converter' }
$runtimes = Join-Path $home_ 'runtimes'

# 1) chosen by the user
if ($env:SITE_CONVERTER_NODE -and (Test-Path $env:SITE_CONVERTER_NODE)) {
  $v = Get-NodeVersion $env:SITE_CONVERTER_NODE
  if ($v -and $v -ge $min) { Use-Node $env:SITE_CONVERTER_NODE }
}
# 2) installed on the computer
$sys = Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1
$sysVersion = $null
if ($sys) { $sysVersion = Get-NodeVersion $sys.Source; if ($sysVersion -and $sysVersion -ge $min) { Use-Node $sys.Source } }
# 3) a private copy downloaded earlier
if (Test-Path $runtimes) {
  $best = Get-ChildItem $runtimes -Directory -Filter 'node-v*-win-*' |
    Where-Object { $_.Name -match '^node-v(\d+\.\d+\.\d+)-' -and (Test-Path (Join-Path $_.FullName 'node.exe')) } |
    ForEach-Object { [pscustomobject]@{ Exe = (Join-Path $_.FullName 'node.exe'); Version = [version]($_.Name -replace '^node-v(\d+\.\d+\.\d+)-.*$', '$1') } } |
    Where-Object { $_.Version -ge $min } | Sort-Object Version -Descending | Select-Object -First 1
  if ($best) { Use-Node $best.Exe }
}

# 4) ask, then download
Write-Host ''
if ($sysVersion) { Write-Host "Site Converter needs a newer Node.js (you have $sysVersion, it needs $min or newer)." }
else { Write-Host 'Site Converter needs Node.js, a free program it runs on. It is not on this computer yet.' }
Write-Host 'It can download a private copy now (about 30 MB, checked against nodejs.org''s fingerprints).'
Write-Host 'It is used only by Site Converter. Nothing else on your computer changes.'
Write-Host ''
$answer = Read-Host 'Download it now? (Y/n)'
if ($answer -and $answer.Trim().ToLower() -notin @('y', 'yes', 'da', 'j', 'ja')) {
  Write-Host ''
  Write-Host 'Nothing was downloaded. Double-click "Site Converter" again when you are ready.'
  exit 1
}

try {
  $mirror = if ($env:SITE_CONVERTER_NODE_MIRROR) { $env:SITE_CONVERTER_NODE_MIRROR.TrimEnd('/') } else { 'https://nodejs.org/dist' }
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
  $major = $min.Major
  New-Item -ItemType Directory -Force -Path $runtimes | Out-Null
  $tmp = Join-Path $runtimes ".tmp-$PID"
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null

  Write-Host 'Looking up the newest Node.js...'
  $sumsFile = Join-Path $tmp 'SHASUMS256.txt'
  Invoke-WebRequest -UseBasicParsing -Uri "$mirror/latest-v$major.x/SHASUMS256.txt" -OutFile $sumsFile
  $line = Get-Content $sumsFile | Where-Object { $_ -match "^([0-9a-f]{64})\s+\*?(node-v(\d+\.\d+\.\d+)-win-$arch\.zip)$" } | Select-Object -First 1
  if (-not $line) { throw "No Node.js $major download found for Windows $arch." }
  $null = $line -match "^([0-9a-f]{64})\s+\*?(node-v(\d+\.\d+\.\d+)-win-$arch\.zip)$"
  $hash = $Matches[1]; $file = $Matches[2]; $version = $Matches[3]; $name = $file -replace '\.zip$', ''
  if ([version]$version -lt $min) { throw "The newest Node.js $major ($version) is older than $min." }

  Write-Host "Downloading Node.js $version (one time)..."
  $zip = Join-Path $tmp $file
  Invoke-WebRequest -UseBasicParsing -Uri "$mirror/v$version/$file" -OutFile $zip
  $actual = (Get-FileHash -Algorithm SHA256 -Path $zip).Hash.ToLower()
  if ($actual -ne $hash) { throw 'The download could not be verified (fingerprint mismatch). Nothing was installed.' }

  Write-Host 'Unpacking...'
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $target = Join-Path $runtimes $name
  if (Test-Path $target) { Remove-Item -Recurse -Force $target }
  Move-Item (Join-Path $tmp $name) $target
  Remove-Item -Recurse -Force $tmp
  Write-Host "Node.js $version is ready (private copy)."
  Write-Host ''
  Use-Node (Join-Path $target 'node.exe')
} catch {
  if ($tmp -and (Test-Path $tmp)) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
  Write-Host ''
  Write-Host "Could not download Node.js: $($_.Exception.Message)"
  Write-Host 'Check your internet connection and double-click "Site Converter" again, or install Node.js LTS from https://nodejs.org.'
  exit 1
}
