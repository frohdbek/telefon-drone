# Google Play paketini hazırlar. Çalıştır:  powershell -ExecutionPolicy Bypass -File android\paketle.ps1
# 1) İmza anahtarı yoksa oluşturur, 2) .apk (telefonda dene) ve .aab (Play'e yükle) derler,
# 3) sitenin uygulamayı tanıması için .well-known\assetlinks.json yazar.
# ÖNEMLİ: anahtar dosyasını ve parolayı kaybetme, kimseye verme, GitHub'a koyma. İkisini de yedekle.
$ErrorActionPreference = 'Stop'
$kok = Split-Path $PSScriptRoot
$anahtar = Join-Path $env:USERPROFILE 'telefon-drone-anahtar\drone.jks'      # bilerek proje klasörünün dışında

function Read-Parola($yazi) {
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host $yazi -AsSecureString))
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr' }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'

try {
  if (-not (Test-Path $anahtar)) {
    Write-Host 'İmza anahtarı yok, yenisi oluşturulacak.'
    $env:DRONE_PAROLA = Read-Parola 'Yeni parola (en az 6 karakter)'
    if ($env:DRONE_PAROLA.Length -lt 6) { throw 'Parola en az 6 karakter olmalı.' }
    if ((Read-Parola 'Parola (tekrar)') -cne $env:DRONE_PAROLA) { throw 'Parolalar aynı değil.' }
    New-Item -ItemType Directory -Force (Split-Path $anahtar) | Out-Null
    & $keytool -genkeypair -keystore $anahtar -alias drone -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Telefon Drone' -storepass:env DRONE_PAROLA
    if ($LASTEXITCODE) { throw 'Anahtar oluşturulamadı.' }
  } else { $env:DRONE_PAROLA = Read-Parola 'Anahtar parolası' }
  $env:DRONE_ANAHTAR = $anahtar

  # Dil ayarından bağımsız okunsun diye -rfc çıktısından parmak izi hesaplanır.
  $pem = (& $keytool -exportcert -rfc -keystore $anahtar -alias drone -storepass:env DRONE_PAROLA) -join "`n"
  if ($LASTEXITCODE) { throw 'Anahtar açılamadı (parola yanlış olabilir).' }
  $der = [Convert]::FromBase64String((($pem -split '-----')[2] -replace '\s'))
  $iz = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($der)) -replace '-', ':'

  & (Join-Path $PSScriptRoot 'gradlew.bat') -p $PSScriptRoot assembleRelease bundleRelease
  if ($LASTEXITCODE) { throw 'Derleme başarısız.' }

  # Play'in kendi anahtarının parmak izi sonradan bu dosyaya ELLE eklenir; varsa korunur.
  $yol = Join-Path $kok '.well-known\assetlinks.json'
  $izler = @($iz)
  if (Test-Path $yol) { $izler = @((Get-Content $yol -Raw | ConvertFrom-Json)[0].target.sha256_cert_fingerprints) + $iz | Select-Object -Unique }
  New-Item -ItemType Directory -Force (Split-Path $yol) | Out-Null
  $liste = (@($izler) | ForEach-Object { '"' + $_ + '"' }) -join ",`n        "
  $json = @"
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "tr.com.trendsai.drone",
      "sha256_cert_fingerprints": [
        $liste
      ]
    }
  }
]
"@
  [IO.File]::WriteAllText($yol, $json + "`n")
  $cikti = Join-Path $PSScriptRoot 'app\build\outputs'
  Write-Host "`nHazır."
  Write-Host "Telefonda denemek için: $cikti\apk\release\app-release.apk"
  Write-Host "Play'e yüklemek için:   $cikti\bundle\release\app-release.aab"
  Write-Host "Site eşleşmesi:         $yol (GitHub'a gönderilmeli)"
} finally { Remove-Item Env:DRONE_PAROLA, Env:DRONE_ANAHTAR -ErrorAction SilentlyContinue }
