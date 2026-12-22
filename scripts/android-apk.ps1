# Genera el APK de prueba de la app de Android (Capacitor).
# Uso:  powershell -File scripts/android-apk.ps1
# Requiere JDK 21 y el SDK de Android (se detectan solos en las rutas habituales).
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

if (-not $env:JAVA_HOME) {
  $jdk = Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk-21*' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($jdk) { $env:JAVA_HOME = $jdk.FullName } else { throw 'Falta JDK 21 (winget install EclipseAdoptium.Temurin.21.JDK)' }
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }

npx nx build frontend
npx cap sync android
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
Write-Host "APK: $raiz\android\app\build\outputs\apk\debug\app-debug.apk"
