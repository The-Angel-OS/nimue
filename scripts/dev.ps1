# Nimue dev helper — build the static export, sync, build the APK, and install
# over wireless adb (so handling the phone never drops the connection).
#
#   powershell -File scripts/dev.ps1            # build + install + launch
#   powershell -File scripts/dev.ps1 -Connect   # (re)establish wireless adb first
#   powershell -File scripts/dev.ps1 -Ip 192.168.0.233   # override device IP
#
# One-time: plug in via USB, run with -Connect to enable wireless, then unplug.

param(
  [switch]$Connect,
  [string]$Ip = "192.168.0.233",
  [int]$Port = 5555
)

$ErrorActionPreference = "Stop"
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
$root = Split-Path $PSScriptRoot -Parent
$target = "$($Ip):$Port"

if ($Connect) {
  Write-Host "Enabling wireless adb (device must be on USB)..." -ForegroundColor Cyan
  & $adb tcpip $Port
  Start-Sleep -Seconds 3
}

# Ensure we're connected over WiFi
$devices = & $adb devices
if ($devices -notmatch [regex]::Escape($target)) {
  & $adb connect $target | Out-Null
}

Write-Host "1/4 next build (static export)" -ForegroundColor Cyan
Set-Location $root
& pnpm build | Select-String -Pattern "Compiled|Generating|error" | Select-Object -First 5

Write-Host "2/4 cap sync (copy web + register native plugins)" -ForegroundColor Cyan
# sync, not copy: a newly-added Capacitor plugin must be registered in the
# Gradle project (copy only ships web assets, so the plugin would silently no-op).
& npx cap sync android | Select-String -Pattern "Found|finished" | Select-Object -First 3

Write-Host "3/4 gradle assembleDebug" -ForegroundColor Cyan
Set-Location "$root\android"
# Route gradle through cmd so its stderr (e.g. javac deprecation NOTES from plugins)
# is folded into stdout — otherwise ErrorActionPreference=Stop aborts before install.
$gradleOut = cmd /c ".\gradlew.bat assembleDebug --no-daemon 2>&1"
$gradleOut | Select-String -Pattern "BUILD SUCCESSFUL|BUILD FAILED|error:" | Select-Object -First 3
if ($gradleOut -match "BUILD FAILED") { Write-Host "Gradle build failed — aborting." -ForegroundColor Red; return }

# Install to ALL connected devices (dual-deploy: Kenneth's + Ty's phones).
# Skip the _adb-tls-connect mDNS duplicates so each physical device installs once.
$apk = "$root\android\app\build\outputs\apk\debug\app-debug.apk"
$targets = (& $adb devices) |
  Select-String "\sdevice$" |
  ForEach-Object { ($_ -split "\s+")[0] } |
  Where-Object { $_ -and $_ -notmatch "_adb-tls-connect" }

if (-not $targets) { Write-Host "No devices connected." -ForegroundColor Yellow; return }

Write-Host "4/4 install + launch on $($targets.Count) device(s)" -ForegroundColor Cyan
foreach ($t in $targets) {
  Write-Host "   -> $t" -ForegroundColor DarkCyan
  & $adb -s $t install -r $apk 2>&1 | Select-Object -Last 1
  & $adb -s $t shell am force-stop com.angels.nimue
  & $adb -s $t shell monkey -p com.angels.nimue -c android.intent.category.LAUNCHER 1 2>&1 | Out-Null
}
Write-Host "done." -ForegroundColor Green
