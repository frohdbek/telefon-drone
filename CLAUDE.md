# Proje özeti: ESP32 drone + eldiven kumanda

Kullanıcı Türkçe konuşuyor, elektronikte acemi. Kısa, adım adım ve öğretici anlat. Kodu açıklarken "neden" kısmını da yaz.

## Amaç
Ucuz katlanır bir drone ("Tracker HD Camera") vardır. Gövde, kollar, motorlar, pervaneler, pil ve anahtar kalacak. Ana kart yerine kendi ESP32-C3 tabanlı kartı yapılacak. Kontrol, koldaki eldiven/telefon eğimiyle yapılacak. Hedef: CV için gösterilebilir proje (kamera ve makine öğrenmesi kapsam dışı).

## Orijinal drone (bilinenler)
- Ana kart: Panchip PAN159CY (2.4 GHz GFSK, Wi-Fi değil), IMU, barometre, 4 motor MOSFET'i, 2 adet 0.01 Ω şant.
- Mavi kart: Marvell 88W8801 Wi-Fi + kamera. Ağ yayınlamıyor, düzeltmek gerekmiyor. Yeni tasarımda çıkarılacak (ağırlık kazancı).
- Pil: 1S LiPo. Boşta 3.7 V, yük altında 3.35 V (voltaj çökmesi, yaşlı pil olabilir). VDD ölçümü 2.76 V.
- Motor doğrudan pile bağlanınca dönüyor.

## Karar verilen tasarım
- Kontrolcü: ESP32-C3 SuperMini (drone) + bir tane daha (eldiven). Haberleşme: ESP-NOW.
- Sensör: MPU6050 (GY-521), I2C 0x68. Yükseklik için ileride BMP280.
- Motor sürücü (4 kanal): AO3400A logic-level N-MOSFET. Gate: GPIO -> 100 Ω -> gate, gate -> GND 100 kΩ. Motora paralel ters 1N5819 diyot (flyback). PWM 20 kHz (ESP32 LEDC).
- Güç: pil -> motor (+); motor (-) -> MOSFET drain; source -> pil (-). Tüm GND ortak. ESP32'ye pil 3V3 pinine DEĞİL, 5V pinine (veya düşük dropout 3.3 V regülatör: ME6211/AP2112K) bağlanır. AMS1117 kullanma (dropout yüksek).
- Şarj: korumalı (DW01+8205) TP4056 Type-C, drone üzerinde değil dışarıda. Rprog ile akım pil kapasitesinin yarısını geçmesin (2.4 kΩ ~500 mA, 4 kΩ ~300 mA). Pil B+/B- uçlarına bağlanır.
- Pin planı (SuperMini pinoutunu doğrula): motor PWM GPIO 0,6,3,10 (M1-M4). Pil ölçümü GPIO1 (100k/100k bölücü, ADC; okunan x2). ARM jumper GPIO7 (takılı=LOW, yoksa motor yok). I2C SDA GPIO4, SCL GPIO5. Kaçın: GPIO 2,8,9 (strapping), 20,21 (UART). Eldiven: ARM GPIO3, DURDUR GPIO7, gaz potu GPIO1, OLED SSD1306 0x3C aynı I2C hattında.
- Güvenlik: ARM düğmesi, ~300 ms paket gelmezse motorları kes (failsafe).
- PID: önce tek eksenli düzenekte P, sonra D, en son küçük I. Döngü >= 500 Hz, MPU6050 DLPF açık. Hazır ESP-Drone yazılımının varsayılanları iyi başlangıç.

## Ölçülmesi gerekenler (henüz yapılmadı)
- Tek motorun tam gaz akımı (multimetre 10A girişi, seri, birkaç saniye, pervaneli/pervanesiz).
- Toplam ağırlık (eski kartlar vs yeni parçalar) ve motor itkisi (itki/ağırlık oranı ~2:1 idi, ağırlık artmamalı).
- Pil mAh ve konnektör tipi, motor boyutları (yedek almak için).

## Alınacak parça listesi (özet)
ESP32-C3 SuperMini x2, MPU6050 x3, AO3400A x6 + SOT-23 adaptör, 1N5819 x8 (breadboard için) + B5819W SOD-123 x6 (drone PCB için), direnç/kondansatör setleri, TP4056 Type-C korumalı x2, pil konnektörü, yedek 1S LiPo, breadboard, delikli plaket, ince silikon kablo, header, lehim malzemesi, butonlar, 10 kΩ potansiyometre, yedek motor/pervane. Kargo masrafı için tek/iki sitede topla (Gorsu Elektronik, Motorobit, Robotistan, Direnc.net denendi; SuperMini ve AO3400 stoğu doğrulanmadı).

## Yazılım planı (telefon -> PC prototipi, donanımsız)
**Biten hedef:** telefonla sanal drone'u kontrol eden, kopmalara dayanıklı prototip.

**Şu anki hedef:** 4 kontrolün hepsi sadece telefon hareketiyle + tarayıcıda 3D pist. ARM ve failsafe kuralları aynen kalır, ekrandaki yedek düğmeler kalır. Her parça gerçek telefonla denenmeden sonrakine geçme. PID optimizasyonu ve parça listesi beklemede.
- A. TAMAM (gerçek telefonla denendi, yön kayması yok denecek kadar az): yaw = telefonu yatayda çevirme, ARM anındaki yön sıfır. Sapma dönüş HIZI verir (10° ölü bölge, 45°'de 90°/sn), çünkü drone'u döndürmek için ekrana sırt dönmek gerekmesin.
- B. TAMAM (gerçek telefonla denendi, 10 cm hızlı hareket yetiyor): gaz = eli hızlı yukarı/aşağı çekince %5 kademe, değer kilitli kalır. Tanıma telefonda (`hareket.js`, eşikler başında), çünkü Wi-Fi takılınca sunucu hareketi kaçırırdı. Sunucu her hareketi kaydeder.
- C. TAMAM (2026-12-10 kullanıcı telefonda denedi, sorun bildirmedi): ARM = telefonu eğ, 2 sn düz tut (sunucuda; titremeyen yani masadaki telefon sayılmaz). Gerçek telefonda çalıştı ama durdurduktan sonra kendiliğinden yeniden ARM oluyordu; artık her durmada "Hareketle ARM" kapanıyor, telefondaki düğmeyle açılıyor (2026-12-10 telefonla denendi). Acil durdurma = sertçe sallama (`hareket.js`; 1 sn'de 5 ters yönlü 15 m/s² darbe), gerçek telefonda tek cihaz modunda (`app/`) çalıştı.
- D+E. TAMAM (gerçek telefonla sürüldü): `drone.html` artık pist (adres yine `/drone`). Fizik, 8 kapı, sayaç ve süre `ucus.js` içinde. Eğim = hedef açı; gaz = tırmanma hızı (%50 asılı kalır), gerçek itki değil. Her ARM turu baştan başlatır. Kapıya çarpma yok.
- F. TAMAM (gerçek telefonla sürüldü, kamera izlemesi çalıştı; öne eğince gaz düşüyordu, `elYuksekligi` düzeltmesi telefonla henüz denenmedi): ikinci gaz modu, telefonun yüksekliği (ARM anı = %0, 60 cm yukarı = %100). Konum Chrome WebXR/ARCore ile kameradan gelir (`telefon.html` `kamerayiAc`, `hareket.js` `YukseklikGazi`). Önce ivmeden hesap denendi ve bırakıldı: gerçek telefonda 1,5 sn'lik hareketi 94 cm ölçtü. Kamera göremezse gaz sabit kalır.
- Kumanda mantığını değiştirince `py test_kumanda.py` ve `node test_kumanda.js` (iki sürüm aynı kalmalı: `server.py` ve `app/kumanda.js`), hareket tanımayı değiştirince `node test_hareket.js`, pisti değiştirince `node test_ucus.js` çalıştır. `app/` sayfalarını değiştirince görünmez Edge testleri: `node test_tarayici.mjs` (tek cihaz) ve `node test_iki_cihaz.mjs tr` / `en` (internet ister, gerçek PeerJS sunucusu). Kendi sunucularını açarlar (`test_sunucu.mjs`).

### Canlı uygulama (PROJE_GOREVLERI.md aşama 2)
- YAYINDA (2026-12-10, kullanıcı onayıyla): depo https://github.com/frohdbek/telefon-drone HERKESE AÇIK, uygulama https://frohdbek.github.io/telefon-drone/app/ (Pages, main kökü, `.nojekyll`). main'e her push siteyi günceller. Kişisel bilgiler `CLAUDE.local.md`'de (gitignore); depoya yer, IP, kullanıcı adı yazma. Geçmiş bir kez temizlendi (filter-branch, force push).
- `app/` statik site, sunucusuz çalışır (GitHub Pages için). Ortak kodlar burada: `hareket.js`, `ucus.js`, `kumanda.js` (server.py Kumanda'nın JS kopyası), `pist.js` (3D sahne, `drone.html` de kullanır), `three.module.min.js`.
- `app/index.html` tek cihaz modu: telefon hem kumanda hem ekran. ARM/failsafe telefonda; failsafe ölçüm zamanlayıcısı durursa (sayfa donması) çalışır, sayfa arka plana gidince motor kesilir. Kamera (WebXR) gaz modu bu modda yok, gaz hızlı çekiş + kaydırıcı.
- Durum: görünmez Edge ile sahte sensörle sınandı (ARM, uçuş, yaw, failsafe, düğmeler). Gerçek telefonla (Android, Chrome) denendi: düz tutarak ARM ve sallayarak acil durdurma çalıştı, kullanıcı geri kalanının da iyi çalıştığını söyledi. iPhone izin akışı hiç denenmedi. Aşama 4 (4 harita, ayarlar, kalibrasyon, TR/EN, grafik) 2026-12-10'da gerçek telefonda açıldı, kullanıcı testlerin tamam olduğunu söyledi (ayrıntılı sonuç bildirilmedi).
- Çok oyunculu (2026-12-12): sadece "1 bilgisayar + 2-4 telefon" (bilgisayar sadece ortak ekran, oyuncusu yok; fizik/failsafe orada). Bilgisayarsız sadece-telefon modu İPTAL (kullanıcı: telefondan hem sürüp hem izlemek zor). Adım 1 KOD HAZIR, gerçek telefonla DENENMEDİ: `esles.js` `Oyuncular` (yuva: numara, renk, kendi Alici'si; telefon `sessionStorage` kimliğini PeerJS metadata ile yollar, yeniden bağlanınca kendi drone'una döner; 10 sn dönmeyenin yuvası boşalır; 5. telefona `dolu`). `pist.js` `yalniz:false` + `oyuncuEkle/oyuncuCikar/kareCoklu` (tek kamera hepsini izler, drone'lar içinden geçer). `ekran.html` oyuncu kartları. Telefonda "Oyuncu N · Renk". Bölünmüş ekran (`pist.js` `bolmeDuzeni`, scissor; 2 = yan yana, 3-4 = dörtlü, 3'te boş köşe ortak kamera; her bölmede kendi kamera, kendi ok, kapılar o oyuncuya göre; `ekran.html` "Ekranı böl" kutusu, varsayılan açık; kartlar kendi bölmesinde). Görünmez Edge'de 2 telefonla geçti (`test_iki_cihaz.mjs`; arka sekmede sahte sensör zamanlayıcısı bazen yavaşlayıp telefon 1'i failsafe'e düşürüyor, tekrar çalıştırınca geçiyor: test ortamı sorunu). 3-4 oyunculu bölme ve `dolu` akışı tarayıcıda sınanmadı. Sonraki adım: sıralama, 3-2-1 başlangıç.
- Geliştirme: `py server.py` sonra telefonda `https://<PC IP>:8443/app/`.
- İki cihaz modu (aşama 3): bilgisayarda `app/ekran.html` QR + 6 harfli kod gösterir, telefon `app/?ekran=KOD` ile bağlanır (ya da girişte kodu yazar). PeerJS 1.5.5 genel eşleşme sunucusu (`0.peerjs.com`), yalnızca STUN, TURN kapalı (gizlilik: veri sunucudan geçmesin; bazı ağlarda bağlanamayabilir). Kütüphaneler `app/kutuphane/` (kaynak ve lisans `KAYNAKLAR.md`).
- İki cihazda ARM telefonda (`Kumanda.armEngeli`: bilgisayara bağlı değilken ARM yok). Bilgisayar `Alici` (`app/esles.js`) aynı iki aşamalı failsafe'i uygular; kestiyse telefon "kapalı" diyene kadar yeniden açmaz ve telefona `kilit` yollar. Telefon da bilgisayardan 1 sn haber alamazsa durdurur. Komutlarda sıra numarası var (kanal sırasız). Test: `node test_esles.js`.
- Durum: görünmez Edge'de iki pencereyle gerçek PeerJS sunucusu üzerinden uçtan uca sınandı (eşleşme, ARM, uçuş, donma failsafe'i, telefon gidince kesme, yanlış kod). Gerçek telefonla denendi: telefon bilgisayardan farklı bir internete bağlıyken de (TURN olmadan) sorunsuz çalıştı.

1. TAMAM: `server.py` + `telefon.html`. HTTPS+WebSocket sunucusu, telefon eğimini PC'ye alır. Gerçek telefonla (Samsung S20 FE, Chrome) denendi.
2. TAMAM: Açı sınırı (30°), yumuşatma (0,10 sn), ölü bölge (3°). Ayarlar `server.py` başında. Gerçek telefonla denendi.
3. TAMAM: `drone.html` (Three.js, yerel `three.module.min.js`) sanal drone; telefonda ARM, gaz, yaw. ARM ve failsafe kararı sunucuda. Failsafe iki aşamalı: 300 ms veri yoksa düz dur (gaz aynı), 1 sn yoksa motorları kes (Wi-Fi'da 322 ms'lik takılma ölçüldü). Süreler Wi-Fi prototipi için, ESP-NOW'da yeniden ölçülecek. Gerçek telefonla Wi-Fi üzerinden denendi: 381 ms'lik takılmada uçuş sürdü, Wi-Fi kapanınca ve Chrome arka plana alınınca motorlar 1 sn'de kesildi. En uzun kesintisiz uçuş 87 sn; 100 ms üstü boşluk bu uçuşta 91 kez oldu (nedeni araştırılmadı). Gerçek uçuş fiziği yok, drone yatay gitmez.
4. YAPILMADI (isteğe bağlı): Sanal kumanda (Windows: vJoy+pyvjoy) ile FPV simülatörünü uçurma, ya da komutu UDP ile ESP32'ye yollama.
5. KOD HAZIR: `pid_sim.py`, tek eksenli PID simülasyonu (tkinter, ek paket yok). `PID` sınıfı ileride ESP32'ye taşınacak. `pid_ayarla.py` katsayıları otomatik arar (bulunan: P=2.1 I=2.6 D=0.36; sensör gecikmesi 20 ms ve motor 1.6-2 kat güçlü olunca sallandı). Katsayılar simülasyona özgü, gerçek drone'da yeniden ayarlanmalı.

### Çalıştırma notları
- `python` değil `py` kullan (`python` Microsoft Store kısayoluna gidiyor). Paketler: `py -m pip install aiohttp cryptography`.
- Tercih edilen yol Wi-Fi: telefon ve PC aynı modemde olsun, telefonda `py server.py` açılınca yazan `https://<PC IP>:8443` adresi açılır (gerçek telefonla çalıştı). Telefon hotspot verirken PC'ye ulaşamadı.
- Yedek yol USB. `py server.py` yeterli: sunucu `adb reverse` yönlendirmesini kendisi kurar ve kablo çıkıp takılınca yeniler. Yeniden bağlanma kodu `baglanti.js` içinde (iki sayfa ortak kullanır).
- Telefonda Chrome kullan (Brave sensörü engelliyor), USB ile adres `https://localhost:8443`, PC'de `https://localhost:8443/drone`.

## Firmware (aşama 7, `firmware/`)
PlatformIO 6.2 kurulu (`py -m platformio`), platform espressif32@6.9.0, kart esp32-c3-devkitm-1. `firmware/drone` ve `firmware/eldiven` derleniyor; DONANIMDA HİÇ DENENMEDİ (pin, eksen yönü, PWM, OLED, ESP-NOW). Mantık `firmware/ortak/` içinde (Arduino'suz): `paket.h` mesajlar (anahtar+sürüm+sıra), `drone_mantik.h` PID/karıştırıcı/ARM-failsafe (300 ms, kendiliğinden yeniden ARM yok, 60° devrilme, jumper), `kumanda.h` eldiven kuralları (`app/kumanda.js` + `app/hareket.js` eşikleriyle aynı; birini değiştirirsen ötekine bak). `ortak/` değişince `firmware/test` içinde `g++ -std=c++17 -O1 -I../ortak test_mantik.cpp -o test_mantik && ./test_mantik` (bilgisayarda g++ var). Eldiven yayın (broadcast) yollar, drone ilk gelen eldivene kilitlenir. İlk deneme sırası `firmware/README.md`.

## Belgeler (aşama 8, `docs/`)
`kullanim-senaryolari.md` (6 senaryo, durum satırları, ölçülenler, yapılacak testler tablosu), `guvenlik.md`, `mimari.md`, `kurulum.md`, `hardware/README.md` (varsayımlar), `firmware/README.md`. Grafikler `node docs/grafik_uret.js` ile app/ kodundan üretilir (`docs/img/*.svg`); ekran görüntüleri test betiklerinden (2026-12-10). KiCad çıktıları `hardware/*/cikti/` (BOM, Gerber, yerleşim, 3D görsel); drone Gerber'ı üretime uygun değil. Gerçek sonuç gelince "Durum" satırlarını ve tabloları güncelle, sınanmamışı sonuç gibi yazma.

## Sonraki donanım sırası
Breadboard: ESP32 + MPU6050 okuma -> tek MOSFET+motor PWM -> 4 motor -> ESP-NOW eldiven -> plaket -> drone'a montaj -> bağlı/tezgâh testi -> serbest uçuş. KiCad ile şematik/PCB (ERC/DRC çalıştır, AI çıktısını elle doğrula). KiCad 10 kurulu (`C:\Program Files\KiCad\10.0\bin\kicad-cli.exe`). Şemalar `hardware/drone_karti` ve `hardware/eldiven` içinde, `py hardware/sema_uret.py` ile üretilir (elle düzenleme yerine betiği değiştir, sonra ERC + PDF). ERC 0 hata, netlist pin pin kontrol edildi, kullanıcı henüz elle doğrulamadı. Tüm parçalara footprint atandı (drone'da 0805 SMD). SuperMini footprint'i projeye özel (`telefon_drone.pretty`): sıralar arası 15,24 mm ve kart 22,5x18 mm bir satıcı bilgisi, kumpasla doğrulanacak. Eldivende pil konnektörü JST-PH 2.0 varsayıldı (ölçülecek). OLED pin sırası (GND-VCC) modülde doğrulanacak. PCB yerleşimi `hardware/pcb_uret.py <proje>` ile (KiCad'in python.exe'si; .kicad_pcb üzerine yazar). Yollar `hardware/yol_ciz.py <proje>` ile Freerouting 2.6.0 CLI'dan (`%LOCALAPPDATA%\freerouting\cli`, sağlama toplamı doğrulandı; kullanıcı kurulumu onayladı). Önce pcb_uret, sonra yol_ciz. KiCad 10 Python'u bakır alan/kural bölgesi eklerken, alan doldururken ve yollu kartı değiştirirken çöküyor: alanlar dosyaya metin olarak yazılır, kicad-cli ile doldurulur. Eldiven: DRC 0 hata, 0 bağlantısız. Drone: GND alt yüzde bakır alan, anten altı (SuperMini'nin USB'nin ters ucu) bakırsız, güç yolları 0,5 mm (0,8 sığmadı); 1 bağlantı açık (ARM_SW: SW2 -> U1 GPIO7), KiCad'de elle çizilecek; 2 termal kol uyarısı. Kanallar PWM pininin tarafına göre yerleşti: M1/M3 solda, M2/M4 sağda. Eldiven 56x44 mm, DRC'de yalnızca çizilmemiş bağlantılar. Drone kartı PROTOTİP: orijinal kart ~20,5x41 mm (25 kuruş çapıyla ölçüldü), vida delikleri ve motor kablosu yönü bilinmiyor. Sığması için diyotlar B5819W (SOD-123), C1 SMD, pil/anahtar/motor kabloları karta lehimli pedler, MPU6050 başlığı ve ARM jumper'ı (SMD) alt yüzde. Drone DRC'de bilinçli kalanlar: U2 pinleri U1 alanında (MPU6050 SuperMini'nin altında, başlık uçları kısa kesilmeli), baskı yazısı çakışmaları. Masaüstündeki eski `drone_semalari` kopyası artık eski. Gerçekçi süre: günde 1-2 saatle 1,5-3 ay; 1 haftada ancak tezgâh demosu ve KiCad şematiği.

## Önemli kurallar
- CV'ye sadece gerçekten yapılanı yaz.
- Yüksek akımlı testlerde pili gözetimsiz bırakma, şişen/ısınan pili kullanma.
- Multimetreyi akım konumunda doğrudan pil uçlarına dokundurma.
