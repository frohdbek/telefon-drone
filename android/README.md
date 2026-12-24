# Android uygulaması (TWA)

Bu klasörde oyunun kendisi yok. Siteyi (`https://drone.trendsai.com.tr/app/`) Chrome'un motoruyla tam ekran açan küçük bir kabuk var. Site güncellenince uygulama da güncellenir.

Durum: paket derlendi ve imzası doğrulandı. 1.0 gerçek telefona kuruldu; varsayılan tarayıcı Brave olduğunda sensör çalışmıyordu. 1.1 her zaman Chrome ile açılır (`AnaEkran.java`), 1.1 gerçek telefonda Chrome ile tam ekran açıldı ve davet bağlantısı uygulamaya düştü; **sensörle uçuş 1.1 ile henüz denenmedi**. Play'e yüklenmedi.

## Paket hazırlama

```powershell
powershell -ExecutionPolicy Bypass -File android\paketle.ps1
```

İlk çalıştırmada parola sorar ve imza anahtarını `%USERPROFILE%\telefon-drone-anahtar\drone.jks` dosyasına oluşturur. Anahtarı ve parolayı yedekle, depoya koyma. Anahtar başka bir klasördeyse yerini ver: `-Anahtar "D:\yedek\drone.jks"`.

- `android/app/build/outputs/apk/release/app-release.apk`: telefonda denemek için
- `android/app/build/outputs/bundle/release/app-release.aab`: Play'e yüklemek için
- `.well-known/assetlinks.json`: site bu dosyayla uygulamayı tanır. GitHub'a gönderilmezse uygulamada adres çubuğu görünür.

## Play'e yükledikten sonra

Google uygulamayı kendi anahtarıyla yeniden imzalar. Play Console'daki uygulama imzalama sayfasından SHA-256 parmak izini al ve `assetlinks.json` içindeki listeye ekle (öncekini silme). Eklenmezse Play'den kurulan uygulamada adres çubuğu görünür.

Her yeni pakette `app/build.gradle` içindeki `versionCode` bir artırılır. `applicationId` ilk yüklemeden sonra değiştirilemez.
