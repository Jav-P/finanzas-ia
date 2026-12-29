# Genera el APK de la app de Android (Capacitor).
# Uso:  powershell -File scripts/android-apk.ps1            (APK de prueba, para el emulador)
#       powershell -File scripts/android-apk.ps1 -Release   (APK firmado para instalar en celulares)
# Requiere JDK 21 y el SDK de Android (se detectan solos en las rutas habituales).
# El APK firmado necesita android/keystore.properties (ver docs: la llave vive fuera del repositorio).
param([switch]$Release)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

if (-not $env:JAVA_HOME) {
  $jdk = Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk-21*' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($jdk) { $env:JAVA_HOME = $jdk.FullName } else { throw 'Falta JDK 21 (winget install EclipseAdoptium.Temurin.21.JDK)' }
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
if ($Release -and -not (Test-Path 'android\keystore.properties')) { throw 'Falta android\keystore.properties (la llave de firma)' }

npx nx build frontend
if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion del frontend' }
npx cap sync android
if ($LASTEXITCODE -ne 0) { throw 'Fallo cap sync' }
Push-Location android
if ($Release) { .\gradlew.bat assembleRelease } else { .\gradlew.bat assembleDebug }
$codigo = $LASTEXITCODE
Pop-Location
if ($codigo -ne 0) { throw 'Fallo gradle' }

if ($Release) {
  $origen = "$raiz\android\app\build\outputs\apk\release\app-release.apk"
  $destino = "$raiz\android\Finanzas-en-pareja.apk"
  Copy-Item $origen $destino -Force
  Write-Host "APK firmado: $destino"
} else {
  Write-Host "APK de prueba: $raiz\android\app\build\outputs\apk\debug\app-debug.apk"
}
