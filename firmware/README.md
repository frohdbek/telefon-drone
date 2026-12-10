# Firmware (ESP32-C3)

İki program var, ikisi de PlatformIO + Arduino:

| Klasör | Kart | Görevi |
|---|---|---|
| `drone/` | drone kartı | MPU6050'den açıyı bulur, PID ile 4 motoru sürer (20 kHz PWM), eldivenden ESP-NOW ile komut alır |
| `eldiven/` | eldiven | el hareketini okur, telefondaki kurallarla komuta çevirir, OLED'de durumu gösterir |
| `ortak/` | ikisi | mesaj biçimi (`paket.h`), drone kararları (`drone_mantik.h`), eldiven kararları (`kumanda.h`) |
| `test/` | bilgisayar | `ortak/` mantığının testleri, ESP32 gerekmez |

## Durum

- Mantık testleri bilgisayarda geçiyor (`test/test_mantik.cpp`).
- İki program derleniyor.
- **Donanımda hiç denenmedi.** Pin numaraları, sensör eksen yönleri, PWM, OLED ve ESP-NOW gerçek kartla doğrulanmalı.
- PID katsayıları simülasyondan geliyor (`pid_sim.py`), gerçek drone'da yeniden ayarlanacak.

## Komutlar

```
cd firmware/drone            (ya da firmware/eldiven)
py -m platformio run                 # derle
py -m platformio run -t upload       # USB-C ile karta yükle
py -m platformio device monitor      # seri ekran (açılar, ARM durumu)
```

Mantık testi (`ortak/` değişince çalıştır):

```
cd firmware/test
g++ -std=c++17 -O1 -I../ortak test_mantik.cpp -o test_mantik && ./test_mantik
```

## Güvenlik kuralları (kodda nerede)

- ARM olmadan motor yok. Drone ARM için ister: jumper takılı (GPIO7 LOW), gaz 0, sensör kalibre: `drone_mantik.h` `Guvenlik::mesaj`.
- 300 ms komut gelmezse motorlar kesilir: `Guvenlik::kontrol`.
- Bağlantı dönünce kendiliğinden ARM olmaz: eldiven önce "kapalı" yollamalı (`kapaliGordu`).
- Açı 60°'yi geçerse motorlar kesilir (devrilme).
- Eldivende acil durdurma: DURDUR düğmesi ya da sertçe sallamak (`kumanda.h` `Sallama`).

## İlk deneme sırası (pervanesiz)

1. Drone'u yükle, seri ekranı aç. Burnu aşağı eğ: `pitch` artmalı. Sağ tarafı aşağı eğ: `roll` artmalı. Ters çıkarsa `drone/src/main.cpp` içindeki `EKSEN_X/Y/Z` işaretlerini değiştir.
2. Eldiveni yükle. Elin sırtını öne eğ: eldivenin seri ekranında `pitch` artmalı.
3. Jumper'sız ARM dene: OLED "ARM jumper yok" demeli, motor dönmemeli.
4. Jumper takılı, pervanesiz: düşük gazda dört motor da dönmeli. Drone'u eğince alçalan taraftaki motorlar hızlanmalı. Hızlanmıyorsa motor sırası ya da karıştırıcı işaretleri yanlış (`drone_mantik.h` `karistir`).
5. Eldiveni kapat: motorlar 0,3 sn içinde durmalı.
