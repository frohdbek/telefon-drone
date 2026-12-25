# AirWrist

Telefonun ya da eldivenin hareketiyle kontrol edilen drone projesi. İki parçası var:

- **Sanal drone (çalışıyor):** Tarayıcıda 3D pist. Telefonu eğerek, çevirerek ve eli hızlıca çekerek uçurulur. Kurulum gerekmez.
- **Gerçek drone (tasarım ve simülasyon aşamasında):** Ucuz bir oyuncak drone'un ana kartı yerine kendi ESP32-C3 kartı ve hareketle çalışan bir eldiven kumanda. Kartlar KiCad'de çizildi, firmware derleniyor. **Henüz üretilmedi ve uçmadı.**

<p float="left">
<img src="docs/img/tek_cihaz_test.png" width="230" alt="Telefonda sanal pist">
<img src="hardware/drone_karti/cikti/3d_top.png" width="260" alt="Drone kartı 3D görünüm">
<img src="hardware/eldiven/cikti/3d_top.png" width="320" alt="Eldiven kartı 3D görünüm">
</p>

*Soldaki görüntü otomatik tarayıcı testinden alındı (sahte sensör, tarayıcı İngilizce). Kartlar KiCad 3D görünümü; üretilmediler.*

## Durum

| Parça | Durum | Neyle sınandı |
|---|---|---|
| Sanal pist, tek cihaz (telefon hem kumanda hem ekran) | Çalışıyor | Gerçek telefon (Android, Chrome) + otomatik tarayıcı testi |
| İki cihaz (telefon kumanda, bilgisayar ekran, QR ile eşleşme) | Çalışıyor | Gerçek telefon, farklı internet bağlantılarında + otomatik test |
| Hareketle 4 kontrol (eğim, yaw, gaz, ARM) ve acil durdurma | Çalışıyor | Gerçek telefon |
| İki aşamalı failsafe | Çalışıyor | Gerçek telefon (Wi-Fi kapatma, uygulamayı arka plana alma) + otomatik test |
| 4 harita, ayarlar, kalibrasyon, Türkçe/İngilizce | Çalışıyor | Gerçek telefonda açıldı |
| Eğlence katmanı: 3-2-1, hayalet, nitro, toplanabilirler, 7 yeni harita, 4 drone çeşidi, kamera modları, rüzgâr, sensör sihirbazı | Kod hazır | Otomatik testler (fizik, tarayıcı, iki cihaz). **Gerçek telefonla henüz denenmedi** |
| Tank avı görevi ve bodycam görüntüsü | Kod hazır | Otomatik testler (kurallar, tarayıcı). **Gerçek telefonla henüz denenmedi** |
| iPhone sensör izni | Denenmedi | — |
| PID açı kontrolü | Simülasyonda | `pid_sim.py`, `app/pid.js` |
| Drone ve eldiven kartı (KiCad) | Tasarım | ERC 0 hata. Eldiven DRC 0 hata. Drone kartı prototip: 1 bağlantı eksik, ölçüler doğrulanmadı |
| Uzaktan yarış (2-4 kişi, herkes kendi bilgisayarı ve telefonuyla) | Kod hazır | Otomatik test (aynı bilgisayarda). **İki ayrı internet arasında denenmedi** |
| Joystick ile sensörsüz uçuş ve ilk açılış tanıtımı | Kod hazır | Otomatik test. **Gerçek telefonla denenmedi** |
| Telefondan telefona yarış (bilgisayarsız, 2-4 kişi) | Kod hazır | Otomatik test (aynı bilgisayarda iki sekme). **İki gerçek telefonla denenmedi** |
| Firmware (drone + eldiven) | Derleniyor | Kumanda mantığı bilgisayarda test edildi (47 test). **Donanımda denenmedi** |
| Gerçek uçuş | Yapılmadı | — |

## Nasıl kullanılır

**Uygulama:** https://frohdbek.github.io/telefon-drone/app/

**Tek cihaz:** Telefonda Chrome ile yukarıdaki adresi aç.

**İki cihaz (en kolayı):** Telefonda **Büyük ekran**'a bas, çıkan kısa adresi bilgisayarın tarayıcısına yaz; telefon kendiliğinden bağlanır. Ya da bilgisayarda https://frohdbek.github.io/telefon-drone/app/ekran.html adresini aç, telefonla QR kodu okut ya da 5 karakterli oda kodunu yaz.

| Kontrol | Hareket | Yedek |
|---|---|---|
| İleri/geri, sağ/sol | Telefonu eğ (en fazla 30°) | — |
| Dönüş (yaw) | Telefonu yatayda çevir; ARM anındaki yön sıfır, sapma dönüş hızı verir | Ekranda ↺ ↻ |
| Gaz | Eli hızlıca yukarı/aşağı çek: her hareket %5, değer kilitli kalır | Kaydırıcı |
| ARM (motorları aç) | Telefonu eğ, sonra 2 sn düz tut (masadaki telefon sayılmaz) | ARM düğmesi |
| Acil durdurma | Telefonu sertçe salla | DURDUR düğmesi |

Ayrıntılı senaryolar ve simülasyon kayıtları: [docs/kullanim-senaryolari.md](docs/kullanim-senaryolari.md).

## Mimari

```
Tek cihaz:  telefon sensörleri ─► kumanda.js ─► uçuş + 3D pist (aynı telefonda)
İki cihaz:  telefon ─► kumanda.js ──WebRTC──► bilgisayar (failsafe burada da) ─► pist
Gerçek:     eldiven (MPU6050) ──ESP-NOW──► drone (MPU6050 ─► PID ─► 4 × 20 kHz PWM) ──► eldiven OLED
```

Kumanda kuralları üç dilde aynı: Python (`server.py`), JavaScript (`app/kumanda.js`), C++ (`firmware/ortak/`). Hepsinin testi var. Ayrıntı: [docs/mimari.md](docs/mimari.md).

## Donanım

| Kart | Ana parçalar |
|---|---|
| Drone (~20,5 × 41 mm) | ESP32-C3 SuperMini, MPU6050, 4 × AO3400A MOSFET + B5819W diyot, pil ölçümü, ARM jumper'ı |
| Eldiven (56 × 44 mm) | ESP32-C3 SuperMini, MPU6050, SSD1306 OLED, ARM ve DURDUR düğmeleri, isteğe bağlı gaz potu |

Gövde, motorlar, pervaneler ve 1S LiPo pil orijinal drone'dan kalıyor. Parça listeleri `hardware/*/cikti/bom.csv`, şemalar `hardware/*/*.pdf`. Ölçülmesi gereken varsayımlar: [hardware/README.md](hardware/README.md).

## Güvenlik

- ARM olmadan motor yok. ARM için gaz 0 olmalı; gerçek drone ayrıca ARM jumper'ı ister.
- Bağlantı koparsa motorlar kesilir. Bağlantı dönünce kendiliğinden yeniden açılmaz.
- Gerçek drone'da motor ve yazılım testleri **pervanesiz** başlar. LiPo şarjı gözetim altında, drone dışında yapılır.

Ayrıntı: [docs/guvenlik.md](docs/guvenlik.md).

## Gizlilik

- Uygulama veri toplamaz. Çerez, analiz ya da hesap yok.
- Ayarlar, dil seçimi, en iyi 5 süre, hayalet kaydı ve yıldızlar yalnızca telefonun (ya da bilgisayarın) tarayıcısında saklanır.
- Tek cihaz modunda sensör verisi telefondan çıkmaz.
- İki cihaz modunda sensör verisi telefondan bilgisayara doğrudan (WebRTC) gider. İki sunucu yalnızca bağlantıyı kurarken kullanılır ve bu sırada cihazların IP adresini görür:
  - PeerJS eşleşme sunucusu (`0.peerjs.com`),
  - Google STUN sunucusu.
- Aktarma (TURN) sunucusu kullanılmaz.

## Klasörler

```
app/        canlı web uygulaması (statik site)
firmware/   ESP32-C3 drone ve eldiven (PlatformIO)
hardware/   KiCad projeleri, üretim çıktıları, üretici betikler
docs/       senaryolar, kurulum, güvenlik, mimari
server.py   yerel geliştirme sunucusu (HTTPS + WebSocket); telefon.html, drone.html ilk prototip
pid_sim.py  tek eksenli PID simülasyonu; pid_ayarla.py katsayı arama
test_*      testler (bkz. docs/kurulum.md)
```

## Lisans

Tüm hakları saklıdır, bkz. [LICENSE](LICENSE): kod incelenebilir, izinsiz kopyalanamaz ve kullanılamaz. Dışarıdan alınan kütüphaneler (Three.js, PeerJS, qrcode-generator; hepsi MIT) ve kaynakları: [app/kutuphane/KAYNAKLAR.md](app/kutuphane/KAYNAKLAR.md). Eldiven firmware'i derlenirken Adafruit SSD1306 ve GFX kütüphanelerini (BSD) indirir.

---

## English summary

A drone controlled by phone or glove motion.

- **Virtual drone (working):** a 3D course in the browser: https://frohdbek.github.io/telefon-drone/app/ You fly it by tilting and turning the phone and flicking your hand up or down for throttle.
  - Single-device mode: the phone is both controller and screen.
  - Two-device mode: the phone is the controller, the computer is the screen, paired by QR code over WebRTC.
  - Tested on a real Android phone.
- **Real drone (design and simulation stage):** an ESP32-C3 board to replace a toy drone's main board, and an ESP-NOW glove controller.
  - Boards are drawn in KiCad and the firmware compiles.
  - The control logic is unit-tested on a PC.
  - **Nothing has been built or flown yet.**

**Safety:**
- Motors need an explicit ARM.
- A lost link cuts the motors, and the drone never re-arms by itself.

**Privacy:**
- No data collection, cookies or analytics.
- In two-device mode, sensor data goes peer-to-peer. The signalling and STUN servers only see connection metadata.

All rights reserved: the code is public for viewing only, see [LICENSE](LICENSE).
