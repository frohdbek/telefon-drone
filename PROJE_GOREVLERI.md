# Proje görevleri: canlı uygulama + donanım + GitHub reposu

Bu dosya Claude Code için talimattır. Önce `CLAUDE.md` dosyasını oku, sonra bunu. Kullanıcı Türkçe konuşuyor ve elektronikte acemi. Her aşamayı küçük parçalara böl, bitirince çalıştırıp test et ve kısaca bildir. Emin olmadığın yerde varsay ve notlara yaz, uydurma sonuç yazma.

## 0. Değişmez kurallar

1. **Commit yazarlığı:** Commit'lerde yalnızca kullanıcının Git kullanıcı adı ve e-postası görünsün.
   - `Co-Authored-By: Claude ...`, `Generated with Claude Code` ve benzeri hiçbir satır ekleme (commit mesajı, PR açıklaması, README, dosya başlıkları dahil).
   - Claude Code'un ekleme ayarını kapat: proje klasöründe `.claude/settings.json` içine `{"attribution": {"commit": "", "pr": ""}}` yaz. Ayarın adı sürüme göre değişmiş olabilir, resmi dokümandan doğrula (`https://code.claude.com/docs`).
   - `git config user.name` ve `user.email` kullanıcının GitHub bilgileri olsun. Bunları bilmiyorsan sor, tahmin etme.
   - Her commit'ten sonra `git log --format='%an <%ae>%n%b'` ile kontrol et: yazar tek kişi, mesajda Claude geçmiyor.
2. **Dürüstlük:** README, belgeler ve CV metinlerinde gerçekte yapılmayanı yapılmış gibi yazma. Gerçek drone uçuşu yapılmadıysa "tasarım ve simülasyon aşamasında" yaz. Test sonucu uydurma, ölçülmediyse "ölçülmedi" yaz.
3. **Gizli dosyalar:** `key.pem`, `cert.pem`, `.env` ve kişisel veriler (adres, IP, Wi-Fi şifreleri) repoya girmesin. `.gitignore` ile dışarıda tut.
4. **Dışarıya bir şey yüklemeden önce sor:** GitHub'da depo oluşturma, push etme, siteyi yayınlama adımlarından önce kullanıcıdan açık onay al.
5. **Güvenlik:** Gerçek drone ile ilgili belgelere ARM, failsafe ve pil güvenliği uyarılarını koy.

## 1. Canlı uygulama (herkes kolayca kullansın)

**Hedef:** Kullanıcılar kurulum yapmadan, bir bağlantıyı açarak telefonla sanal drone'u uçurabilsin.

Seçenekleri değerlendir ve en uygununu seç. Önerim aşağıdaki sırayla:

- **Tek cihaz modu (her zaman çalışsın):** Telefon hem kumanda hem ekran olsun. Pist ve drone telefonun tarayıcısında çalışsın.
- **İki cihaz modu (telefon kumanda, bilgisayar ekran):** Kodu (veya QR kodu) okutarak eşleşme. Sunucu gerektirmeyen bir yol tercih et (örneğin WebRTC ile eşler arası bağlantı). Eşleştirme için küçük bir sinyal sunucusu şart olursa ücretsiz ve gizlilik dostu bir seçenek seç, nedenini yaz.
- **Barındırma:** Statik site (örneğin GitHub Pages). Telefon sensörleri HTTPS ister, GitHub Pages bunu sağlar. Yerel `server.py` çalışma biçimi geliştirici modu olarak kalsın.
- **Gizlilik:** Kullanıcı verisi toplama, çerez ve analiz ekleme. Sensör verisi cihazdan başka yere gitmesin (eşler arası bağlantı hariç) ve bunu README'de açıkça yaz.

**Erişilebilirlik ve kullanım kolaylığı:**
- Telefonda tek dokunuşla başlama, iPhone'da sensör izninin anlaşılır açıklaması (izin reddedilirse ne yapılacağı).
- Türkçe ve İngilizce arayüz.
- Büyük, kontrastlı butonlar, ekran okuyucu etiketleri, renk körlüğüne uygun renkler.
- Kalibrasyon ekranı (telefonu düz tut, yönü sıfırla) ve hassasiyet ayarları (ölü bölge, gaz kademesi).
- Bağlantı koparsa anlaşılır uyarı ve otomatik yeniden bağlanma. Mevcut iki aşamalı failsafe ve ARM kuralları aynen korunsun.
- Zayıf telefonlarda da akıcı çalışsın (düşük grafik modu).

**Haritalar ve grafik:**
- En az 4 farklı harita: eğitim (basit, geniş), kapı yarışı, kapalı alan/engelli parkur, zamana karşı yarış.
- Her haritada kapılar, geçiş sayacı, süre, en iyi süre (cihazda saklanır).
- Gelişmiş ama hafif 3D grafik (örneğin Three.js), gölge, gökyüzü, drone eğimine göre kamera, motor sesi (kapatılabilir).
- Basit ve gerçekçi drone fiziği: eğim hedef açıdır, açı kontrolü PID benzeri bir kontrolcüyle takip edilir (mevcut PID simülasyon dosyasını yeniden kullan, ayrı modül olarak).
- Bilgi paneli: ARM durumu, gaz yüzdesi, bağlantı durumu, pitch/roll, süre.

**Kontroller (hepsi hareketle):** Pitch/roll telefon eğimi, yaw telefonu yatayda çevirme (ARM anında yön sıfır), gaz el hareketiyle kademeli artış/azalış, ARM düz tutma, acil durdurma sallama. Ekranda yedek butonlar kalsın.

## 2. Donanım: KiCad tasarımları

Klasör düzeni: `hardware/drone_karti/` ve `hardware/eldiven/`. Her biri ayrı bir KiCad projesi olsun.

**drone_karti:**
- ESP32-C3 SuperMini, MPU6050 (GY-521 başlığı), 4 kanal motor sürücü (AO3400A, gate'te 100 Ω seri ve 100 kΩ pull-down, motorda 1N5819 flyback diyot), pil konnektörü, ARM anahtarı.
- Güç: pil motorlara doğrudan, ESP32'ye 5V pininden ya da düşük dropout 3.3 V regülatörden. AMS1117 kullanma. Ortak GND.
- Pin planı `CLAUDE.md` içinde. SuperMini pinoutunu doğrula.
- Motor akım yolları kalın iz (en az 1 mm), kart küçük ve hafif.

**eldiven:**
- ESP32-C3 SuperMini, MPU6050, 0.96" SSD1306 OLED (aynı I2C hattı, adres 0x3C), ARM/acil durdurma düğmeleri, isteğe bağlı küçük 1S LiPo ve TP4056 şarj girişi.
- OLED'de görünecekler: ARM durumu, gaz yüzdesi, bağlantı durumu, drone pil voltajı.

**Her iki kart için:**
- Şematik, ERC hatasız. PCB, DRC hatasız.
- Çıktılar: şematik PDF, PCB görselleri (ön/arka, 3D), Gerber dosyaları, BOM (CSV), yerleşim dosyası.
- AI veya otomatik üretimle çizilen her bağlantıyı pin pin elle doğrula. Netlist karşılaştırması yap.
- Henüz ölçülmemiş değerleri (motor akımı, ağırlık) belgede "ölçülecek" olarak işaretle, varsayım kullanılıyorsa belirt.
- KiCad kurulu değilse nasıl kurulacağını ve dosyaları nasıl açacağını README'ye yaz. KiCad komut satırı (`kicad-cli`) varsa ERC/DRC ve dışa aktarma işlemlerini onunla çalıştır.

## 3. Yazılım (firmware)

Klasör: `firmware/drone/` ve `firmware/eldiven/`.
- Drone: MPU6050 okuma, ESP-NOW alıcı, PWM (20 kHz) ile 4 motor, açı kontrolü (PID), ARM, ~300 ms paket gelmezse motor kesme (failsafe), ARM olmadan motor yok, yeniden bağlanınca kendiliğinden ARM olmama.
- Eldiven: MPU6050 okuma, hareket tanıma (eğim, yaw, gaz hareketi, ARM, acil durdurma), ESP-NOW gönderici, OLED bilgi ekranı.
- Başlangıç noktası olarak hazır açık kaynak yazılımlardan (ör. ESP-Drone) fikir alınabilir, lisansa uy ve kaynak göster.
- Derlenebilir olduğunu kontrol et (PlatformIO ya da Arduino CLI). Donanım olmadan test edilemeyen kısımları "donanımda doğrulanmadı" diye işaretle.

## 4. Gerçek hayatta kullanım simülasyonları (belge)

Dosya: `docs/kullanim-senaryolari.md`. Bu bir **plan ve simülasyon** belgesidir, gerçek uçuş sonucu gibi sunma.
- Senaryolar: ilk kurulum ve kalibrasyon, kapalı alanda yavaş uçuş, bağlantı kopması (failsafe), pil düşük voltajı, acil durdurma, eldivenden gaz verme.
- Her senaryo için: amaç, adımlar, beklenen davranış, güvenlik önlemi.
- Sanal pistten alınmış gerçek simülasyon kayıtları (grafik, ekran görüntüsü, süre) varsa ekle ve kaynağını (hangi test, hangi tarih) belirt.
- Gerçek drone testleri henüz yapılmadıysa "yapılacak testler" tablosu hazırla (ölçülecek akım, itki/ağırlık oranı, uçuş süresi).

## 5. GitHub deposu

**Yapı:**
```
README.md            ana tanıtım (Türkçe, İngilizce kısa özet)
LICENSE              kullanıcıya sor (öneri: MIT)
.gitignore           key.pem, cert.pem, .env, __pycache__, KiCad yedekleri
app/                 canlı web uygulaması
server/              yerel geliştirme sunucusu (server.py)
firmware/            drone ve eldiven
hardware/            KiCad projeleri ve üretim çıktıları
docs/                kullanım senaryoları, kurulum, güvenlik, mimari
CONTRIBUTING.md      katkı kuralları
```

**README içeriği:** Projenin amacı, kısa demo (GIF/video/ekran görüntüsü), canlı uygulamanın bağlantısı, nasıl kullanılır (telefon ve bilgisayar adımları), mimari şeması, donanım özeti ve BOM, durum tablosu (çalışıyor / simülasyonda / donanımda test edilmedi), güvenlik uyarıları, lisans.

**Süreç:**
1. Önce yerel Git deposunu kur ve ilk commit'i at (kurallar bölüm 0).
2. Küçük, anlamlı commit'ler at (özellik başına bir commit). Mesajlar Türkçe ya da İngilizce, tutarlı.
3. GitHub'da depo oluşturup push etmeden önce kullanıcıdan onay al ve hangi hesapla yapılacağını sor. `gh` komutu kuruluysa onunla, değilse adım adım yönergeyle ilerle.
4. Yayına almadan önce `git log` ve dosya listesini tarayıp gizli bilgi, Claude ibaresi ve gereksiz büyük dosya olmadığını doğrula.

## 6. Çalışma sırası

1. Git deposu, `.gitignore`, attribution ayarı (bölüm 0 ve 5).
2. Mevcut prototipi `app/` içinde tarayıcı uygulamasına çevir (tek cihaz modu).
3. İki cihaz modu ve eşleşme.
4. Haritalar, grafik, bilgi paneli, erişilebilirlik, dil desteği.
5. Hareketle 4 kontrol ve failsafe testleri (gerçek telefonla).
6. KiCad: eldiven ve drone kartı, ERC/DRC, çıktılar.
7. Firmware.
8. Belgeler ve senaryolar.
9. README, son kontrol, kullanıcı onayıyla yayın.

Her aşama sonunda: neyin çalıştığını, neyin denenmediğini ve sıradaki adımı tek paragrafta yaz.
