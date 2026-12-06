param(
  [string]$Device = "",
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = "C:\Dev\tools\jdk21"
$env:ANDROID_HOME = "C:\Dev\tools\android-sdk"
$env:ANDROID_SDK_ROOT = "C:\Dev\tools\android-sdk"
$env:GRADLE_OPTS = "-Xmx1536m -XX:MaxMetaspaceSize=512m"
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT = "0"
$env:PATH = "C:\Dev\tools\node22;C:\Dev\tools\jdk21\bin;C:\Dev\tools\platform-tools;$env:PATH"

$adb = "C:\Dev\tools\platform-tools\adb.exe"
$root = "C:\Dev\nimue"

Push-Location $root
try {
  Write-Host "=== 1. Typecheck ===" -ForegroundColor Cyan
  pnpm typecheck
  if ($LASTEXITCODE -ne 0) { throw "pnpm typecheck failed" }

  Write-Host "=== 2. Next.js static export ===" -ForegroundColor Cyan
  pnpm build
  if ($LASTEXITCODE -ne 0) { throw "pnpm build failed" }

  Write-Host "=== 3. Capacitor sync ===" -ForegroundColor Cyan
  npx cap sync android
  if ($LASTEXITCODE -ne 0) { throw "cap sync failed" }

  Write-Host "=== 4. Gradle assembleDebug (incremental) ===" -ForegroundColor Cyan
  Push-Location "$root\android"
  try {
    .\gradlew.bat assembleDebug --no-daemon --max-workers=1
    if ($LASTEXITCODE -ne 0) { throw "gradlew assembleDebug failed" }
  } finally {
    Pop-Location
  }

  $apk = "$root\android\app\build\outputs\apk\debug\app-debug.apk"
  $fi = Get-Item $apk
  Write-Host "APK_READY: $($fi.FullName) ($([math]::Round($fi.Length/1MB, 2)) MB)" -ForegroundColor Green

  if ($SkipInstall) { return }

  Write-Host "=== 5. Connect wireless ADB & install ===" -ForegroundColor Cyan
  $ErrorActionPreference = 'Continue'
  $target = $Device
  if (-not $target) {
    & $adb start-server | Out-Null
    Start-Sleep -Seconds 2
    $mdns = & $adb mdns services 2>&1
    $match = $mdns | Select-String -Pattern "_adb-tls-connect\._tcp\s+([0-9\.]+:[0-9]+)"
    if ($match) {
      $target = $match.Matches[0].Groups[1].Value
      Write-Host "Discovered wireless ADB via mDNS: $target" -ForegroundColor Yellow
    }
  }
  if ($target) {
    & $adb connect $target
    & $adb -s $target install -r --no-streaming $apk
    if ($LASTEXITCODE -eq 0) {
      Write-Host "INSTALL_SUCCESS_OK" -ForegroundColor Green
      & $adb -s $target shell monkey -p com.angels.nimue -c android.intent.category.LAUNCHER 1 | Out-Null
    }
  } else {
    Write-Host "No wireless ADB target auto-discovered. Pass -Device <ip:port> to install." -ForegroundColor Yellow
  }
} finally {
  Pop-Location
}
