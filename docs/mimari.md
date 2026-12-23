# Mimari

## Genel bakış

```
                    SANAL DRONE (çalışıyor)                         GERÇEK DRONE (tasarım)

 Tek cihaz:   telefon sensörleri ─► kumanda.js ─► ucus.js + pist.js (aynı telefonda)

 İki cihaz:   telefon ─► kumanda.js ──WebRTC (PeerJS)──► bilgisayar: esles.js (Alici) ─► pist

 Uzaktan yarış: her oyuncu iki cihaz modunda; bilgisayarlar arası ──WebRTC──► uzak.js (yalnız konum, kapı, sonuç)

 Sunucu modu: telefon.html ──WebSocket/HTTPS──► server.py (Kumanda) ──► drone.html

 Eldiven:     MPU6050 ─► kumanda.h ──ESP-NOW (50 Hz)──► drone: drone_mantik.h ─► PID ─► 4 motor
                OLED ◄──────────── durum (10 Hz: ARM, neden, pil) ◄──┘
```

Kumanda kuralları tek bir yerde tasarlandı, sonra her ortama kopyalandı. Kopyalar aynı kalmalı:

| Kural kopyası | Dil | Nerede çalışır | Test |
|---|---|---|---|
| `server.py` `Kumanda` | Python | PC (sunucu modu) | `py test_kumanda.py` |
| `app/kumanda.js` | JavaScript | Telefon | `node test_kumanda.js` |
| `firmware/ortak/kumanda.h` | C++ | Eldiven | `firmware/test/test_mantik.cpp` |

Hareket tanıma (`app/hareket.js`) ve açı kontrolü (`app/pid.js` ← `pid_sim.py`) de aynı şekilde C++'a taşındı (`kumanda.h`, `drone_mantik.h`).

## Neden böyle

- **Uzaktan yarışta fizik sahibinde:** her drone kendi oyuncusunun bilgisayarında hesaplanır, odayı kuran bilgisayar yalnızca hakemlik yapar. İnternet yavaşlarsa rakibin görüntüsü takılır, kumanda gecikmez. Bedeli: sonuçları oyuncunun bilgisayarı bildirir, hileye karşı koruma yoktur.
- **Hareket tanıma kumandada:** gaz hareketi 0,2 sn sürüyor. Bağlantı takılsa karşı taraf hareketin yarısını göremezdi.
- **Failsafe alıcıda:** kumanda kapanırsa kendi kararını yollayamaz. Motorları kesme kararını motorların yanındaki taraf vermeli. Sanal drone'da bu ekran (ya da tek cihazda zamanlayıcı), gerçek drone'da drone'un kendisi.
- **ARM iki tarafta da kontrol edilir:** eldiven ARM ister, drone kendi kurallarına (jumper, gaz 0, sensör hazır, önce "kapalı" görmüş olmak) bakıp kabul eder ya da nedenini geri yollar.
- **WebRTC, sunucusuz:** iki cihaz modunda sensör verisi telefondan bilgisayara doğrudan gider. PeerJS'in genel sunucusu (`0.peerjs.com`) yalnızca ilk tanışmada aracılık eder. TURN kapalı: veri hiçbir sunucudan geçmesin diye. Bedeli: bazı ağlarda bağlantı kurulamayabilir.
- **ESP-NOW, Wi-Fi değil:** modem gerektirmez, gecikmesi düşük, ESP32'de hazır.

## Gerçek drone mesajları (`firmware/ortak/paket.h`)

| Mesaj | Yön | Sıklık | İçerik |
|---|---|---|---|
| `Komut` | eldiven → drone (yayın) | 50 Hz | anahtar, sürüm, sıra, arm, pitch/roll (°×100), yaw (°/sn×10), gaz (0-1000) |
| `Durum` | drone → eldiven | 10 Hz | anahtar, sürüm, arm, neden, pil (mV), son kabul edilen sıra |

## Drone kontrol döngüsü (500 Hz)

1. MPU6050 oku (DLPF ~44 Hz, ±500°/sn, ±8 g).
2. Açı: jiroskop toplanır, ivmeölçerle yavaşça düzeltilir (tamamlayıcı filtre). İvmeölçer yalnızca ~1 g ölçerken kullanılır.
3. Güvenlik kontrolü: 300 ms mesaj yok ya da açı > 60° → motorları kes.
4. Pitch/roll PID (açı), yaw P (dönüş hızı).
5. X düzeni karıştırıcı → 4 × 20 kHz PWM → AO3400A MOSFET'ler.

## Donanım

| | Drone kartı | Eldiven |
|---|---|---|
| Kontrolcü | ESP32-C3 SuperMini | ESP32-C3 SuperMini |
| Sensör | MPU6050 (alt yüzde) | MPU6050 |
| Diğer | 4 × AO3400A + B5819W, pil bölücü (GPIO1), ARM jumper (GPIO7) | SSD1306 OLED, ARM (GPIO3), DURDUR (GPIO7), pot (GPIO1) |
| Kart | ~20,5 × 41 mm, prototip | 56 × 44 mm |

Şemalar `hardware/*/` içinde (`*.pdf`), üretim çıktıları `hardware/*/cikti/`. Ayrıntı ve bilinmeyenler: [hardware/README.md](../hardware/README.md).
