# Kurulum

## 1. Sanal drone (telefon)

### Tek cihaz modu: telefon hem kumanda hem ekran

Uygulama statik bir site; kurulum gerekmez. Telefon sensörleri yalnızca HTTPS üzerinden çalışır.

- **Yayınlanmış adres:** https://frohdbek.github.io/telefon-drone/app/ (GitHub Pages)
- **Kendi bilgisayarından:** aşağıdaki "Geliştirici modu"ndaki sunucuyu aç, telefonda `https://<bilgisayarın IP'si>:8443/app/` adresine git.

Telefonda **Chrome** kullan. Brave sensörleri engelliyor. iPhone'da sensör izni istenir, bu akış henüz gerçek iPhone'da denenmedi.

### İki cihaz modu: telefon kumanda, bilgisayar ekran

En kolayı: telefonda **Büyük ekran**'a bas ve çıkan kısa adresi bilgisayara yaz, telefon kendiliğinden bağlanır. Tersi de olur:

1. Bilgisayarda https://frohdbek.github.io/telefon-drone/app/ekran.html adresini aç. QR kodu ve 5 karakterli oda kodu çıkar.
2. Telefonla QR'ı okut, ya da telefonda uygulamayı açıp kodu yaz.
3. Bağlantı doğrudan kurulur. İki cihazın aynı ağda olması gerekmez: farklı internetlerde de denendi. Bazı kurumsal ve otel ağlarında kurulamayabilir.

## 2. Geliştirici modu (yerel sunucu)

Windows'ta `python` yerine `py` kullan.

```
py -m pip install aiohttp cryptography
py server.py
```

- Sunucu ilk açılışta kendi imzalı HTTPS sertifikasını üretir (`cert.pem`, `key.pem`). Bu dosyalar git'e girmez.
- Tarayıcı "güvenli değil" uyarısı verir. Kendi bilgisayarın olduğu için devam edebilirsin.
- Telefon ve bilgisayar aynı modeme bağlı olmalı. Telefon hotspot verirken çalışmadı.
- Yedek yol USB'dir: Android'de USB hata ayıklamayı aç, kabloyu tak. Sunucu `adb reverse` ayarını kendisi yapar, telefonda `https://localhost:8443` açılır.

Testler:

```
py test_kumanda.py && node test_kumanda.js && node test_hareket.js && node test_ucus.js && node test_esles.js
node test_tarayici.mjs              # görünmez Edge, tek cihaz
node test_iki_cihaz.mjs tr          # görünmez Edge, iki cihaz (internet ister)
node docs/grafik_uret.js            # docs/img grafiklerini yeniden üretir
```

## 3. Kartlar (KiCad)

- KiCad 10 kur: https://www.kicad.org/download/
- `hardware/eldiven/eldiven.kicad_pro` ya da `hardware/drone_karti/drone_karti.kicad_pro` dosyasını aç.
- Şemalar betikle üretilir. Elle düzenlemek yerine `hardware/sema_uret.py`'yi değiştirip `py hardware/sema_uret.py` çalıştır.
- Ayrıntı: [hardware/README.md](../hardware/README.md).

## 4. Firmware (ESP32-C3)

```
py -m pip install --user platformio
cd firmware/drone          (ya da firmware/eldiven)
py -m platformio run -t upload
```

İlk derleme ESP32 araçlarını indirir (~500 MB). İlk deneme sırası ve güvenlik: [firmware/README.md](../firmware/README.md), [guvenlik.md](guvenlik.md).
