// Kumanda mantığı: telefonun eğiminden drone komutu üretir, ARM ve failsafe kararını verir.
// server.py içindeki Kumanda sınıfının aynısıdır. Tek cihaz modunda sunucu olmadığı için
// bu kurallar telefonda çalışır. Birini değiştirirsen ötekini de değiştir.
// Zaman birimi saniye.

const KUMANDA_AYAR = {
  MAKS_ACI: 30,      // derece. Komut bunu asla geçmez.
  OLU_BOLGE: 3,      // derece. Bundan küçük eğim 0 sayılır.
  YUMUSATMA: 0.10,   // saniye. Büyürse daha sakin ama daha gecikmeli olur.
  EGRI: 1,           // 1 = doğrusal. 1'den büyükse ortada yumuşak, uçta sert (üstel): acemi için.
  OLCEK: 1,          // Eğim bununla çarpılır: rahat eğim aralığı küçük olan biri 1'den büyük yapar.
  // İki aşamalı failsafe. Neden: kısa bir takılma drone'u düşürmesin,
  // ama gerçek kopmada motorlar yine dursun.
  DUZLE: 0.3,        // saniye. Bu kadar veri gelmezse drone düz durur, gaz aynı kalır.
  KES: 1.0,          // saniye. Bu kadar veri gelmezse motorlar kesilir.
  YAW_HIZI: 90,      // derece/saniye. En yüksek dönüş hızı (düğme hep bunu kullanır).
  YON_OLU: 10,       // derece. Bundan az çevirme dönüş sayılmaz.
  YON_MAKS: 45,      // derece. Bu kadar çevirince dönüş en yüksek hıza ulaşır.
  DUZ_SURE: 2,       // saniye. Telefon bu kadar düz tutulunca motorlar açılır.
  DUZ_ACI: 8,        // derece. Bundan az eğim "düz" sayılır.
  ONCE_EGIK: 15,     // derece. Düz tutmadan önce telefon bu kadar eğilmiş olmalı.
  EL_TITREME: 0.2,   // derece. Eldeki telefon her saniye en az bu kadar oynar, masadaki oynamaz.
};

const DERECE = 180 / Math.PI;

// Tarayıcının açılarını (beta, gamma) zıplamayan pitch ve roll'a çevirir.
// Neden: telefon yana 90 dereceyi geçince gamma +90'dan -90'a atlar ve drone
// aniden ters yöne yatardı. Yukarı yönü hesaplayınca bu atlama kaybolur.
function egimCoz(b, g) {
  b /= DERECE; g /= DERECE;
  const saga = Math.cos(b) * Math.sin(g), one = Math.sin(b), yukari = Math.cos(b) * Math.cos(g);
  const yatay = Math.hypot(saga, one);
  if (yatay < 1e-9) return [0, 0];
  const toplam = Math.atan2(yatay, yukari) * DERECE;      // düzden toplam sapma
  return [toplam * one / yatay, toplam * saga / yatay];
}

// Telefonun üst kenarının baktığı yön (derece, sola dönünce artar).
// Telefon neredeyse dikse yön belirsizdir, null döner.
function yonCoz(a, b) {
  const kb = Math.cos(b / DERECE);
  if (Math.abs(kb) < 0.3) return null;
  a /= DERECE;
  return Math.atan2(Math.sin(a) * kb, Math.cos(a) * kb) * DERECE;
}

// Sıfır yönünden sapmayı dönüş hızına çevirir (sağa +).
function yonDonus(sapma) {
  const A = KUMANDA_AYAR;
  const oran = Math.max(0, Math.min(1, (Math.abs(sapma) - A.YON_OLU) / (A.YON_MAKS - A.YON_OLU)));
  return Math.sign(sapma) * oran * A.YAW_HIZI;
}

const sinirla = aci => Math.max(-KUMANDA_AYAR.MAKS_ACI, Math.min(KUMANDA_AYAR.MAKS_ACI, aci));

// Küçük eğimi 0 yapar. Kalanı 0..MAKS_ACI arasına yayar.
// Neden yayıyoruz: yoksa komut 3 derecede 0'dan 3'e aniden zıplardı.
function oluBolge(aci) {
  const {OLU_BOLGE, MAKS_ACI} = KUMANDA_AYAR;
  if (Math.abs(aci) <= OLU_BOLGE) return 0;
  const oran = (Math.abs(aci) - OLU_BOLGE) / (MAKS_ACI - OLU_BOLGE);
  return Math.sign(aci) * Math.pow(oran, KUMANDA_AYAR.EGRI) * MAKS_ACI;
}

// Tek eksenin (pitch veya roll) filtresi. Önceki değeri hatırlar.
class Eksen {
  constructor() { this.deger = null; this.zaman = null; }

  guncelle(ham, simdi) {
    const hedef = sinirla(ham);
    if (this.deger === null) this.deger = hedef;          // ilk ölçüm: yumuşatacak geçmiş yok
    else {
      // Yeni ölçüme doğru bir miktar yaklaş. Miktar geçen süreye bağlı,
      // çünkü ölçümler hep aynı hızda gelmiyor.
      const k = 1 - Math.exp(-(simdi - this.zaman) / KUMANDA_AYAR.YUMUSATMA);
      this.deger += k * (hedef - this.deger);
    }
    this.zaman = simdi;
    return oluBolge(this.deger);
  }
}

const sayi = x => {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new TypeError('sayı değil');
  return x;
};

// Telefondan gelen her şeyi toplar, drone'a gidecek son komutu üretir.
//   olay(yazi): önemli olaylar için (ARM, durma, veri kesilmesi). İsteğe bağlı.
class Kumanda {
  constructor(olay = () => {}) {
    this.olay = olay;
    this.son = -Infinity;            // son ölçümün zamanı
    this.arm = false;
    this.neden = 'Sensör bekleniyor';
    this.kesildi = false;            // veri kesildi, dönmesi bekleniyor
    this.hareketArm = true;          // düz tutarak ARM açık mı?
    // ARM'ı engelleyen dış bir durum varsa nedenini döndürür (iki cihaz modunda:
    // bilgisayara bağlı değilken motor açılmasın). Yoksa null.
    this.armEngeli = () => null;
    this.olcumSifirla(0);
    this.sifirla();
  }

  olcumSifirla(simdi) {
    this.armZamani = simdi;
    this.enUzun = 0;                 // ARM'lıyken iki ölçüm arası en uzun boşluk
    this.uzunSayisi = 0;             // 100 ms'yi geçen boşluk sayısı
  }

  sifirla() {
    this.eksenP = new Eksen(); this.eksenR = new Eksen();
    this.pitch = this.roll = this.gaz = this.yaw = 0;
    this.yon = null;                 // telefonun son yönü
    this.sapma = 0;                  // ARM anından beri ne kadar çevrildi (sağa +)
    this.egildi = false;             // düz tutmadan önce eğildi mi?
    this.duz = null;                 // düz tutmanın başladığı zaman
  }

  durdur(neden) {
    if (this.arm) {
      this.olay(`MOTORLAR DURDU: ${neden} | ARM süresi ${(this.son - this.armZamani).toFixed(1)} sn,` +
                ` en uzun boşluk ${(this.enUzun * 1000).toFixed(0)} ms, 100 ms üstü ${this.uzunSayisi} kez`);
      // Neden kapatıyoruz: durdurduktan sonra telefonu elde evirip çevirmek
      // motorları yeniden açıyordu. Ekrandaki düğmeyle geri açılır.
      this.hareketArm = false;
    }
    this.arm = false;
    this.neden = neden;
  }

  canli(simdi) {
    return simdi - this.son <= (this.arm ? KUMANDA_AYAR.KES : KUMANDA_AYAR.DUZLE);
  }

  kontrol(simdi) {
    if (!this.arm || simdi - this.son <= KUMANDA_AYAR.DUZLE) return;
    if (!this.kesildi) {
      this.olay('VERİ YOK: drone düz tutuluyor, gaz aynı');
      this.kesildi = true;
    }
    if (!this.canli(simdi)) this.durdur('Sensör verisi kesildi (failsafe)');
  }

  // Yeni ölçüm: d = {b, g, a, gaz, yaw}. a yoksa null. Bozuksa hiçbir şey değişmeden hata verir.
  paket(d, simdi) {
    const b = sayi(d.b), g = sayi(d.g), gaz = sayi(d.gaz), yaw = sayi(d.yaw);
    const a = d.a === null || d.a === undefined ? null : sayi(d.a);
    this.kontrol(simdi);             // önce bak: bu ölçüm çok mu geç geldi?
    if (this.son === -Infinity) this.neden = 'Hazır, ARM bekleniyor';
    const bosluk = simdi - this.son;
    if (this.kesildi) {
      this.olay(`VERİ GERİ GELDİ: kesinti ${(bosluk * 1000).toFixed(0)} ms`);
      this.kesildi = false;
      if (this.arm) {
        // Drone şu an düz. Eski eğime zıplamasın, 0'dan yumuşakça dönsün.
        for (const e of [this.eksenP, this.eksenR]) { e.deger = 0; e.zaman = simdi; }
      }
    }
    if (this.arm) {
      this.enUzun = Math.max(this.enUzun, bosluk);
      this.uzunSayisi += bosluk > 0.1;
    }
    this.son = simdi;
    const [hamPitch, hamRoll] = egimCoz(b, g);
    this.pitch = this.eksenP.guncelle(hamPitch * KUMANDA_AYAR.OLCEK, simdi);
    this.roll = this.eksenR.guncelle(hamRoll * KUMANDA_AYAR.OLCEK, simdi);
    this.gaz = Math.max(0, Math.min(100, gaz));
    const yon = a === null ? null : yonCoz(a, b);
    if (yon !== null) {
      if (this.yon !== null) {
        // Farkları topluyoruz: 359'dan 0'a geçiş ya da yarım turdan
        // fazla çevirme dönüşü aniden ters yöne atlatmasın.
        this.sapma -= ((yon - this.yon + 180) % 360 + 360) % 360 - 180;
      }
      this.yon = yon;
    }
    if (yaw) this.yaw = Math.max(-1, Math.min(1, yaw)) * KUMANDA_AYAR.YAW_HIZI;   // yedek düğme öncelikli
    else this.yaw = yon === null ? 0 : yonDonus(this.sapma);
    this.duzTutma(b, g, Math.hypot(hamPitch, hamRoll), bosluk, simdi);
  }

  // Telefon 2 saniye düz tutulursa ARM ister. Yanlışlıkla açılmasın diye:
  // durunca kapanır, önce eğilmesini ister, masadaki telefonu saymaz.
  duzTutma(b, g, egim, bosluk, simdi) {
    const A = KUMANDA_AYAR;
    if (this.arm || !this.hareketArm) { this.duz = null; this.egildi = false; return; }
    if (egim > A.ONCE_EGIK) this.egildi = true;
    if (egim > A.DUZ_ACI || !this.egildi || bosluk > A.DUZLE) { this.duz = null; return; }
    if (this.duz === null) { this.duz = simdi; this.duzSaniye = 0; this.duzOlcum = []; }
    this.duzOlcum.push([b, g]);
    if (simdi - this.duz < this.duzSaniye + 1) return;
    // Bir saniye daha doldu: bu saniyede telefon elde miydi?
    const oynama = Math.max(...[0, 1].map(i => {
      const x = this.duzOlcum.map(o => o[i]);
      return Math.max(...x) - Math.min(...x);
    }));
    this.duzSaniye++;
    this.duzOlcum = [[b, g]];
    if (oynama < A.EL_TITREME) this.duz = null;           // masada duruyor, baştan say
    else if (this.duzSaniye >= A.DUZ_SURE) {
      this.duz = null; this.egildi = false;
      this.armIste(simdi, 'düz tutma');
    }
  }

  armIste(simdi, nasil = 'düğme') {
    this.kontrol(simdi);
    const engel = this.arm ? null : this.armEngeli();
    if (!this.canli(simdi)) {
      if (!this.arm) this.neden = 'ARM olmadı: sensör verisi gelmiyor';
    } else if (engel) {
      this.neden = 'ARM olmadı: ' + engel;
    } else if (this.gaz > 0) {
      if (!this.arm) this.neden = 'ARM olmadı: önce gazı 0 yap';
    } else {
      if (!this.arm) {
        this.olcumSifirla(simdi);
        this.sapma = this.yaw = 0;   // şu anki yön artık sıfır
        this.olay(`ARM: motorlar açık (${nasil})`);
      }
      this.arm = true;
      this.neden = 'Motorlar açık';
    }
  }

  // Drone'a gidecek komut. ARM değilse gaz ve dönüş her zaman 0.
  komut(simdi) {
    this.kontrol(simdi);
    const duz = this.arm && this.kesildi;                 // 1. aşama: veri yok, düz dur
    let neden = this.neden;
    if (duz) neden = 'Sinyal yok, düz tutuluyor';
    else if (this.duz !== null && this.canli(simdi))
      neden = `ARM için düz tut: ${Math.max(0, KUMANDA_AYAR.DUZ_SURE - (simdi - this.duz)).toFixed(1)} sn`;
    const yuvarla = (x, n) => Math.round(x * 10 ** n) / 10 ** n || 0;   // || 0: -0 olmasın
    return {arm: this.arm, neden, hareketArm: this.hareketArm,
            pitch: duz ? 0 : yuvarla(this.pitch, 2),
            roll: duz ? 0 : yuvarla(this.roll, 2),
            gaz: this.arm ? this.gaz : 0,
            yaw: this.arm && !duz ? yuvarla(this.yaw, 1) : 0,
            sapma: this.arm ? yuvarla(this.sapma, 1) : 0};
  }
}

if (typeof module !== 'undefined') module.exports = {KUMANDA_AYAR, egimCoz, yonCoz, Kumanda};
