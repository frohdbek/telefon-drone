// Uzaktan yarış: 2-4 kişi, herkes kendi bilgisayarı ve kendi telefonuyla.
//
// Neden böyle: her drone'un fiziği ve failsafe'i sahibinin bilgisayarında çalışır, ağdan
// yalnızca "neredeyim, kaç kapı geçtim" gider. İnternet yavaşlarsa rakibin görüntüsü
// takılır, kimsenin kendi kumandası gecikmez. Odayı kuran bilgisayar hakemdir: haritayı
// seçer, ortak başlangıcı verir, sıralamayı tutar ve konumları ötekilere aktarır.
//
// Kanal sırasız ve kayıplıdır (reliable: false). Bu yüzden "olay" yollanmaz: her paket durumun
// tamamını taşır, kaybolan paketin yerini bir sonraki doldurur. Zaman birimi saniye.
const UZAK = {
  ON_EK: 'y-',        // genel sunucuda telefon kodlarıyla karışmasın
  EN_COK: 4,
  PAKET: 0.066,       // saniyede ~15 konum
  HAZIRLIK: 1.5,      // herkes hazır olduktan sonra: başlangıç haberinin herkese ulaşma payı
  GERI_SAYIM: 3,      // pist.js GERI_SAYIM ile aynı
  SON: 60,            // ilk biten drone'dan sonra ötekilere kalan süre
  BIRAK: 10,          // bağlantısı dönmeyen yarışçı listeden silinir
  GECIKME: 0.15,      // rakip bu kadar geçmişten çizilir: iki konum arası boşluk doldurulabilsin
};

// Haritanın kapı ve engellerinin özeti. İki bilgisayarda aynı değilse (eski sürüm açık kalmış
// ya da "günlük pist" iki ayrı günden) yarış adil olmaz, o yarışçı hazır sayılmaz.
function haritaImza(H) {
  const yazi = JSON.stringify([H.kapilar, H.engeller, H.halkalar, H.toplanabilir]);
  let h = 2166136261;
  for (let i = 0; i < yazi.length; i++) h = Math.imul(h ^ yazi.charCodeAt(i), 16777619);
  return h >>> 0;
}

const sayi = v => typeof v === 'number' && Number.isFinite(v);

// Ağdan gelen yarışçı durumunu denetler, yalnızca bilinen alanları alır. Bozuksa null.
function durumTemizle(d) {
  if (!d || d.tip !== 'yarisci' || !sayi(d.t) || !Array.isArray(d.k) || d.k.length !== 6 || !d.k.every(sayi)) return null;
  const b = d.bitis, tam = v => Number.isInteger(v) && v >= 0 && v < 1000 ? v : 0;
  return {t: d.t, k: d.k.slice(), arm: d.arm === true, gaz: sayi(d.gaz) ? Math.max(0, Math.min(100, d.gaz)) : 0,
          hazir: d.hazir === true, telefon: d.telefon === true, harita: String(d.harita || '').slice(0, 20), imza: d.imza,
          yaris: tam(d.yaris), gecilen: tam(d.gecilen),
          bitis: b && Number.isInteger(b.yaris) && sayi(b.sonuc) && b.sonuc >= 0
            ? {yaris: b.yaris, bitti: b.bitti === true, gecilen: tam(b.gecilen), sonuc: b.sonuc} : null};
}

// --- Hakem (odayı kuran bilgisayar) ---
// katil / bul / ayril / enCok: esles.js ekranAc'ın beklediği arayüz (Oyuncular ile aynı).
class YarisOdasi {
  constructor(harita, imza) {
    this.enCok = UZAK.EN_COK;
    this.asama = 'bekle';               // bekle -> yaris -> bitti -> yaris -> ...
    this.no = 0;                        // kaçıncı yarış
    this.basla = 0; this.son = null;    // son: ilk biten olunca konan bitiş sınırı
    this.katilan = [];                  // bu yarıştakilerin numaraları
    this.kayit = new Map();             // numara -> {gecilen, an, bitis}
    this.kapiSkoru = false;
    this.liste = [{no: 1, kimlik: 'ev', bagli: true, son: 0, d: null, an: 0}];
    this.haritaSec(harita, imza);
  }

  haritaSec(harita, imza, kapiSkoru = false) {
    if (this.asama === 'yaris') return false;
    if (harita !== this.harita) { this.asama = 'bekle'; this.katilan = []; }   // eski sonuç başka haritanındı
    this.harita = harita; this.imza = imza; this.kapiSkoru = kapiSkoru;
    return true;
  }

  bul(kimlik) { return this.liste.find(y => y.kimlik === kimlik) || null; }

  katil(kimlik, simdi) {
    if (kimlik === 'ev') return null;                       // hakemin yeri alınamaz
    let y = this.bul(kimlik);
    if (!y) {
      if (this.liste.length >= this.enCok) return null;
      let no = 1;
      // Yarış sürerken ayrılanın numarası da sonuç listesinde durur: yenisi onu almasın.
      while (this.liste.some(x => x.no === no) || this.asama === 'yaris' && this.katilan.includes(no)) no++;
      if (no > this.enCok) return null;
      y = {no, kimlik};
      this.liste.push(y);
      this.liste.sort((a, b) => a.no - b.no);
    }
    Object.assign(y, {bagli: true, son: simdi, d: null, an: simdi});
    return y;
  }

  ayril(kimlik, simdi) { const y = this.bul(kimlik); if (y) { y.bagli = false; y.son = simdi; } }

  // Yarışçının son durumu (hakemin kendisi de bununla bildirir).
  al(y, veri, simdi) {
    const d = durumTemizle(veri);
    if (!y || !d || y.d && d.t <= y.d.t) return false;       // bozuk ya da eski (sırasız teslim)
    y.d = d; y.an = simdi;
    const r = this.asama === 'yaris' && this.kayit.get(y.no);
    if (r && !r.bitis) {
      if (d.yaris === this.no && d.gecilen > r.gecilen) { r.gecilen = d.gecilen; r.an = simdi; }
      if (d.bitis && d.bitis.yaris === this.no) { r.bitis = d.bitis; r.gecilen = d.bitis.gecilen; r.an = simdi; }
    }
    return true;
  }

  uygun(y) { return !!y.d && y.d.harita === this.harita && y.d.imza === this.imza; }
  hazir(y) { return y.bagli && this.uygun(y) && y.d.hazir; }
  get hazirSayisi() { return this.liste.filter(y => this.hazir(y)).length; }

  baslat(simdi) {
    const hazirlar = this.liste.filter(y => this.hazir(y));
    if (this.asama === 'yaris' || hazirlar.length < 2) return false;
    this.asama = 'yaris'; this.no++; this.basla = simdi + UZAK.HAZIRLIK; this.son = null;
    this.katilan = hazirlar.map(y => y.no);
    this.kayit = new Map(this.katilan.map(no => [no, {gecilen: 0, an: simdi, bitis: null}]));
    return true;
  }
  bitir() { if (this.asama === 'yaris') this.asama = 'bitti'; }

  adim(simdi) {
    this.liste = this.liste.filter(y => y.bagli || simdi - y.son <= UZAK.BIRAK);
    if (this.asama !== 'yaris') {
      const bagli = this.liste.filter(y => y.bagli);
      if (bagli.length >= 2 && bagli.every(y => this.hazir(y))) this.baslat(simdi);
      return;
    }
    const r = [...this.kayit.values()];
    if (this.son === null && r.some(x => x.bitis && x.bitis.bitti)) this.son = simdi + UZAK.SON;
    // Kopan yarışçı beklenmez: geri dönebileceği süre (BIRAK) dolunca listeden düşer.
    const uculan = this.katilan.some(no => !this.kayit.get(no).bitis && this.liste.some(y => y.no === no));
    if (!uculan || this.son !== null && simdi > this.son) this.asama = 'bitti';
  }

  // Bitirenler süreye göre, ötekiler geçtiği kapıya göre (eşitse o kapıyı önce geçen önde).
  // "Hayatta kal" gibi kapı sayılan haritada herkes kapıya göre sıralanır.
  siralama() {
    const deger = no => ({no, ...this.kayit.get(no)});
    return this.katilan.filter(no => this.kayit.has(no)).map(deger).sort((a, b) => {
      const A = a.bitis?.bitti && !this.kapiSkoru, B = b.bitis?.bitti && !this.kapiSkoru;
      if (A || B) return A && B ? a.bitis.sonuc - b.bitis.sonuc : A ? -1 : 1;
      return b.gecilen - a.gecilen || a.an - b.an;
    }).map(x => ({no: x.no, gecilen: x.gecilen, bitti: !!x.bitis?.bitti, cikti: !!x.bitis, sonuc: x.bitis ? x.bitis.sonuc : null}));
  }

  // no numaralı yarışçıya giden paket. yt/yb: gidiş dönüş süresini ölçmesi için kendi damgası
  // ve onu burada ne kadar beklettiğimiz.
  paket(no, simdi) {
    const ben = this.liste.find(y => y.no === no);
    return {tip: 'oda', ben: no, yt: ben?.d ? ben.d.t : null, yb: ben ? simdi - ben.an : 0,
            harita: this.harita, asama: this.asama, no: this.no, katilan: this.katilan, kapiSkoru: this.kapiSkoru,
            kalan: this.basla - simdi, son: this.son === null || this.asama !== 'yaris' ? null : Math.max(0, this.son - simdi),
            sira: this.siralama(),
            yarisci: this.liste.map(y => ({no: y.no, bagli: y.bagli, uygun: this.uygun(y), telefon: !!y.d?.telefon, hazir: this.hazir(y),
              d: y.d && {t: y.d.t, k: y.d.k, arm: y.d.arm, gaz: y.d.gaz}}))};
  }
}

// Hakemden gelen paketi denetler. Bozuksa null.
function odaTemizle(p) {
  if (!p || p.tip !== 'oda' || !Number.isInteger(p.ben) || !Number.isInteger(p.no) || !sayi(p.kalan) || !sayi(p.yb) ||
      !['bekle', 'yaris', 'bitti'].includes(p.asama) || typeof p.harita !== 'string' ||
      !Array.isArray(p.katilan) || !Array.isArray(p.yarisci) || !Array.isArray(p.sira)) return null;
  const noOlur = n => Number.isInteger(n) && n >= 1 && n <= UZAK.EN_COK;
  if (!noOlur(p.ben)) return null;
  return {...p, son: sayi(p.son) ? p.son : null,
    sira: p.sira.filter(s => s && noOlur(s.no) && Number.isInteger(s.gecilen) && (s.sonuc === null || sayi(s.sonuc))),
    yarisci: p.yarisci.filter(y => y && noOlur(y.no)).map(y => ({...y,
      d: y.d && sayi(y.d.t) && Array.isArray(y.d.k) && y.d.k.length === 6 && y.d.k.every(sayi) ? y.d : null}))};
}

// --- Bu bilgisayarın yarışçısı: ne zaman yerde beklenir, ne zaman tur başlar ---
class Yarisci {
  constructor() { this.oda = null; this.basla = 0; this.yarisNo = 0; this.rtt = Infinity; this.arm = false;
                  this.bekler = false; this.devam = false; this.bitis = null; this.sira = -Infinity; }

  // Hakemden paket geldi. Başlangıç anını kendi saatimize çevirir: iki bilgisayarın saati
  // farklıdır, o yüzden saat değil "kalan süre" yollanır ve yoldaki gecikme düşülür.
  al(veri, simdi) {
    const p = odaTemizle(veri);
    if (!p) return false;
    if (p.yt !== null && p.yt < this.sira) return false;     // eski paket
    if (p.yt !== null) { this.sira = p.yt; this.rtt = Math.min(this.rtt, Math.max(0, simdi - p.yt - p.yb)); }
    const an = simdi + p.kalan - (Number.isFinite(this.rtt) ? this.rtt / 2 : 0);
    if (p.no !== this.yarisNo) { this.yarisNo = p.no; this.basla = an; this.devam = false; this.bitis = null; }
    else this.basla = Math.min(this.basla, an);              // gecikme hep geç gösterir: en erken tahmin en doğrusu
    this.oda = p;
    return true;
  }

  get katildi() { return !!this.oda && this.oda.asama === 'yaris' && this.oda.katilan.includes(this.oda.ben); }
  get yarista() { return this.katildi && !this.bitis; }

  // Her karede. bastan: drone başlangıca dönsün. bekle: motorlar açık ama yerde tut.
  // devam: yarış ortasında durup yeniden ARM etti, kaldığı yerden sürer (geri sayım yok).
  // saat: yarış saati BAŞLA'dan itibaren işler (herkes için aynı an).
  adim(arm, simdi) {
    const kenar = arm && !this.arm, git = this.basla + UZAK.GERI_SAYIM;
    let bastan = false;
    this.arm = arm;
    if (kenar) {
      this.devam = this.yarista && simdi >= this.basla;
      bastan = !this.devam || simdi < git;
      this.bekler = true;
    }
    if (!arm || this.yarista && simdi >= (this.devam ? git : this.basla)) this.bekler = false;
    return {bastan, bekle: this.bekler, devam: this.devam, saat: this.yarista && simdi >= git};
  }

  bitti(yaris) {     // Yaris nesnesi bitti (ya da süresi doldu)
    if (this.yarista) this.bitis = {yaris: this.yarisNo, bitti: !yaris.basarisiz, gecilen: yaris.gecilen, sonuc: yaris.sonuc};
  }

  durum({ucus: u, yaris, k, telefon, harita, imza}, simdi) {
    const y = v => Math.round(v * 100) / 100;
    return {tip: 'yarisci', t: simdi, k: [y(u.x), y(u.y), y(u.z), y(u.yon), y(u.pitch), y(u.roll)], arm: k.arm, gaz: Math.round(k.gaz),
            hazir: this.arm && this.bekler && !this.yarista, telefon, harita, imza,
            yaris: this.katildi ? this.yarisNo : 0, gecilen: yaris.gecilen, bitis: this.bitis};
  }
}

// Rakibin ağdan gelen konumlarını akıcı harekete çevirir. Paketler düzensiz aralıklarla
// gelir; gönderenin zaman damgasıyla dizilir ve GECIKME kadar geçmişten okunur.
class RakipYolu {
  constructor() { this.n = []; this.fark = Infinity; }
  ekle(t, k, simdi) {
    const son = this.n[this.n.length - 1];
    if (son && t === son.t) return;
    if (son && t < son.t) { if (son.t - t < 2) return; this.n = []; this.fark = Infinity; }   // eski paket / sayfa yenilendi
    this.fark = Math.min(this.fark, simdi - t);       // en az gecikmeli paket saat farkını verir
    this.n.push({t, k});
    if (this.n.length > 30) this.n.shift();
  }
  al(simdi) {
    if (!this.n.length) return null;
    const t = simdi - this.fark - UZAK.GECIKME, i = this.n.findIndex(x => x.t > t);
    if (i < 0) return this.n[this.n.length - 1].k;    // paket gecikti: son bilinen yerde dur
    if (i === 0) return this.n[0].k;
    const a = this.n[i - 1], b = this.n[i], u = (t - a.t) / (b.t - a.t);
    if (Math.hypot(b.k[0] - a.k[0], b.k[2] - a.k[2]) > 15) return b.k;                        // başa döndü: pist boyunca kayma
    return a.k.map((v, j) => {
      const f = j === 3 ? ((b.k[3] - v) % 360 + 540) % 360 - 180 : b.k[j] - v;                // yön: kısa taraftan dön
      return v + f * u;
    });
  }
}

if (typeof module !== 'undefined') module.exports = {UZAK, haritaImza, durumTemizle, odaTemizle, YarisOdasi, Yarisci, RakipYolu};
