// İki cihaz modu: telefon kumanda, bilgisayar ekran. Bağlantı eşler arası (WebRTC).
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
  UZUNLUK: 6,
  // Kumandadaki iki aşamalı failsafe'in aynısı (KUMANDA_AYAR ile aynı tut).
  DUZLE: 0.3,        // saniye. Bu kadar komut gelmezse drone düz durur, gaz aynı kalır.
  KES: 1.0,          // saniye. Bu kadar komut gelmezse motorlar kesilir.
  // Yalnızca STUN: cihazların kendi dış adresini öğrenmesi için. Veri buradan geçmez.
  ICE: [{urls: 'stun:stun.l.google.com:19302'}],
};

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
    this.k = {pitch: d.pitch, roll: d.roll, gaz: d.gaz, yaw: d.yaw, arm: d.arm && !this.kilit,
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
      return {...this.k, pitch: 0, roll: 0, yaw: 0, neden: 'Sinyal yok, düz tutuluyor'};
    if (!this.k.arm) {
      const neden = bosluk > ESLES.KES && !this.kilit ? 'Telefon bağlı değil' : this.k.neden;
      return {...KAPALI_KOMUT, neden};
    }
    return {...this.k};
  }
}

// --- PeerJS bağlantıları (yalnızca tarayıcıda) ---
// durum(yazi, bagli): ekranda gösterilecek bağlantı durumu.

// Bilgisayar: kodla kayıt olur, telefonun bağlanmasını bekler.
// mesaj(veri): telefondan veri geldi.  yeniTelefon(): telefon bağlandı.
// Geri verdiği fonksiyon telefona veri yollar.
function ekranAc({kod, mesaj, yeniTelefon, durum, kodDegisti}) {
  let peer = null, aktif = null, sonVeri = -Infinity, deneme = 0;

  function kaydol() {
    peer = new Peer(ESLES.ONEK + kod, {config: {iceServers: ESLES.ICE}, debug: 0});
    peer.on('open', () => { deneme = 0; durum('Telefon bekleniyor', false); });
    peer.on('connection', baglanti => {
      // Başka bir telefon, çalışan kumandayı elinden alamasın.
      if (aktif && aktif.open && performance.now() - sonVeri < ESLES.KES * 1000) {
        baglanti.on('open', () => baglanti.close());
        return;
      }
      baglanti.on('open', () => {
        if (aktif && aktif !== baglanti) aktif.close();
        aktif = baglanti;
        sonVeri = performance.now();
        yeniTelefon();
        durum('Telefon bağlandı', true);
      });
      baglanti.on('data', d => {
        if (baglanti !== aktif) return;
        sonVeri = performance.now();
        mesaj(d);
      });
      baglanti.on('close', () => {
        if (baglanti === aktif) { aktif = null; durum('Telefon ayrıldı, yeniden bağlanması bekleniyor', false); }
      });
    });
    // Eşleşme sunucusuyla bağlantı gitti. Kurulu telefon bağlantısı bundan etkilenmez,
    // ama yeni telefon bağlanamaz: sessizce yeniden dene.
    peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 2000));
    peer.on('error', e => {
      if (e.type === 'unavailable-id') {
        // Sayfa yenilendiyse sunucu eski kaydı birkaç saniye tutar. Sonra yeni kod al.
        peer.destroy();
        if (++deneme > 3) { kod = yeniKod(); kodDegisti(kod); deneme = 0; }
        setTimeout(kaydol, 3000);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        durum('Eşleşme sunucusuna ulaşılamıyor, yeniden deneniyor...', false);
      } else if (e.type === 'browser-incompatible') {
        durum('Bu tarayıcı WebRTC desteklemiyor', false);
      }
    });
  }
  kaydol();
  // WebRTC, telefonun gittiğini her zaman hemen söylemez. Uzun sessizlik = ayrıldı.
  // (Motor zaten 1 sn'de kesilir; bu yalnızca ekrandaki "bağlı" yazısı ve yeni telefon için.)
  setInterval(() => {
    if (aktif && performance.now() - sonVeri > 3000) {
      const eski = aktif;
      aktif = null;
      try { eski.close(); } catch {}
      durum('Telefondan veri gelmiyor, yeniden bağlanması bekleniyor', false);
    }
  }, 500);
  return veri => {
    if (!aktif || !aktif.open) return false;
    try { aktif.send(veri); return true; } catch { return false; }
  };
}

// Telefon: koda bağlanır, koparsa kendiliğinden yeniden bağlanır.
// Bilgisayar sürekli konuştuğu için sessizlik = kopma (kablosuz ağ gidince
// tarayıcı bunu hemen söylemez).
function kumandaBagla({kod, mesaj, durum}) {
  let peer = null, conn = null, son = 0, bekle = 500, kuruldu = false;

  function baglan() {
    if (!peer || peer.destroyed) return;
    if (peer.disconnected) { peer.reconnect(); return; }    // 'open' gelince yeniden çağrılır
    const bu = conn = peer.connect(ESLES.ONEK + kod, {reliable: false, serialization: 'json'});
    son = performance.now();
    kuruldu = false;
    bu.on('open', () => { if (bu !== conn) return; kuruldu = true; son = performance.now(); bekle = 500; durum('Bilgisayara bağlandı', true); });
    bu.on('data', d => { if (bu !== conn) return; son = performance.now(); mesaj(d); });
    bu.on('close', () => { if (bu === conn) koptu('Bağlantı koptu, yeniden deneniyor...'); });
    bu.on('error', () => { if (bu === conn) koptu('Bağlantı kurulamadı, yeniden deneniyor...'); });
  }

  function koptu(yazi) {
    const eski = conn;
    conn = null;
    kuruldu = false;
    try { eski && eski.close(); } catch {}
    durum(yazi, false);
    setTimeout(baglan, bekle);               // 0,5 - 1 - 2 - 2... saniye
    bekle = Math.min(bekle * 2, 2000);
  }

  peer = new Peer({config: {iceServers: ESLES.ICE}, debug: 0});
  peer.on('open', () => { if (!conn) baglan(); });
  peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1000));
  peer.on('error', e => {
    if (e.type === 'peer-unavailable') {
      if (conn) koptu('Bilgisayar bulunamadı: kod doğru mu, bilgisayardaki sayfa açık mı?');
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      durum('Eşleşme sunucusuna ulaşılamıyor (internet var mı?)', false);
    } else if (e.type === 'browser-incompatible') {
      durum('Bu tarayıcı WebRTC desteklemiyor', false);
    }
  });
  durum('Bilgisayar aranıyor...', false);

  setInterval(() => {
    if (!conn) return;
    const sessiz = performance.now() - son;
    if (kuruldu ? sessiz > 1500 : sessiz > 8000) koptu('Bilgisayardan haber yok, yeniden bağlanıyor...');
  }, 250);

  return veri => {
    if (!conn || !kuruldu || !conn.open) return false;
    // Yollanamayan paketler birikmesin: eski komut sonradan ulaşmamalı.
    if (conn.dataChannel && conn.dataChannel.bufferedAmount > 4000) return false;
    try { conn.send(veri); return true; } catch { return false; }
  };
}

if (typeof module !== 'undefined') module.exports = {ESLES, yeniKod, kodTemizle, Alici, KAPALI_KOMUT};
