<#
  Levlo Boost - test the Microsoft Store build on this PC (before uploading it to Partner Center).

  Usage (from the project folder, after "npm run build:store"):
    npm run store:test              installs the newest dist\*Store.appx for testing
    npm run store:test -- -Remove   removes the test install again

  How it works: the Store package is unsigned (the Store signs it after review), so Windows
  only installs it in Developer Mode, as an unpacked "loose" package in dist\store-test.
  Remove the test install before installing the real one from the Microsoft Store.
#>
param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$testDir = Join-Path $root 'dist\store-test'
$name = 'Levlo.LevloBoost'

function Remove-TestInstall {
  $old = Get-AppxPackage -Name $name
  if ($old) {
    Write-Host "Removing the test install ($($old.Version))..."
    $old | Remove-AppxPackage
  }
}

if ($Remove) {
  Remove-TestInstall
  if (Test-Path $testDir) { Remove-Item -Recurse -Force $testDir }
  Write-Host 'Done. The test install is removed.'
  exit 0
}

# 1. Developer Mode must be on for unsigned test packages
$key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
$dev = (Get-ItemProperty -Path $key -Name AllowDevelopmentWithoutDevLicense -ErrorAction SilentlyContinue).AllowDevelopmentWithoutDevLicense
if ($dev -ne 1) {
  Write-Host 'Developer Mode is off. Turn on "Developer Mode" in the Settings page that opens now, then run this again.' -ForegroundColor Yellow
  Start-Process 'ms-settings:developers'
  exit 1
}

# 2. Find the newest Store package
$appx = Get-ChildItem -Path (Join-Path $root 'dist') -Filter '*Store.appx' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $appx) {
  Write-Host 'No Store package found in dist. Run "npm run build:store" first.' -ForegroundColor Yellow
  exit 1
}
Write-Host "Package: $($appx.Name)"

# 3. Close Levlo Boost if it is running (both versions share one window)
Get-Process -Name 'Levlo Boost' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 500

# 4. Unpack it into dist\store-test
Remove-TestInstall
if (Test-Path $testDir) { Remove-Item -Recurse -Force $testDir }
$zip = Join-Path $env:TEMP 'levlo-store-test.zip'
Copy-Item -LiteralPath $appx.FullName -Destination $zip -Force
Expand-Archive -LiteralPath $zip -DestinationPath $testDir -Force
Remove-Item -LiteralPath $zip -Force
foreach ($f in @('AppxBlockMap.xml', '[Content_Types].xml', 'AppxSignature.p7x')) {
  $p = Join-Path $testDir $f
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force }
}

# Names inside an .appx are URL-encoded ("Levlo%20Boost.exe"). Windows decodes them when it
# installs from the Store, but Expand-Archive does not, so decode them here (deepest first).
Get-ChildItem -LiteralPath $testDir -Recurse |
  Where-Object { $_.Name.Contains('%') } |
  Sort-Object { $_.FullName.Length } -Descending |
  ForEach-Object {
    $decoded = [Uri]::UnescapeDataString($_.Name)
    if ($decoded -ne $_.Name) { Rename-Item -LiteralPath $_.FullName -NewName $decoded }
  }

# Check that the program the manifest starts is really there
[xml]$manifest = Get-Content -LiteralPath (Join-Path $testDir 'AppxManifest.xml') -Raw -Encoding UTF8
$exe = Join-Path $testDir $manifest.Package.Applications.Application.Executable
if (-not (Test-Path -LiteralPath $exe)) {
  Write-Host "The unpacked package is missing $exe" -ForegroundColor Red
  exit 1
}

# 5. Register it
Add-AppxPackage -Register (Join-Path $testDir 'AppxManifest.xml') -ForceApplicationShutdown
$pkg = Get-AppxPackage -Name $name
Write-Host ''
Write-Host "Installed the Store test build $($pkg.Version)." -ForegroundColor Green
Write-Host 'Open "Levlo Boost" from the Start menu. To check it is the Store build: Settings in Levlo'
Write-Host 'shows "The Microsoft Store version always runs with normal permissions".'
Write-Host 'Remove it later with: npm run store:test -- -Remove'
