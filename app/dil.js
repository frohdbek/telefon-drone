// Türkçe / İngilizce arayüz. Kodda metinler Türkçe yazılır; t() İngilizce seçiliyse
// sözlükten çevirir. Sözlükte olmayan metin Türkçe kalır (eksik çeviri görünür olsun).
// Sayfada çevrilecek öğeler: data-t (içerik), data-t-aria (aria-label), data-t-ph (placeholder).

const SOZLUK = {
  // --- Uzaktan yarış ---
  "Uzaktan yarış": "Remote race",
  "Her biriniz kendi bilgisayarını ve telefonunu kullanır. Biri oda kurar, ötekiler kodu yazar (2-4 kişi).": "Each of you uses your own computer and phone. One creates a room, the others type the code (2-4 players).",
  "Oda kur": "Create room",
  "Yarış kodu": "Race code",
  "Katıl": "Join",
  "Bağlantıyı kopyala": "Copy link",
  "Kopyalandı": "Copied",
  "Odadan çık": "Leave room",
  "Yarışı bitir": "End race",
  "Beklemeden başlat": "Start without waiting",
  "Oda bulunamadı: kod doğru mu, arkadaşının sayfası açık mı?": "Room not found: is the code right, is your friend's page open?",
  "Bağlantı kurulamadı. İki internetten biri doğrudan bağlantıya izin vermiyor olabilir. Yeniden deneniyor...": "Could not connect. One of the two networks may not allow direct connections. Retrying...",
  "Odayla bağlantı koptu, yeniden bağlanılıyor...": "Lost connection to the room, reconnecting...",
  "Oda dolu: en çok 4 kişi yarışabilir.": "The room is full: up to 4 players can race.",
  "Oda aranıyor...": "Looking for the room...",
  "Önce motorları durdur.": "Stop the motors first.",
  "Uzaktan yarışta her bilgisayara bir telefon bağlanır. Fazla telefonun sayfasını kapat, birkaç saniye bekle.": "In a remote race each computer has one phone. Close the page on the extra phone and wait a few seconds.",
  "Kod 5 karakter olmalı.": "The code must be 5 characters.",
  "Rakip bekleniyor: yarış kodunu arkadaşına gönder.": "Waiting for an opponent: send the race code to your friend.",
  "Hazır": "Ready",
  "hazır": "ready",
  "telefon yok": "no phone",
  "sen": "you",
  "Sen": "You",
  "bekliyor": "waiting",
  "Bir bilgisayarda harita farklı: motorları durdurun, olmazsa herkes sayfayı yenilesin.": "One computer has a different map: stop the motors; if that does not help, everyone should reload the page.",
  "Yarış sürüyor": "Race in progress",
  "Telefonunu bağla, sonra ARM yap.": "Connect your phone, then ARM.",
  "Herkes ARM yapınca yarış başlar.": "The race starts when everyone has armed.",
  "Sıralama": "Standings",
  "Sonuç": "Result",
  "Yarışçılar": "Racers",
  "Yarış sürüyor, sıradaki yarışı bekle": "Race in progress, wait for the next one",
  "Hazırsın": "You are ready",
  "KAZANDIN!": "YOU WIN!",
  "KAZANAN": "WINNER",
  "Yeni yarış için durdur, sonra ARM yap": "Stop, then ARM for a new race",
  "Ötekiler bekleniyor": "Waiting for the others",
  "Haritayı odayı kuran seçer.": "The room creator picks the map.",
  'Başlamak için ARM\'a bas': 'Press ARM to start', 'Duyarlılık': 'Sensitivity', 'Kapı sayısı': 'Gates', 'Haritalar': 'Maps', 'Uzunluk': 'Length', 'Rekorun': 'Your best', 'Tur bitti': 'Lap finished', 'Süre bitti': 'Time up', 'Yeni rekor!': 'New record!',
  'Telefonunla katıl': 'Join with your phone', 'Rekor': 'Best', 'boş': 'free',
  'Telefonun kamerasıyla QR kodu okut. En çok 4 kişi, herkes kendi drone\'unu uçurur.': 'Scan the QR code with your phone camera. Up to 4 players, each flies their own drone.',
  'ya da uygulamada <b>Büyük ekran</b> bölümüne bu kodu yaz': 'or type this code under <b>Big screen</b> in the app',
  'Piste dön': 'Back to the track', 'Harita ve telefonlar': 'Map and phones', 'Tam ekran': 'Full screen', 'Katılma kodu': 'Join code',
  'Harita yükleniyor...': 'Loading map...', 'Uçarken harita ve grafik değişmez.': 'Map and graphics are locked while flying.',
  // --- Giriş ---
  'Telefonu eğerek sanal drone\'u uçur. Kurulum yok, hesap yok. Sensör verisi telefonundan dışarı çıkmaz.':
    'Tilt your phone to fly a virtual drone. No install, no account. Sensor data never leaves your phone.',
  '<b>Eğ:</b> drone o yöne gider (en fazla 30°).': '<b>Tilt:</b> the drone moves that way (up to 30°).',
  '<b>Telefonu yatayda çevir:</b> drone döner (başladığın yön sıfırdır).':
    '<b>Turn the phone flat:</b> the drone yaws (your starting heading is zero).',
  '<b>Eli hızlıca yukarı/aşağı çek:</b> gaz kademeyle artar/azalır. %50\'de drone havada asılı kalır.':
    '<b>Flick your hand up/down:</b> throttle steps up/down. At 50% the drone hovers.',
  '<b>ARM (motorları aç):</b> telefonu eğ, sonra 2 sn düz tut. Ya da ARM düğmesi.':
    '<b>ARM (start motors):</b> tilt the phone, then hold it flat for 2 s. Or press ARM.',
  '<b>Acil durdurma:</b> telefonu sertçe salla ya da DURDUR düğmesi.':
    '<b>Emergency stop:</b> shake the phone hard, or press STOP.',
  'UÇ': 'FLY', 'Harita hazırlanıyor...': 'Preparing map...', 'Henüz bitirmedin': 'Not finished yet', 'En iyin': 'Your best',
  'Harita seç: yana kaydır': 'Choose a map: swipe sideways', 'Büyük ekran': 'Big screen', 'Nasıl uçulur': 'How to fly',
  'Tek başına oyna': 'Play solo', 'Menüye dön': 'Back to menu', 'Büyük ekranda oyna': 'Play on a big screen', 'Renk': 'Colour',
  'Pist bilgisayarda görünür, telefonun kumanda olur. 4 kişiye kadar. Bilgisayarda bu adresi aç:':
    'The track shows on the computer and your phone becomes the controller. Up to 4 players. Open this address on the computer:',
  'Sonra ekrandaki QR kodu telefonla okut ya da 5 karakterli kodu yaz:': 'Then scan the QR code on that screen with your phone, or type the 5-character code:',
  '<b>Motorları aç</b> Telefonu eğ, sonra 2 saniye düz tut. Ya da yeşil ARM düğmesine bas.': '<b>Start the motors</b> Tilt the phone, then hold it flat for 2 seconds. Or press the green ARM button.',
  '<b>Yüksel</b> Elini hızlıca yukarı çek, gaz artar. Aşağı çekince azalır. %50\'de drone havada asılı kalır.': '<b>Climb</b> Flick your hand up to add throttle, down to reduce it. At 50% the drone hovers.',
  '<b>İlerle</b> Telefonu gitmek istediğin yöne eğ.': '<b>Move</b> Tilt the phone the way you want to go.',
  '<b>Dön</b> Telefonu yatayda çevir ya da dönüş düğmelerini basılı tut.': '<b>Turn</b> Rotate the phone flat, or hold the turn buttons.',
  '<b>Acil durdur</b> Telefonu sertçe salla ya da DURDUR\'a bas.': '<b>Emergency stop</b> Shake the phone hard, or press STOP.',
  'Sensör verisi telefonundan dışarı çıkmaz. Hesap, reklam ve takip yok.': 'Sensor data never leaves your phone. No accounts, ads or tracking.',
  'menü açık': 'menu is open', 'NİTRO': 'NITRO',
  'Yükleniyor...': 'Loading...', 'Ayarlar': 'Settings', 'Kapat': 'Close',
  'Chrome ya da Safari önerilir. Brave hareket sensörünü engelleyebilir.':
    'Chrome or Safari recommended. Brave may block motion sensors.',
  'Bilgisayar ekranında oyna': 'Play on a computer screen',
  'Bilgisayarda bu adresi aç. Çıkan QR kodu telefonla okut ya da kodu buraya yaz:':
    'Open this address on the computer. Scan the QR code with your phone or type the code here:',
  'Bağlan': 'Connect', 'KOD': 'CODE', 'Bilgisayardaki eşleşme kodu': 'Pairing code from the computer',
  'Bilgisayar ekranına bağlanılacak:': 'Will connect to computer screen:',
  'Kod 5 karakter olmalı (bilgisayar ekranındaki gibi).': 'The code has 5 characters (as shown on the computer).',
  'Sayfa güvenli (https) açılmadı, telefon sensörleri çalışmaz.': 'Page is not secure (https); phone sensors will not work.',
  'Bu tarayıcıda hareket sensörü yok. Telefonda Chrome ya da Safari ile aç.': 'This browser has no motion sensors. Open in Chrome or Safari on a phone.',
  'Hareket sensörü izni verilmedi.': 'Motion sensor permission was not granted.',
  'iPhone: sayfayı yenile, UÇ\'a bas ve çıkan soruda <b>İzin Ver</b> de. Soru çıkmıyorsa Safari\'yi tamamen kapatıp yeniden aç.':
    'iPhone: reload the page, press FLY and choose <b>Allow</b>. If no prompt appears, fully close Safari and reopen it.',
  'Sensör verisi gelmiyor.\nBu cihazda hareket sensörü olmayabilir.': 'No sensor data.\nThis device may not have motion sensors.',
  // --- Oyun ekranı ---
  'MOTORLAR AÇIK': 'MOTORS ON', 'KAPALI': 'OFF', 'DURDUR': 'STOP', 'ARM': 'ARM',
  'Sola dön': 'Turn left', 'Sağa dön': 'Turn right', 'Gaz': 'Throttle', 'Kapı': 'Gate', 'en iyi': 'best',
  'kalan': 'left', 'yükseklik': 'altitude', 'hız': 'speed', 'dönüş': 'yaw', 'sn': 's', 'm/sn': 'm/s',
  'Hareketle ARM: AÇIK': 'ARM by motion: ON', 'Hareketle ARM: KAPALI': 'ARM by motion: OFF',
  'ARM için telefonu eğ, sonra 2 sn düz tut': 'To ARM, tilt the phone, then hold it flat for 2 s',
  'Eli hızlıca yukarı çekerek gazı %50 üstüne çıkar,\nturuncu kapıdan geç': 'Flick your hand up to raise throttle above 50%,\nfly through the orange gate',
  'Gazı %50 üstüne çıkar, turuncu kapıdan geç': 'Raise throttle above 50%, fly through the orange gate',
  'Süre başladı!': 'Timer started!', 'En iyi süre!': 'Best time!', 'Çarptın!': 'Crash!',
  'Yeni tur için DURDUR, sonra ARM': 'For a new lap: STOP, then ARM',
  'Yeni tur için durdur, sonra ARM yap': 'For a new lap: stop, then ARM',
  'SÜRE BİTTİ': 'TIME UP', 'BİTTİ': 'FINISHED',
  'Başlamak için telefondan ARM yap': 'ARM from the phone to start',
  'Gaz: TELEFON YÜKSEKLİĞİ (kamera)': 'Throttle: PHONE HEIGHT (camera)',
  'Gaz: HIZLI ÇEKİŞ (kamera için dokun)': 'Throttle: HAND FLICK (tap for camera)',
  'Kamera kapandı, gaz sabit kaldı': 'Camera closed, throttle held', 'Kamera zemini arıyor, telefonu yavaşça gezdir': 'Camera is looking for the floor, move the phone slowly',
  'Kamera izliyor': 'Camera tracking', 'Kamera göremiyor, gaz sabit': 'Camera lost tracking, throttle held',
  'Modu değiştirmek için önce DURDUR': 'STOP first to change mode', 'Kamera açılamadı': 'Could not open camera',
  'Bu cihaz için grafik kalitesi düşürüldü': 'Graphics quality was lowered for this device',
  'Gizlilik': 'Privacy',
  'Harita': 'Map', 'Ses': 'Sound', 'Grafik': 'Graphics', 'Grafik kalitesi': 'Graphics quality', 'Düşük': 'Low', 'Orta': 'Medium', 'Yüksek': 'High',
  'Oyun takılıyorsa ya da telefon ısınıyorsa düşür.': 'Lower this if the game stutters or the phone gets hot.', 'Dil': 'Language',
  // --- Ayarlar ---
  'Kalibrasyon': 'Calibration', 'Kalibre et': 'Calibrate', 'Sıfırla': 'Reset',
  'Telefonu rahat tuttuğun "düz" konumda tut ve Kalibre et\'e bas. Bu konum 0° sayılır.':
    'Hold the phone in your comfortable "level" position and press Calibrate. That position becomes 0°.',
  'Kalibre ediliyor, kıpırdama...': 'Calibrating, hold still...', 'Kalibrasyon yok (düz = 0°)': 'No calibration (flat = 0°)',
  'Ölü bölge': 'Dead zone', 'Bundan küçük eğim yok sayılır.': 'Smaller tilts are ignored.',
  'Gaz kademesi': 'Throttle step', 'Her el hareketinde gazın değişimi.': 'Throttle change per hand flick.',
  'Motor sesi': 'Motor sound', 'Ayarlar motorlar kapalıyken değiştirilebilir': 'Settings can be changed while motors are off',
  // --- Kumanda durumları (kumanda.js, esles.js) ---
  'Sensör bekleniyor': 'Waiting for sensors', 'Hazır, ARM bekleniyor': 'Ready, waiting for ARM',
  'Sensör verisi kesildi (failsafe)': 'Sensor data lost (failsafe)', 'sensör verisi gelmiyor': 'no sensor data',
  'önce gazı 0 yap': 'set throttle to 0 first', 'bilgisayara bağlı değil': 'not connected to the computer',
  'Motorlar açık': 'Motors on', 'Sinyal yok, düz tutuluyor': 'No signal, holding level',
  'ACİL DURDURMA: telefon sallandı': 'EMERGENCY STOP: phone shaken', 'Durduruldu, ARM bekleniyor': 'Stopped, waiting for ARM',
  'Sayfa arka plana alındı': 'Page went to background', 'Bilgisayarla bağlantı koptu (failsafe)': 'Lost connection to computer (failsafe)',
  'Bağlantı koptuğu için bilgisayar motorları kesti': 'Computer cut the motors after a connection loss',
  'Telefon bekleniyor': 'Waiting for phone', 'Bağlantı koptuğu için motorlar kesildi': 'Motors cut after a connection loss',
  'Telefondan veri kesildi (failsafe)': 'Phone data lost (failsafe)', 'Telefon bağlı değil': 'Phone not connected',
  'Telefon bağlandı': 'Phone connected', 'Telefon ayrıldı, yeniden bağlanması bekleniyor': 'Phone left, waiting for it to reconnect',
  'Telefondan veri gelmiyor, yeniden bağlanması bekleniyor': 'No data from phone, waiting for it to reconnect',
  'Eşleşme sunucusuna bağlanıyor...': 'Connecting to pairing server...',
  'Eşleşme sunucusuna ulaşılamıyor, yeniden deneniyor...': 'Cannot reach pairing server, retrying...',
  'Eşleşme sunucusuna ulaşılamıyor (internet var mı?)': 'Cannot reach pairing server (is there internet?)',
  'Bu tarayıcı WebRTC desteklemiyor': 'This browser does not support WebRTC',
  'Bilgisayara bağlandı': 'Connected to computer', 'Bilgisayar aranıyor...': 'Looking for the computer...',
  'Bağlantı koptu, yeniden deneniyor...': 'Connection lost, retrying...', 'Bağlantı kurulamadı, yeniden deneniyor...': 'Could not connect, retrying...',
  'Bilgisayar bulunamadı: kod doğru mu, bilgisayardaki sayfa açık mı?': 'Computer not found: is the code right and the page open?',
  'Bilgisayardan haber yok, yeniden bağlanıyor...': 'No word from computer, reconnecting...',
  // --- Bilgisayar ekranı ---
  'Telefonla eşleş': 'Pair with your phone',
  'Telefonun kamerasıyla QR kodu okut. Ya da telefonda uygulamayı aç, <b>Bilgisayar ekranında oyna</b> bölümüne bu kodu yaz:':
    'Scan the QR code with your phone camera. Or open the app on the phone and type this code under <b>Play on a computer screen</b>:',
  'Eşleşme kodu': 'Pairing code', 'Eşleşme kodunu göster': 'Show pairing code',
  // --- Çok oyuncu ---
  'Oyuncu': 'Player', 'Mavi': 'Blue', 'Pembe': 'Pink', 'Yeşil': 'Green', 'Sarı': 'Yellow',
  'bağlı': 'connected', 'bağlantı yok': 'disconnected', 'Bağlı telefon': 'Phones connected',
  'Katılmak için kod:': 'Code to join:', 'Telefon ekle (QR kodu göster)': 'Add phone (show QR code)',
  'Eşleşme sunucusuna bağlı': 'Connected to pairing server',
  'Aynı kodla en çok 4 telefon katılabilir, her biri kendi drone\'unu uçurur.':
    'Up to 4 phones can join with the same code, each flies its own drone.',
  'ekran dolu': 'screen is full',
  'Ekranı böl': 'Split screen',
  'Ekran dolu: en çok 4 telefon oynayabilir. Biri çıkınca otomatik katılırsın.':
    'Screen is full: up to 4 phones can play. You will join automatically when someone leaves.',
  'Bağlantı telefonla bu bilgisayar arasında doğrudan kurulur. Eşleşme sunucusu (PeerJS) yalnızca ilk tanışmada aracılık eder; eğim verisi ondan geçmez. Uzaktan yarışta drone\'unun konumu öteki bilgisayarlara da doğrudan gider; bilgisayarlar birbirinin IP adresini öğrenir.':
    'The connection runs directly between the phone and this computer. The pairing server (PeerJS) only helps them find each other; tilt data does not pass through it. In a remote race your drone\'s position also goes directly to the other computers, and the computers learn each other\'s IP address.',
  // --- Eğlence katmanı: oyun ---
  'BAŞLA!': 'GO!', 'TURBO! Nitro doldu': 'TURBO! Nitro refilled', 'Tam ortadan!': 'Dead center!',
  'kapı': 'gates', 'SKOR': 'SCORE', 'süre': 'time', 'bonus': 'bonus', 'ceza': 'penalty', 'Sıra': 'Rank',
  'Yeni renk açıldı': 'New color unlocked', 'Kamera': 'Camera', 'Arkadan': 'Behind', 'FPV': 'FPV', 'Yüksekten': 'High',
  'Nitro: basılı tut': 'Nitro: hold', 'Kamera görünümü': 'Camera view', 'Kamera görünümü (C)': 'Camera view (C)',
  'Kamera: Arkadan': 'Camera: Behind', 'Kamera: FPV': 'Camera: FPV', 'Kamera: Yüksekten': 'Camera: High',
  // --- Ayarlar: duyarlılık ---
  'Drone': 'Drone', 'Oyun': 'Game', 'Duyarlılık profili': 'Sensitivity profile',
  'Acemi': 'Beginner', 'Normal': 'Normal', 'Usta': 'Expert', 'Kapalı': 'Off', 'Güçlü': 'Strong',
  'Acemi: yumuşak ve geniş ölü bölge, orta eğimde sakin. Usta: hızlı ve keskin.':
    'Beginner: gentle, wide dead zone, calm at mid tilt. Expert: fast and sharp.',
  'Açı sınırı': 'Angle limit', 'Yumuşatma': 'Smoothing', 'Eğri': 'Curve', 'Doğrusal': 'Linear', 'Üstel': 'Exponential',
  'Üstel: ortada yumuşak, uçta sert.': 'Exponential: soft near the middle, sharp at the edge.',
  'Eğim aralığı sihirbazı': 'Tilt range wizard',
  'Öne, arkaya, sağa, sola sırayla rahatça eğebildiğin kadar eğ ve tut. Küçük hareket yapan biri de drone\'u tam sürebilsin.':
    'Tilt forward, back, right, left as far as is comfortable and hold. Even small movements can then fly the drone fully.',
  'Ölç': 'Measure', 'Rahat eğim': 'Comfortable tilt', 'ölçek': 'scale', 'Ölçülmedi': 'Not measured',
  'Öne eğ': 'Tilt forward', 'Arkaya eğ': 'Tilt back', 'Sağa eğ': 'Tilt right', 'Sola eğ': 'Tilt left',
  'Bazı yönlerde yeterince eğmedin (en az 8°), yeniden dene': 'You did not tilt enough in some directions (at least 8°), try again',
  'Canlı sensör grafiği': 'Live sensor graph', 'Eğim grafiği': 'Tilt graph',
  'Gri: ham eğim. Renkli: kumandaya giden (ölü bölge, yumuşatma, eğri uygulanmış). Turuncu pitch, mavi roll.':
    'Gray: raw tilt. Colored: sent to the controller (dead zone, smoothing and curve applied). Orange pitch, blue roll.',
  'El hareketini öğren': 'Learn the hand flick', 'Öğren': 'Learn',
  'Eli hızlıca yukarı çekmeyi 3 kez yap. Eşik senin hızına göre ayarlanır. (Önce UÇ\'a bas.)':
    'Flick your hand up quickly 3 times. The threshold adapts to your speed. (Press FLY first.)',
  'Eli hızlıca çek': 'Flick your hand', 'Eşik': 'Threshold', 'Varsayılan eşik': 'Default threshold', 'Önce UÇ\'a bas': 'Press FLY first',
  // --- Ayarlar: oyun ---
  '3-2-1 başlangıç': '3-2-1 start', 'Hayalet drone (en iyi turun)': 'Ghost drone (your best lap)', 'Işıklı iz': 'Light trail',
  // --- Telefondan telefona yarış ---
  'Yarış': 'Race', 'Arkadaşınla yarış': 'Race a friend', 'Davet et': 'Invite', 'yerin': 'place', 'kişi': 'in room', 'Yarış odası': 'Race room', 'Yarış odası: sorun var': 'Race room: problem',
  'Herkes kendi telefonuyla, kendi evinden yarışır. Bilgisayar gerekmez. 2-4 kişi.': 'Everyone races from home on their own phone. No computer needed. 2-4 players.',
  'Arkadaşın oda kurduysa kodunu yaz:': 'If your friend created a room, type its code:',
  'Odanın haritası sende yok: sayfayı yenile.': 'You do not have this room\'s map: reload the page.', 'Mobil internet yerine Wi-Fi dene.': 'Try Wi-Fi instead of mobile data.',
  'Birinizde harita farklı: herkes sayfayı yenilesin.': 'Someone has a different map version: everyone should reload the page.',
  'UÇ\'a bas, sonra ARM yap.': 'Tap FLY, then ARM.', 'pistte': 'on track', 'menüde': 'in menu', 'Rakip bekleniyor': 'Waiting for an opponent', 'Yarış sonucu': 'Race result',
  'Drone yarışına gel! Kod:': 'Join my drone race! Code:',
  'Bu oda Gerçekçi modda: yalnızca telefondan yarışılır.': 'This room uses Realistic mode: only phones can race in it.',
  // --- Tank avı ve bodycam ---
  'Bodycam': 'Bodycam', 'Hedef': 'Target', 'hedef': 'targets', 'Hedef sayısı': 'Targets', 'HEDEF': 'TARGET', 'KAPI': 'GATE',
  'SİNYAL': 'SIGNAL', 'SİNYAL YOK': 'NO SIGNAL', 'HEDEF VURULDU': 'TARGET HIT', 'Tepeden isabet!': 'Hit from above!', 'Yeni drone hazır': 'New drone ready', 'Görev tamam': 'Mission complete',
  'Turuncu işaretli tanka uç ve dal.\nTepeden vuruş süre kazandırır': 'Fly to the tank with the orange marker and dive.\nA hit from above saves time',
  'Turuncu işaretli tanka uç ve dal': 'Fly to the tank with the orange marker and dive',
  'Uçuş modu': 'Flight mode', 'Kolay': 'Easy', 'Gerçekçi': 'Realistic',
  '<b>Gerçekçi mod</b> Gazı sağdaki çubukla verirsin, el hareketi gazı değiştirmez. Gaz burada güçtür: kesersen düşersin, düşüşü durdurmak için %50\'nin üstüne çıkman gerekir.':
    '<b>Realistic mode</b> You control throttle with the lever on the right; hand flicks do not change it. Throttle is power here: cut it and you fall, and stopping a fall takes more than 50%.',
  'Sağdaki çubukla gazı %50 üstüne çıkar,\nturuncu kapıdan geç': 'Push the right lever above 50% throttle,\nfly through the orange gate',
  'Rüzgâr': 'Wind', 'Yalnızca rüzgârlı haritada (Kanyon) etkili.': 'Only affects the windy map (Canyon).',
  'Kilitli: açmak için': 'Locked: needs', 'gerekli': 'to unlock', 'Sıradaki renk': 'Next color',
  'Bu sayfa localhost ile açıldı: telefon QR\'daki adrese ulaşamaz. Bilgisayarda https://<bilgisayarın IP>:8443/app/ekran.html adresini aç.':
    'This page was opened via localhost: the phone cannot reach the QR address. Open https://<computer IP>:8443/app/ekran.html on the computer.',
  // --- Tanıtım ve joystick ---
  "Atla": "Skip",
  "Nasıl uçmak istersin?": "How do you want to fly?",
  "Kolları tanı": "Meet the sticks",
  "Telefonu nasıl tutmalısın?": "How to hold your phone",
  "Telefonu eğerek": "Tilt the phone",
  "Elini eğdiğin yöne uçar. Hareket sensörü gerekir.": "It flies the way you tilt your hand. Needs a motion sensor.",
  "Joystick ile": "Use joysticks",
  "Ekrandaki iki kolla. Sensör gerekmez, telefonu istediğin gibi tut.": "Two sticks on the screen. No sensor needed, hold the phone any way you like.",
  "Telefonu önünde tutan kişi: önce eğiyor, sonra 2 saniye düz tutuyor": "Person holding the phone in front: tilting it, then holding it flat for 2 seconds",
  "Telefonu sağ yanında tutan kişi: arka kamera aydınlık ve düz zemini görüyor": "Person holding the phone at their right side: the rear camera sees a bright, flat floor",
  "Kamerasız: elinle ARM yap": "Without camera: ARM by hand",
  "Telefonu önünde, ekranı yukarı bakacak şekilde tut.": "Hold the phone in front of you, screen facing up.",
  "Öne eğ, sonra 2 saniye düz tut: motorlar açılır (ARM). Yeşil ARM düğmesi de olur.": "Tilt it forward, then hold it flat for 2 seconds: the motors start (ARM). The green ARM button works too.",
  "Yükselmek için elini hızlıca yukarı çek, ilerlemek için eğ.": "Flick your hand up to climb, tilt to move.",
  "Kamerayla: gazı elinin yüksekliği verir": "With camera: hand height sets the throttle",
  "Telefonu sağ yanına al, arka kamera yere baksın. Aydınlık bir yerde dur, zemin düz ve boş olsun. Telefonu kaldırınca drone yükselir.": "Hold the phone at your right side with the rear camera facing the floor. Stand somewhere bright, with a flat and clear floor. Raise the phone and the drone climbs.",
  "İsteğe bağlı, destekleyen Android telefonlarda. ARM yine elle yapılır.": "Optional, on Android phones that support it. You still ARM by hand.",
  "Bilgisayar ekranında oyna": "Play on your computer screen",
  "Pist bilgisayar ekranında görünüyor, telefon elde kumanda oluyor": "The track is on the computer screen, the phone in your hand is the controller",
  "Telefonu eğince ekranı da senden uzaklaşır, pisti görmek zorlaşır. Pist bilgisayarında görünsün, telefon elinde kumanda olsun.": "When you tilt the phone, its screen tilts away too and the track gets hard to see. Put the track on your computer and use the phone as the controller.",
  "Kurulum yok: bilgisayara kısa bir adres yazarsın, telefon kendiliğinden bağlanır.": "Nothing to install: type a short address on the computer and the phone connects by itself.",
  "Bilgisayarda oyna (önerilen)": "Play on computer (recommended)",
  "Bilgisayar yok, joystick": "No computer, use joystick",
  "Yine de telefonda": "Phone only anyway",
  "Bilgisayarı bağla": "Connect the computer",
  "Bilgisayarında bunu aç": "Open this on your computer",
  "Sayfa açılınca telefon kendiliğinden bağlanır": "The phone connects by itself once the page is open",
  "Bağlandı! Haritayı bilgisayarda seç, sonra UÇ\'a bas.": "Connected! Pick a map on the computer, then press FLY.",
  "Bilgisayar bekleniyor": "Waiting for the computer",
  "Adresi gönder": "Send the address",
  "Ekranda kod var": "I have a code",
  "Eğerek uçarken bilgisayar ekranı çok daha rahat. Bağla": "Flying by tilt is much easier on a computer screen. Connect",
  "Oyun bir bilgisayarda zaten açıksa oradaki 5 karakterli kodu yaz ya da QR kodu telefonun kamerasıyla okut. Bir ekrana 4 kişi bağlanabilir.": "If the game is already open on a computer, type its 5-character code or scan its QR code with your phone camera. Up to 4 people can join one screen.",
  "Yeşil ARM düğmesine bas: motorlar açılır.": "Press the green ARM button: the motors start.",
  "Sol kolu yukarı it: yükselir. Bırakınca havada asılı kalır.": "Push the left stick up to climb. Let go and it hovers.",
  "Sağ kolla gitmek istediğin yöne it.": "Push the right stick the way you want to go.",
  "Durdurmak için ortadaki kırmızı DURDUR düğmesine bas.": "Press the red STOP button in the middle to stop.",
  "Eğitim uçuşuna başla": "Start training flight",
  "Geri": "Back",
  "Eğitimsiz devam et": "Continue without training",
  "Tanıtımı ve eğitimi aç": "Open the intro and training",
  "<b>Joystick</b> Sensör kullanmak istemiyorsan Ayarlar'dan Joystick'i seç. Sol kol gaz ve dönüş, sağ kol yön.": "<b>Joystick</b> If you prefer not to use the sensor, choose Joystick in Settings. Left stick: throttle and turn. Right stick: direction.",
  "Kumanda": "Controls",
  "Telefonu eğ": "Tilt phone",
  "Joystick": "Joystick",
  "Sol kol: gaz ve dönüş": "Left stick: throttle and turn",
  "Sağ kol: yön": "Right stick: direction",
  "gaz · dönüş": "throttle · turn",
  "yön": "direction",
  "SOL KOL": "LEFT STICK",
  "SAĞ KOL": "RIGHT STICK",
  "yüksel": "climb",
  "alçal": "descend",
  "dön": "turn",
  "ileri": "forward",
  "geri": "back",
  "sola": "left",
  "sağa": "right",
  "Sol kol: yukarı yüksel, aşağı alçal, yanlara dön. Sağ kol: ileri, geri, sola, sağa git": "Left stick: up to climb, down to descend, sideways to turn. Right stick: forward, back, left, right",
  "Sol kolu yukarı it, yüksel.\nSağ kolla turuncu kapıdan geç": "Push the left stick up to climb.\nFly through the orange gate with the right stick",
  "Sensör verisi gelmiyor.\nAyarlar'dan Joystick'i seçip sensörsüz uçabilirsin.": "No sensor data.\nChoose Joystick in Settings to fly without the sensor.",
  "Ya da Ayarlar'dan Joystick'i seç.": "Or choose Joystick in Settings.",
};
// Değişken parça içeren metinler.
const KALIPLAR = [
  [/^ARM olmadı: (.+)$/, m => 'Not armed: ' + t(m[1])],
  [/^ARM için düz tut: ([\d.]+) sn$/, m => `Hold flat to ARM: ${m[1]} s`],
  [/^Kamera açılamadı: (.*)$/, m => 'Could not open camera: ' + m[1]],
];

let dil = 'tr';
try { dil = localStorage.getItem('dil') || (navigator.language || '').slice(0, 2); } catch {}
if (dil !== 'tr' && dil !== 'en') dil = 'en';

function t(yazi) {
  if (dil === 'tr' || yazi === undefined || yazi === null) return yazi;
  if (Object.hasOwn(SOZLUK, yazi)) return SOZLUK[yazi];
  for (const [kalip, f] of KALIPLAR) { const m = String(yazi).match(kalip); if (m) return f(m); }
  return yazi;
}

// Sayfadaki data-t öğelerini seçili dile çevirir. Kaynak (Türkçe) metin ilk seferde saklanır.
function dilUygula(kok = document) {
  document.documentElement.lang = dil;
  for (const o of kok.querySelectorAll('[data-t]')) {
    if (o.dataset.kaynak === undefined) o.dataset.kaynak = o.innerHTML.trim();
    o.innerHTML = t(o.dataset.kaynak);
  }
  for (const [nitelik, ad] of [['tAria', 'aria-label'], ['tPh', 'placeholder']])
    for (const o of kok.querySelectorAll(`[data-${ad === 'aria-label' ? 't-aria' : 't-ph'}]`))
      o.setAttribute(ad, t(o.dataset[nitelik]));
}

function dilSec(yeni) {
  dil = yeni === 'en' ? 'en' : 'tr';
  try { localStorage.setItem('dil', dil); } catch {}
  dilUygula();
}
const dilNe = () => dil;

if (typeof module !== 'undefined') module.exports = {SOZLUK, t, dilSec, dilNe};
