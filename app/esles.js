// İki cihaz modu: telefonlar kumanda (en çok 4), bilgisayar ortak ekran. Bağlantı eşler arası (WebRTC).
//
// Neden PeerJS: iki tarayıcı birbirini ilk kez bulmak için bir aracıya muhtaçtır.
// PeerJS'in ücretsiz genel sunucusu (0.peerjs.com) bu işi kurulum olmadan yapar.
// O sunucu yalnızca eşleşme anında bağlantı bilgilerini (IP adresleri dahil) görür.
// Sensör verisi ve komutlar ondan geçmez, cihazdan cihaza şifreli (DTLS) gider.
// Aynı nedenle aktarma (TURN) sunucusu kullanmıyoruz: doğrudan bağlantı
// kurulamayan ağlarda iki cihaz modu çalışmaz, tek cihaz modu yine çalışır.

const ESLES = {
  ONEK: 'telefon-drone-',                    // genel sunucuda başka uygulamalarla çakışmasın
  HARFLER: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', // 0/O, 1/I/L gibi karışanlar yok
  UZUNLUK: 5,                                  // 31^5 ≈ 28 milyon oda kodu
  // Kumandadaki iki aşamalı failsafe'in aynısı (KUMANDA_AYAR ile aynı tut).
  DUZLE: 0.3,        // saniye. Bu kadar komut gelmezse drone düz durur, gaz aynı kalır.
  KES: 1.0,          // saniye. Bu kadar komut gelmezse motorlar kesilir.
  // Yalnızca STUN: cihazların kendi dış adresini öğrenmesi için. Veri buradan geçmez.
  ICE: [{urls: 'stun:stun.l.google.com:19302'}],
};


// Kendi sunucumuz hazır olunca yalnızca burası değişir (kod aynı kalır).
//   SUNUCU: null  -> PeerJS'in genel sunucusu (geliştirme için)
//   SUNUCU: {host: 'eslesme.ornek.com', port: 443, path: '/', secure: true, key: 'peerjs'}
//   TURN:   [{urls: 'turn:turn.ornek.com:3478', username: '...', credential: '...'}]
// TURN eklenirse veri o sunucudan geçebilir (DTLS ile şifreli, içeriği okunamaz);
// gizlilik metinlerini de buna göre güncelle.
ESLES.SUNUCU = null;
ESLES.TURN = [];
function peerAyar() {
  return {...(ESLES.SUNUCU || {}), config: {iceServers: [...ESLES.ICE, ...ESLES.TURN]}, debug: 0};
}
function yeniKod() {
  const sayilar = crypto.getRandomValues(new Uint32Array(ESLES.UZUNLUK));
  return Array.from(sayilar, s => ESLES.HARFLER[s % ESLES.HARFLER.length]).join('');
}

// Elle yazılan kodu düzeltir (küçük harf, boşluk, O yerine 0...). Geçersizse null.
function kodTemizle(yazi) {
  const kod = String(yazi || '').toUpperCase().replace(/[\s-]/g, '')
    .replace(/O/g, '0').replace(/[IL]/g, '1');
  return kod.length === ESLES.UZUNLUK && [...kod].every(h => ESLES.HARFLER.includes(h)) ? kod : null;
}

// Bilgisayara elle yazılan adres. Kendi alan adında kısa: alanadi/KOD (404.html, bilgisayarı ekran.html'e,
// telefonu app/?oda=KOD'a yollar). Başka yerde (geliştirme, github.io) uzun ama çalışan adres.
const ozelAlan = () => !/^(localhost|127\.|\d+\.\d+\.\d+\.\d+$)|github\.io$/.test(location.hostname);
const ekranAdresi = kod => ozelAlan() ? location.host + '/' + kod : new URL('ekran.html?kod=' + kod, location.href.split(/[?#]/)[0]).href;

const KAPALI_KOMUT = {arm: false, pitch: 0, roll: 0, gaz: 0, yaw: 0};

// Bilgisayar tarafı: telefondan gelen komutları alır, bağlantı koparsa motoru keser.
// ARM kararı telefonda, ama telefon donar ya da bağlantı giderse bunu ancak
// bilgisayar fark edebilir. Zaman birimi saniye.
class Alici {
  constructor() { this.son = -Infinity; this.k = null; this.sira = -1; this.kilit = false; }

  // Yeni komut. Bozuksa ya da eskiyse (sırasız teslim) false döner, hiçbir şey değişmez.
  al(d, simdi) {
    if (!d || typeof d.arm !== 'boolean' || !Number.isInteger(d.s)) return false;
    for (const ad of ['pitch', 'roll', 'gaz', 'yaw'])
      if (typeof d[ad] !== 'number' || !Number.isFinite(d[ad])) return false;
    if (d.s <= this.sira) return false;      // daha yenisi zaten geldi
    this.sira = d.s;
    // Failsafe motoru kestiyse, telefon bir kez "kapalı" demeden yeniden açılmaz:
    // bağlantı geri gelince drone kendiliğinden kalkmasın.
    if (!d.arm) this.kilit = false;
    // nitro: telefondaki düğme basılı mı (isteğe bağlı alan; eski telefonlarda yok).
    this.k = {pitch: d.pitch, roll: d.roll, gaz: d.gaz, yaw: d.yaw, arm: d.arm && !this.kilit, nitro: d.nitro === true,
              neden: this.kilit && d.arm ? 'Bağlantı koptuğu için motorlar kesildi' : String(d.neden || '')};
    this.son = simdi;
    return true;
  }

  // Telefon yeni bağlandı: eski sıra numarası onu engellemesin.
  yeniTelefon() { this.sira = -1; }

  komut(simdi) {
    if (!this.k) return {...KAPALI_KOMUT, neden: 'Telefon bekleniyor'};
    const bosluk = simdi - this.son;
    if (this.k.arm && bosluk > ESLES.KES) {
      this.kilit = true;
      this.k = {...KAPALI_KOMUT, neden: 'Telefondan veri kesildi (failsafe)'};
    }
    if (this.k.arm && bosluk > ESLES.DUZLE)
      return {...this.k, pitch: 0, roll: 0, yaw: 0, nitro: false, neden: 'Sinyal yok, düz tutuluyor'};
    if (!this.k.arm) {
      const neden = bosluk > ESLES.KES && !this.kilit ? 'Telefon bağlı değil' : this.k.neden;
      return {...KAPALI_KOMUT, neden};
    }
    return {...this.k};
  }
}

// --- Çok oyuncu: her telefona bir yuva (numara, renk, kendi failsafe'i) ---
// Telefon her bağlantıda aynı "kimlik"i yollar (sekme açık kaldıkça aynı kalır).
// Böylece Wi-Fi takılıp yeniden bağlanan telefon kendi drone'una geri döner,
// başkasının yuvasına geçemez. Her yuvanın kendi Alici'si var: A koparsa
// yalnızca A'nın motoru kesilir. Zaman birimi saniye.
const OYUNCU_RENK = [
  {ad: 'Mavi', hex: '#56b4e9'}, {ad: 'Pembe', hex: '#cc79a7'},
  {ad: 'Yeşil', hex: '#009e73'}, {ad: 'Sarı', hex: '#f0e442'},
];
ESLES.EN_COK = OYUNCU_RENK.length;  // aynı anda en çok bu kadar telefon
ESLES.BIRAK = 10;                   // saniye. Bağlantısı bu kadar dönmeyen telefonun yuvası boşalır.

class Oyuncular {
  constructor(enCok = ESLES.EN_COK) { this.enCok = enCok; this.liste = []; }

  // Telefon bağlandı. Yuvasını (yoksa yenisini) verir; yer yoksa null.
  katil(kimlik, simdi) {
    let o = this.bul(kimlik);
    if (o) {
      o.alici.yeniTelefon();               // yeni bağlantının sırası baştan başlar
    } else {
      if (this.liste.length >= this.enCok) return null;
      let no = 1;
      while (this.liste.some(x => x.no === no)) no++;   // boşalan en küçük numara
      o = {no, kimlik, renk: OYUNCU_RENK[no - 1], alici: new Alici()};
      this.liste.push(o);
      this.liste.sort((a, b) => a.no - b.no);
    }
    o.bagli = true;
    o.son = simdi;
    return o;
  }

  bul(kimlik) { return this.liste.find(o => o.kimlik === kimlik) || null; }

  ayril(kimlik, simdi) {
    const o = this.bul(kimlik);
    if (o) { o.bagli = false; o.son = simdi; }
  }

  // Uzun süredir dönmeyen telefonların yuvasını boşaltır. Silinenleri döner.
  // Motoru açık olan silinmez (zaten 1 sn'de kesilir; önce kesilsin).
  temizle(simdi) {
    const giden = this.liste.filter(o => !o.bagli && simdi - o.son > ESLES.BIRAK && !o.alici.komut(simdi).arm);
    this.liste = this.liste.filter(o => !giden.includes(o));
    return giden;
  }

  get bagliSayisi() { return this.liste.filter(o => o.bagli).length; }
}

// --- PeerJS bağlantıları (yalnızca tarayıcıda) ---
// durum(yazi, bagli): ekranda gösterilecek bağlantı durumu.

// Bilgisayar: kodla kayıt olur, telefonların bağlanmasını bekler.
// oyuncular: Oyuncular nesnesi (yuvaları bu fonksiyon doldurur, boşaltır).
// mesaj(oyuncu, veri): telefondan veri geldi.  degisti(): biri katıldı ya da ayrıldı.
// durum(yazi): eşleşme sunucusu durumu.
// Geri verdiği gonder(oyuncu, veri) o telefona veri yollar.
// onEk: uzaktan yarış odası için ayrı ad alanı. Dönen fonksiyonun kapat()'ı bağlantıyı bitirir.
function ekranAc({kod, oyuncular, mesaj, degisti, durum, kodDegisti, onEk = ''}) {
  let peer = null, deneme = 0, kapandi = false;
  const saniye = () => performance.now() / 1000;
  const baglantilar = new Map();          // kimlik -> {conn, son (ms)}

  function birak(kimlik, conn) {
    const b = baglantilar.get(kimlik);
    if (!b || (conn && b.conn !== conn)) return;
    baglantilar.delete(kimlik);
    if (kapandi) return;
    try { b.conn.close(); } catch {}
    oyuncular.ayril(kimlik, saniye());
    degisti();
  }

  function kaydol() {
    if (kapandi) return;
    peer = new Peer(ESLES.ONEK + onEk + kod, peerAyar());
    peer.on('open', () => { deneme = 0; durum('Eşleşme sunucusuna bağlı'); });
    peer.on('connection', baglanti => {
      const m = baglanti.metadata && baglanti.metadata.oyuncu;
      const kimlik = typeof m === 'string' && m.length > 0 && m.length <= 64 ? m : baglanti.peer;
      baglanti.on('open', () => {
        // Aynı telefonun hâlâ konuşan eski bağlantısı varsa yenisi onu elinden alamasın
        // (aynı sekmenin kopyası olabilir). Eski bağlantı susunca yenisi girer.
        const eski = baglantilar.get(kimlik);
        if (eski && eski.conn !== baglanti && eski.conn.open && performance.now() - eski.son < ESLES.KES * 1000) {
          baglanti.close();
          return;
        }
        const o = oyuncular.katil(kimlik, saniye());
        if (!o) {                            // yer yok: telefona söyle, sonra kapat
          try { baglanti.send({tip: 'dolu', enCok: oyuncular.enCok}); } catch {}
          setTimeout(() => baglanti.close(), 500);
          return;
        }
        if (eski && eski.conn !== baglanti) try { eski.conn.close(); } catch {}
        baglantilar.set(kimlik, {conn: baglanti, son: performance.now()});
        degisti();
      });
      baglanti.on('data', d => {
        const b = baglantilar.get(kimlik);
        if (!b || b.conn !== baglanti) return;
        b.son = performance.now();
        mesaj(oyuncular.bul(kimlik), d);
      });
      baglanti.on('close', () => birak(kimlik, baglanti));
    });
    // Eşleşme sunucusuyla bağlantı gitti. Kurulu telefon bağlantıları bundan etkilenmez,
    // ama yeni telefon bağlanamaz: sessizce yeniden dene.
    peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 2000));
    peer.on('error', e => {
      if (e.type === 'unavailable-id') {
        // Sayfa yenilendiyse sunucu eski kaydı birkaç saniye tutar. Sonra yeni kod al.
        peer.destroy();
        if (++deneme > 3) { kod = yeniKod(); kodDegisti(kod); deneme = 0; }
        setTimeout(kaydol, 3000);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        durum('Eşleşme sunucusuna ulaşılamıyor, yeniden deneniyor...');
      } else if (e.type === 'browser-incompatible') {
        durum('Bu tarayıcı WebRTC desteklemiyor');
      }
    });
  }
  kaydol();
  // WebRTC, telefonun gittiğini her zaman hemen söylemez. Uzun sessizlik = ayrıldı.
  // (Motor zaten 1 sn'de kesilir; bu ekrandaki "bağlı" yazısı ve yuvanın boşalması için.)
  const zaman = setInterval(() => {
    for (const [kimlik, b] of baglantilar) if (performance.now() - b.son > 3000) birak(kimlik);
  }, 500);
  const gonder = (o, veri) => {
    const b = o && baglantilar.get(o.kimlik);
    if (!b || !b.conn.open) return false;
    if (b.conn.dataChannel && b.conn.dataChannel.bufferedAmount > 16000) return false;   // yavaş hatta eski paketler birikmesin
    try { b.conn.send(veri); return true; } catch { return false; }
  };
  gonder.kapat = () => { kapandi = true; clearInterval(zaman); peer.destroy(); };
  return gonder;
}

// Telefon: koda bağlanır, koparsa kendiliğinden yeniden bağlanır.
// Bilgisayar sürekli konuştuğu için sessizlik = kopma (kablosuz ağ gidince
// tarayıcı bunu hemen söylemez).
// kimlik: bu sekmenin oyuncu kimliği (bilgisayar yuvayı buna göre tutar).
// sessiz: bu kadar ms haber gelmezse bağlantı kopmuş sayılır.
// durum'un üçüncü bilgisi (tur): 'bagli', 'yok' (kod bulunamadı), 'kurulamadi' (ağ izin vermedi), 'koptu', 'sunucu', 'ariyor'.
function kumandaBagla({kod, kimlik, mesaj, durum, onEk = '', sessiz: SESSIZ = 1500}) {
  let peer = null, conn = null, son = 0, bekle = 500, kuruldu = false, kapandi = false;

  function baglan() {
    if (kapandi || !peer || peer.destroyed) return;
    if (peer.disconnected) { peer.reconnect(); return; }    // 'open' gelince yeniden çağrılır
    const bu = conn = peer.connect(ESLES.ONEK + onEk + kod, {reliable: false, serialization: 'json', metadata: {oyuncu: kimlik}});
    son = performance.now();
    kuruldu = false;
    bu.on('open', () => { if (bu !== conn) return; kuruldu = true; son = performance.now(); bekle = 500; durum('Bilgisayara bağlandı', true, 'bagli'); });
    bu.on('data', d => { if (bu !== conn) return; son = performance.now(); mesaj(d); });
    bu.on('close', () => { if (bu === conn) koptu('Bağlantı koptu, yeniden deneniyor...'); });
    bu.on('error', () => { if (bu === conn) koptu('Bağlantı kurulamadı, yeniden deneniyor...', 'kurulamadi'); });
  }

  function koptu(yazi, tur = 'koptu') {
    if (kapandi) return;
    const eski = conn;
    conn = null;
    kuruldu = false;
    try { eski && eski.close(); } catch {}
    durum(yazi, false, tur);
    setTimeout(baglan, bekle);               // 0,5 - 1 - 2 - 2... saniye
    bekle = Math.min(bekle * 2, 2000);
  }

  peer = new Peer(peerAyar());
  peer.on('open', () => { if (!conn) baglan(); });
  peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1000));
  peer.on('error', e => {
    if (e.type === 'peer-unavailable') {
      if (conn) koptu('Bilgisayar bulunamadı: kod doğru mu, bilgisayardaki sayfa açık mı?', 'yok');
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      durum('Eşleşme sunucusuna ulaşılamıyor (internet var mı?)', false, 'sunucu');
    } else if (e.type === 'browser-incompatible') {
      durum('Bu tarayıcı WebRTC desteklemiyor', false);
    }
  });
  durum('Bilgisayar aranıyor...', false, 'ariyor');

  const zaman = setInterval(() => {
    if (!conn) return;
    const sessiz = performance.now() - son;
    if (kuruldu ? sessiz > SESSIZ : sessiz > 8000) koptu('Bilgisayardan haber yok, yeniden bağlanıyor...', kuruldu ? 'koptu' : 'kurulamadi');
  }, 250);

  const gonder = veri => {
    if (!conn || !kuruldu || !conn.open) return false;
    // Yollanamayan paketler birikmesin: eski komut sonradan ulaşmamalı.
    if (conn.dataChannel && conn.dataChannel.bufferedAmount > 4000) return false;
    try { conn.send(veri); return true; } catch { return false; }
  };
  gonder.kapat = () => { kapandi = true; clearInterval(zaman); peer.destroy(); };
  return gonder;
}

if (typeof module !== 'undefined') module.exports = {ESLES, yeniKod, kodTemizle, Alici, KAPALI_KOMUT, Oyuncular, OYUNCU_RENK};
