# Kullanım senaryoları

> **Bu bir plan ve simülasyon belgesidir.** Gerçek drone henüz uçmadı: kart çizildi, firmware derleniyor ama donanımda denenmedi. Her senaryoda "Durum" satırı neyin, neyle sınandığını söyler. Sınanmamış davranış "beklenen" olarak yazıldı, sonuç gibi sunulmadı.

Projenin iki katmanı var:

- **Sanal drone (çalışıyor):** `app/`, telefonla tarayıcıda uçan 3D drone. Kurallar `app/kumanda.js` içinde.
- **Gerçek drone (tasarım aşamasında):** `firmware/`, eldiven + ESP32-C3 drone. Aynı kurallar C++'a çevrildi (`firmware/ortak/`).

Kurallar iki katmanda da aynı olduğu için sanal drone'daki denemeler gerçek drone'un kumanda mantığını da sınamış olur. Sınanmayan kısım donanımdır: sensör, motorlar, radyo.

## Senaryo özeti

| # | Senaryo | Sanal drone | Gerçek drone |
|---|---|---|---|
| 1 | İlk kurulum ve kalibrasyon | Gerçek telefonda denendi | Planlandı |
| 2 | Kapalı alanda yavaş uçuş | Gerçek telefonda uçuldu | Planlandı (önce bağlı tezgâh testi) |
| 3 | Bağlantı kopması (failsafe) | Gerçek telefonda + otomatik testte | Mantık testi geçti, donanımda denenmedi |
| 4 | Pil düşük voltajı | Yok (sanal pil yok) | Planlandı, eşik ölçülecek |
| 5 | Acil durdurma | Gerçek telefonda denendi | Mantık testi geçti, donanımda denenmedi |
| 6 | Eldivenden / telefondan gaz verme | Gerçek telefonda denendi | Mantık testi geçti, donanımda denenmedi |

---

## 1. İlk kurulum ve kalibrasyon

**Amaç:** Kumandanın "düz" konumu ve sensör sıfırı doğru olsun. Yoksa drone hiç dokunmadan bir yöne kayar.

**Adımlar (sanal):**
1. Telefonda Chrome ile uygulamayı aç (iPhone'da sensör izni istenir).
2. Ayarlar → Kalibrasyon: telefonu rahat tuttuğun "düz" konumda tut, **Kalibre et**'e bas. Bu konum 0° sayılır.
3. İstersen ölü bölge (küçük eğimlerin yok sayılması) ve gaz kademesini ayarla. Ayarlar yalnızca motorlar kapalıyken değişir.

**Adımlar (gerçek):**
1. Drone'u düz bir zemine koy, pili tak. Açılışta jiroskop ~2 sn ölçülür. Drone kıpırdarsa ölçüm baştan başlar ve bu sürede ARM kabul edilmez (`KALIBRASYON` nedeni).
2. Eldiveni elde değil, masada açık tut: jiroskop sıfırı ölçülür (yaw kaymasın diye).
3. Seri ekranda (`py -m platformio device monitor`) eksen yönlerini kontrol et: drone'un burnu aşağı → `pitch` artmalı, sağ taraf aşağı → `roll` artmalı. Ters çıkarsa `EKSEN_X/Y/Z` işaretleri değiştirilir.

**Beklenen davranış:** Düz tutulan kumanda 0° verir. Ölü bölge (3°) içindeki el titremesi komuta yansımaz.

**Güvenlik önlemi:** Kalibrasyon bitmeden ARM yok. Eldiven açılışta kıpırdatılırsa yaw sıfırı kayar; o zaman eldiven yeniden başlatılmalı. Bu kısım eldivende henüz kendini tekrarlamıyor, drone'daki gibi kontrol eklenebilir.

**Durum:** Sanal kalibrasyon ekranı gerçek telefonda açıldı (2026-12-10). Drone/eldiven kalibrasyonu donanımda denenmedi.

---

## 2. Kapalı alanda yavaş uçuş

**Amaç:** Dar alanda, düşük hızda, kontrolü kaybetmeden uçmak. İlk gerçek uçuşlar da böyle olacak.

**Adımlar (sanal):** Harita olarak **Kapalı salon**'u seç. Telefonu eğ, 2 sn düz tut (ARM). Eli hızlıca yukarı çekerek gazı %5'er artır; %50 civarında drone asılı kalır. Küçük eğimlerle kapılardan geç.

**Adımlar (gerçek, sırayla):**
1. **Pervanesiz** tezgâh testi: ARM, düşük gaz; dört motor dönüyor mu? Drone'u elle eğince alçalan taraftaki motorlar hızlanıyor mu? (`firmware/README.md`)
2. **Bağlı test:** pervaneli, drone ip ya da tek eksenli düzenekte bağlı. Önce yalnızca P, sonra D, en son küçük I (CLAUDE.md PID sırası).
3. **Serbest uçuş:** boş, yumuşak zeminli oda; insanlardan ve yüzlerden uzak; yerden 30-50 cm.

**Beklenen davranış:** Komut en fazla 30° eğim ister; eğim hedef açıdır, bırakınca drone düzlenir. Simülasyonda açı kontrolü 20°'lik isteğe ~250 ms'de %90 ulaşıyor, en fazla 24,4°'ye taşıyor (aşağıdaki grafik).

**Güvenlik önlemi:** Koruyucu gözlük, ARM jumper'ı elde tutulacak kadar erişilebilir, ilk denemelerde pervane koruması. Açı 60°'yi geçerse (devrilme) drone motorları kendisi keser.

**Durum:** Sanal pistte gerçek telefonla uçuldu (pist ve 4 harita, 2026-12-10). Gerçek drone uçmadı.

---

## 3. Bağlantı kopması (failsafe)

**Amaç:** Kumanda ile bağlantı koparsa drone kontrolsüz kalmasın, ama kısa bir takılma da drone'u düşürmesin.

**Kurallar:**

| Katman | Kısa kopma | Uzun kopma | Bağlantı dönünce |
|---|---|---|---|
| Sanal (Wi-Fi/WebRTC) | 0,3 sn: drone düzlenir, gaz aynı kalır | 1 sn: motorlar kesilir | Kendiliğinden ARM olmaz |
| Gerçek (ESP-NOW) | — | 0,3 sn: motorlar kesilir | Kendiliğinden ARM olmaz: eldiven önce "kapalı" yollamalı |

Neden farklı: Wi-Fi'da 322-381 ms'lik takılmalar ölçüldü (bkz. "Ölçülenler" bölümü), bu yüzden sanal drone'da önce düzleme var. ESP-NOW'un takılma süresi henüz ölçülmedi. Gerçek drone'da şimdilik CLAUDE.md'deki 300 ms kuralı uygulanıyor; ölçümden sonra gözden geçirilecek.

**Adımlar (denemek için):** ARM yap, gaz ver; sonra telefonda Wi-Fi'ı kapat ya da Chrome'u arka plana al (sanal); eldivenin gücünü kes (gerçek).

**Beklenen davranış:** Aşağıdaki grafik telefonda çalışan kodun kendisinden üretildi (`app/kumanda.js`, sahte zamanla, `node docs/grafik_uret.js`):

![İki aşamalı failsafe](img/failsafe.svg)

- 250 ms kesinti: hiçbir şey değişmez.
- 600 ms kesinti: 0,3 sn'de pitch komutu 0'a iner (drone düzlenir), gaz %50'de kalır. Veri dönünce eğim 0'dan yumuşakça geri gelir.
- 1500 ms kesinti: 1 sn'de ARM kapanır, gaz 0'a iner. Veri dönse de ARM kapalı kalır.

**Güvenlik önlemi:** Yeniden ARM için bilinçli bir hareket gerekir (düğme ya da kapat-aç). İki cihaz modunda bilgisayar da aynı kuralı uygular. Telefon da bilgisayardan 1 sn haber alamazsa kendini durdurur.

**Durum:**
- Gerçek telefonla (Wi-Fi, sunucu modu): 381 ms'lik takılmada uçuş sürdü. Wi-Fi kapanınca ve Chrome arka plana alınınca motorlar 1 sn'de kesildi.
- Otomatik test (görünmez Edge, iki pencere, gerçek PeerJS sunucusu): telefon sekmesi kapanınca motorlar 1 sn içinde kesildi (`node test_iki_cihaz.mjs`, 2026-12-10 GEÇTİ).
- Gerçek drone: kural `firmware/ortak/drone_mantik.h` içinde, bilgisayardaki testi geçti (`firmware/test/test_mantik.cpp`). Donanımda denenmedi.

---

## 4. Pil düşük voltajı

**Amaç:** 1S LiPo'yu aşırı boşaltmamak (pil bozulur, şişebilir) ve drone havadayken uyarmak.

**Bilinen:** Projedeki pil boşta 3,7 V, motorlar çalışırken 3,35 V'a düşüyor. Bu düşüş yaşlı pil işareti olabilir.

**Adımlar (gerçek):** Drone pil voltajını GPIO1'deki 100k/100k bölücüden ölçer (okunan ×2) ve saniyede 10 kez eldivene yollar. Eldivenin OLED'i voltajı gösterir; 3,3 V altında "PIL DUSUK: indir" yazar.

**Beklenen davranış:** Uyarı çıkar, motorlar **kesilmez**. Neden: havada motor kesmek drone'u düşürür. İnişi pilot yapar.

**Güvenlik önlemi:**
- Uçuştan sonra pil 3,0 V'un altına indirilmemeli. Şarj korumalı TP4056 ile drone dışında, gözetim altında yapılır.
- Şişen ya da ısınan pil kullanılmaz.
- Motorlar çalışırken voltaj çöktüğü için uyarı eşiği (3,3 V) yük altındaki ölçümle yeniden belirlenmeli; yoksa uyarı hep yanıp söner.

**Durum:** Sanal drone'da pil modeli yok. Gerçek drone'da ölçüm kodu yazıldı, eşik ölçülmedi, donanımda denenmedi. ADC doğruluğu (ESP32-C3 kalibrasyonlu `analogReadMilliVolts`) multimetreyle karşılaştırılacak.

---

## 5. Acil durdurma

**Amaç:** Bir şey ters gidince motorları en hızlı yoldan durdurmak.

**Yollar:**

| Yol | Sanal | Gerçek |
|---|---|---|
| Ekrandaki / eldivendeki DURDUR düğmesi | Var | Var (GPIO7) |
| Sertçe sallamak: 1 sn'de 5 ters yönlü, 15 m/s² üstü darbe | Var | Var |
| ARM jumper'ını çekmek | — | Var: drone'da, motorlar hemen kesilir |
| Kumandayı kapatmak | 1 sn | 0,3 sn (failsafe) |

**Beklenen davranış:** Motorlar kesilir, gaz 0'a iner. Durdurduktan sonra "hareketle ARM" kapanır: elde evirip çevirmek motorları yanlışlıkla yeniden açmasın. Yeniden ARM yalnızca düğmeyle olur.

**Güvenlik önlemi:** Gaz hareketi de sert olabilir ama 1-3 darbede biter; sallama 5 ters darbe ister, bu yüzden gaz hareketi acil durdurma sanılmaz. Ters durum da sınandı: aynı yöne darbeler ve yavaş darbeler sallama sayılmıyor.

**Durum:**
- Gerçek telefonda sallayarak durdurma çalıştı (tek cihaz modu).
- DURDUR düğmesinde bir hata bulundu ve düzeltildi: kare gecikince eski ARM bilgisi okunuyordu ve durdurma boşa gidebiliyordu (commit 4593b57). Düzeltmeden sonra otomatik testler geçti.
- Eldivendeki sallama tanıma aynı eşiklerle `firmware/ortak/kumanda.h` içinde, bilgisayar testinden geçti. Donanımda denenmedi.

---

## 6. Eldivenden / telefondan gaz verme

**Amaç:** Elde ayrı bir kol ya da düğme olmadan gazı ayarlamak.

**Yollar:**
1. **Hızlı çekiş (varsayılan):** Eli hızlıca ~10 cm yukarı çek → gaz +%5, aşağı → −%5. Gaz değeri kilitli kalır (el bıraksa da değişmez).
   - Hareket tanıma kumandanın kendisinde çalışır. Neden: hareket 0,2 sn sürüyor, bağlantı takılsa hareketin yarısı kaçardı.
   - Ekrana dokunma da büyük ivme yapar ama hız kazandırmaz, bu yüzden elenir.
   - Hareketten sonra el geri dönerken oluşan ters ivme 0,8 sn sayılmaz.
2. **Telefon yüksekliği (yalnızca sanal, sunucu modu):** Kamera (WebXR/ARCore) telefonun yüksekliğini ölçer. ARM anı %0, 60 cm yukarı %100. Kamera göremezse gaz sabit kalır.
3. **Potansiyometre (yalnızca eldiven, isteğe bağlı):** `POT_VAR = true` ile GPIO1'deki pot gazı doğrudan verir.

**Beklenen davranış:** %50 gazda sanal drone asılı kalır. ARM için gaz 0 olmalı; durdurunca gaz 0'a döner.

**Güvenlik önlemi:** ARM yokken gaz komutu her zaman 0 yollanır. Drone da gaz 0 değilken ARM'ı reddeder (`GAZ_SIFIR_DEGIL`).

**Durum:**
- Hızlı çekiş gerçek telefonda denendi: 10 cm hızlı hareket yetiyor.
- Kamera modu gerçek telefonda sürüldü. Öne eğince gazın düşmesi düzeltildi; bu düzeltme (`elYuksekligi`) telefonla henüz denenmedi.
- Eldiven sürümü bilgisayar testinden geçti (hızlı çekiş +1, kısa darbe sayılmaz). Donanımda denenmedi.

---

## Simülasyon kayıtları

Hepsi 2026-12-10 tarihli; kaynakları yanlarında.

| Kayıt | Kaynak | Ne gösteriyor |
|---|---|---|
| [failsafe.svg](img/failsafe.svg) | `node docs/grafik_uret.js` (app/kumanda.js) | İki aşamalı failsafe, senaryo 3 |
| [pid_adim.svg](img/pid_adim.svg) | `node docs/grafik_uret.js` (app/pid.js) | Açı kontrolünün 20° isteğe cevabı |
| [tek_cihaz_test.png](img/tek_cihaz_test.png) | `node test_tarayici.mjs`, görünmez Edge, sahte sensör (tarayıcı İngilizce) | Tek cihaz modu, DURDUR'dan sonra |
| [iki_cihaz_test.png](img/iki_cihaz_test.png) | `node test_iki_cihaz.mjs tr`, gerçek PeerJS sunucusu | Telefon ayrılınca bilgisayar ekranı: motorlar kesildi, kod yeniden gösteriliyor |

![Açı kontrolü adım cevabı](img/pid_adim.svg)

PID katsayıları (P=2,1, I=2,6, D=0,36) `pid_ayarla.py`'nin simülasyonda bulduğu değerler. Simülasyonda sensör gecikmesi 20 ms'ye çıkınca ve motor 1,6-2 kat güçlü olunca sistem salladı. Gerçek drone'da yeniden ayarlanacak.

<p float="left">
<img src="img/tek_cihaz_test.png" width="260" alt="Tek cihaz modu ekran görüntüsü">
<img src="img/iki_cihaz_test.png" width="480" alt="İki cihaz modu bilgisayar ekranı">
</p>

## Ölçülenler (prototip, Wi-Fi)

| Ölçüm | Değer | Nasıl |
|---|---|---|
| Wi-Fi'da en uzun takılma (uçuş sürdü) | 381 ms | Gerçek telefon, sunucu modu |
| Failsafe ayarına temel olan takılma | 322 ms | Gerçek telefon, Wi-Fi |
| En uzun kesintisiz uçuş | 87 sn | Gerçek telefon; bu uçuşta 100 ms üstü boşluk 91 kez (nedeni araştırılmadı) |
| Motorların kesilmesi (Wi-Fi kapandı / Chrome arka planda) | 1 sn içinde | Gerçek telefon |

## Yapılacak testler (gerçek drone)

Bunların hiçbiri henüz yapılmadı.

| Test | Nasıl | Neden önemli | Sonuç |
|---|---|---|---|
| Tek motorun tam gaz akımı | Multimetre 10 A girişi, seri, birkaç saniye; pervaneli ve pervanesiz | Karttaki 0,5 mm güç yolları ~1,5 A varsayıyor; MOSFET ve pil seçimi | ölçülmedi |
| Toplam ağırlık | Mutfak terazisi: eski kartlar vs yeni kart | İtki/ağırlık ~2:1 idi, ağırlık artmamalı | ölçülmedi |
| İtki/ağırlık oranı | Drone terazide ters bağlı, tam gaz | 2:1'in altı kontrolü zorlaştırır | ölçülmedi |
| Yük altında pil voltajı | Motorlar çalışırken seri ekrandan `pil` değeri + multimetre | Düşük pil eşiği, ADC doğruluğu | ölçülmedi |
| ESP-NOW takılma süreleri | Drone'da gelen paketlerin aralığını kaydet | 300 ms failsafe eşiği doğru mu | ölçülmedi |
| Failsafe gecikmesi | Eldiveni kapat, motorların durma süresini ölç (pervanesiz) | 0,3 sn içinde durmalı | ölçülmedi |
| Döngü hızı | `micros()` ile döngü süresi | ≥500 Hz hedefi | ölçülmedi |
| Uçuş süresi | Asılı kalma, uyarıya kadar | Pil kapasitesi, ağırlık | ölçülmedi |
| Pil kapasitesi ve konnektör | Etiket / ölçüm | Yedek pil, kart pedleri | ölçülmedi |
