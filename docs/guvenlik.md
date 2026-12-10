# Güvenlik

Gerçek drone'un pervaneleri yüzü ve parmakları kesebilir, LiPo pil yanlış kullanılırsa yanabilir. Bu proje acemi biri tarafından, öğrenmek için yapılıyor: kurallar bu yüzden sıkı.

## Pervaneler ve uçuş

- Kart, motor ya da yazılım üzerinde çalışırken **pervaneleri sök.** Motor testleri pervanesiz başlar (`firmware/README.md`).
- ARM jumper'ı (drone'da GPIO7) takılı değilken drone motor çalıştırmaz. Üzerinde çalışırken jumper'ı çıkar.
- İlk uçuşlar bağlı (ip ya da tek eksenli düzenek), sonra boş ve yumuşak zeminli odada, 30-50 cm yükseklikte.
- İnsanlardan, hayvanlardan ve yüzden uzak uçur. Koruyucu gözlük tak.

## Yazılımdaki korumalar

| Koruma | Sanal drone (`app/`) | Gerçek drone (`firmware/`) |
|---|---|---|
| ARM olmadan motor yok | Var | Var (drone ayrıca jumper ister) |
| ARM için gaz 0 olmalı | Var | Var (drone da kontrol eder) |
| Veri kesilince | 0,3 sn düzle, 1 sn motorları kes | 0,3 sn motorları kes |
| Bağlantı dönünce kendiliğinden ARM | Yok | Yok |
| Durdurduktan sonra hareketle ARM | Kapanır, düğmeyle açılır | Kapanır, düğmeyle açılır |
| Acil durdurma | DURDUR, sallama, sayfayı kapatma | DURDUR, sallama, jumper, eldiveni kapatma |
| Devrilme (açı > 60°) | — | Motorlar kesilir |
| Sensör hatası | Veri gelmezse failsafe | ARM'da sensör okunamazsa motorlar kesilir |
| Yabancı / eski mesaj | Sıra numarası | Anahtar + sürüm + sıra numarası, drone ilk eldivene kilitlenir |

Gerçek drone sütunu bilgisayardaki mantık testinden geçti, **donanımda denenmedi.**

ESP-NOW mesajları şifresiz. Yakındaki biri aynı biçimde mesaj yollayabilir. Drone yalnızca ilk eşleştiği eldivenin MAC adresini dinler, ama MAC taklit edilebilir. Bu bir öğrenme projesi için kabul edildi; halka açık alanda uçurulacaksa ESP-NOW şifrelemesi (PMK/LMK) açılmalı.

## LiPo pil

- Şarjı drone **dışında**, korumalı (DW01 + 8205) TP4056 ile yap. Şarj akımı pil kapasitesinin yarısını geçmesin: Rprog 2,4 kΩ ≈ 500 mA, 4 kΩ ≈ 300 mA.
- Şarj ederken ve yüksek akımlı testlerde pili gözetimsiz bırakma. Yanmaz bir yüzeyde çalış.
- Şişen, ısınan, ezilen pili kullanma.
- 3,0 V'un altına boşaltma. Uçuşta eldiven 3,3 V altında uyarır. Bu eşik yük altında ölçülüp yeniden ayarlanacak.
- Pil kutuplarını ters bağlama. Kartta ters kutup koruması yok.

## Ölçüm yaparken

- Multimetre akım konumundayken (10 A girişi) uçlarını **doğrudan pil uçlarına dokundurma**: bu kısa devredir. Akım ölçümü her zaman motorla seri yapılır.
- Tam gaz akım testini birkaç saniye tut, motor ve kablolar ısınır.
