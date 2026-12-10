// Pistin çizimsiz kısmı: haritalar, drone'un hareketi, engeller, kapılar, sayaç ve süre.
// Birimler metre, saniye, derece. Yer y = 0. Başlangıçta burun -z yönüne bakar.
// Açı kontrolü için önce pid.js yüklenmeli (DonenEksen).

const UCUS = {
  YERCEKIMI: 9.8,
  SURTUNME: 0.9,       // 1/sn. Hava direnci. Büyürse drone yavaşlar, kontrol kolaylaşır.
  TIRMANMA: 4,         // m/sn. %100 gazda tırmanma, %0 gazda alçalma hızı.
  DIKEY_SURE: 0.35,    // sn. Dikey hızın gaza uyma yavaşlığı.
  ASILI: 2.5,          // %50 gaza bu kadar yakınken yükseklik sabit kalır.
  YARICAP: 0.5,        // m. Çarpışma için drone'un kaba boyu.
  TAVAN: 12, SINIR: 60,
};
const RAD = Math.PI / 180;
// Tarayıcıda pid.js önceden yüklenir; Node'daki testlerde burada alınır.
const PidEksen = typeof DonenEksen !== 'undefined' ? DonenEksen : require('./pid.js').DonenEksen;
const KAPI_EN = 3.4, KAPI_BOY = 2.8;     // varsayılan açıklık

// Kapılar: yon = geçiş yönü (0 = ileri (-z), 90 = sağ (+x)), y = açıklığın ortası.
// Engeller: kutu. x, z ortası; en (x boyu), derin (z boyu), boy (yükseklik), y = alt yüzü.
// alan: uçulabilen bölge. kapali: duvarları çizilir.
// zaman: zamana karşı yarış. Süre ilk kapıda başlar, her kapı süre ekler, biterse tur biter.
const HARITALAR = {
  egitim: {
    ad: {tr: 'Eğitim', en: 'Training'},
    aciklama: {tr: 'Geniş ve alçak kapılar, yumuşak dönüşler', en: 'Wide, low gates and gentle turns'},
    tavan: 12, alan: {xMin: -60, xMax: 60, zMin: -60, zMax: 60},
    kapilar: [
      {x: 0,  y: 2.2, z: -12, yon: 0,   en: 6, boy: 4},
      {x: 0,  y: 2.2, z: -26, yon: 0,   en: 6, boy: 4},
      {x: 8,  y: 2.5, z: -38, yon: 45,  en: 6, boy: 4},
      {x: 22, y: 2.5, z: -42, yon: 90,  en: 6, boy: 4},
    ],
    engeller: [],
  },
  yaris: {
    ad: {tr: 'Kapı yarışı', en: 'Gate race'},
    aciklama: {tr: '8 kapılık açık hava turu', en: '8-gate outdoor lap'},
    tavan: 12, alan: {xMin: -60, xMax: 60, zMin: -60, zMax: 60},
    kapilar: [
      {x: 0,  y: 2,   z: -10, yon: 0},
      {x: 0,  y: 2.4, z: -22, yon: 0},
      {x: 8,  y: 2.8, z: -33, yon: 50},
      {x: 20, y: 2.8, z: -36, yon: 95},
      {x: 31, y: 3.4, z: -27, yon: 155},
      {x: 32, y: 2.6, z: -12, yon: 180},
      {x: 25, y: 2.2, z: 2,   yon: 220},
      {x: 11, y: 2,   z: 8,   yon: 265},
    ],
    engeller: [],
  },
  kapali: {
    ad: {tr: 'Kapalı salon', en: 'Indoor hall'},
    aciklama: {tr: 'Dar kapılar, duvar ve direkler; çarpınca durursun', en: 'Narrow gates, walls and pillars; crashing stops you'},
    tavan: 5, kapali: true, alan: {xMin: -9, xMax: 9, zMin: -36, zMax: 4},
    kapilar: [
      {x: 4.5,  y: 1.6, z: -6,  yon: 0,   en: 2.8, boy: 2.2},
      {x: 4.5,  y: 2.4, z: -16, yon: 0,   en: 2.8, boy: 2.2},
      {x: 4.5,  y: 1.6, z: -25, yon: 0,   en: 2.8, boy: 2.2},
      {x: 0,    y: 2.2, z: -32, yon: 270, en: 2.8, boy: 2.2},
      {x: -4.5, y: 2,   z: -22, yon: 180, en: 2.8, boy: 2.2},
      {x: -4.5, y: 1.6, z: -10, yon: 180, en: 2.8, boy: 2.2},
    ],
    engeller: [
      {x: 0,    z: -17,  en: 0.4, derin: 22, y: 0, boy: 5},     // ortadaki ayırıcı duvar
      {x: 7.6,  z: -11,  en: 1,   derin: 1,  y: 0, boy: 5},     // direkler
      {x: 1.6,  z: -20.5, en: 1,  derin: 1,  y: 0, boy: 5},
      {x: -7.6, z: -16,  en: 1,   derin: 1,  y: 0, boy: 5},
      {x: -1.6, z: -27,  en: 1,   derin: 1,  y: 0, boy: 5},
      {x: 4.5,  z: -20.5, en: 4,  derin: 0.4, y: 3.4, boy: 1.6}, // tavandan sarkan kiriş: altından geç
    ],
  },
  zaman: {
    ad: {tr: 'Zamana karşı', en: 'Time attack'},
    aciklama: {tr: '15 sn ile başla, her kapı +8 sn. Süre biterse tur biter', en: 'Start with 15 s, each gate +8 s. Run out and the lap ends'},
    tavan: 12, alan: {xMin: -40, xMax: 40, zMin: -110, zMax: 20},
    zaman: {baslangic: 15, kapiBasina: 8},   // otomatik pilotla seçildi, gerçek oyunla ayarlanacak
    kapilar: [
      {x: 0,  y: 2,   z: -10, yon: 0},
      {x: 6,  y: 2.5, z: -22, yon: 25},
      {x: -4, y: 3,   z: -34, yon: 335},
      {x: 6,  y: 2.5, z: -46, yon: 25},
      {x: -4, y: 2,   z: -58, yon: 335},
      {x: 6,  y: 3.5, z: -70, yon: 25},
      {x: -4, y: 2.5, z: -82, yon: 335},
      {x: 2,  y: 2,   z: -94, yon: 0},
    ],
    engeller: [],
  },
};
const KAPILAR = HARITALAR.yaris.kapilar;   // eski kod ve testler için

const kapiEn = k => k.en ?? KAPI_EN, kapiBoy = k => k.boy ?? KAPI_BOY;

// Basit fizik: telefonun eğimi hedef açıdır. Drone o açıyı PID ile yakalar (pid.js).
// Eğilen drone, itkisinin yatay parçası yüzünden o yöne hızlanır; düzelince hava
// direnci yavaşlatır. Kolaylık: gaz itki değil tırmanma hızıdır, %50'de asılı kalır.
class Ucus {
  constructor(harita = HARITALAR.yaris) {
    this.harita = harita;
    this.eksenP = new PidEksen(); this.eksenR = new PidEksen();
    this.sifirla();
  }

  sifirla() {
    this.x = this.y = this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.yon = this.pitch = this.roll = 0;   // yon sağa +, pitch burun yukarı +, roll sağa +
    this.eksenP.sifirla(); this.eksenR.sifirla();
    this.carpma = 0;                          // kaç kez çarptı (ses ve titreşim için)
  }

  get hiz() { return Math.hypot(this.vx, this.vz); }

  adim(k, dt) {
    const U = UCUS, H = this.harita;
    // Yerdeyken eğilip dönemez; ilk yarım metrede yavaş yavaş serbest kalır.
    const serbest = k.arm ? Math.min(1, this.y / 0.5) : 0;
    if (!k.arm && this.y <= 0) { this.eksenP.sifirla(); this.eksenR.sifirla(); }   // yerde düz yatar
    this.pitch = this.eksenP.adim(k.pitch * serbest, dt);
    this.roll = this.eksenR.adim(k.roll * serbest, dt);
    this.yon += k.yaw * serbest * dt;

    if (k.arm) {
      const ileri = -U.YERCEKIMI * Math.tan(this.pitch * RAD);
      const saga = U.YERCEKIMI * Math.tan(this.roll * RAD);
      const s = Math.sin(this.yon * RAD), c = Math.cos(this.yon * RAD);
      this.vx += (ileri * s + saga * c) * dt;
      this.vz += (-ileri * c + saga * s) * dt;
      const g = k.gaz - 50;
      const hedef = Math.abs(g) <= U.ASILI ? 0 : g / 50 * U.TIRMANMA;
      this.vy += (hedef - this.vy) * (1 - Math.exp(-dt / U.DIKEY_SURE));
    } else {
      this.vy -= U.YERCEKIMI * dt;           // motor kapalı: düşer
    }
    const direnc = Math.exp(-dt * (this.y > 0 ? U.SURTUNME : 8));
    this.vx *= direnc;
    this.vz *= direnc;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    const tavan = H.tavan ?? U.TAVAN;
    if (this.y <= 0) { this.y = 0; this.vy = Math.max(0, this.vy); }
    if (this.y >= tavan - (H.kapali ? U.YARICAP : 0)) { this.y = tavan - (H.kapali ? U.YARICAP : 0); this.vy = Math.min(0, this.vy); }
    this.sinirlar();
    for (const e of H.engeller || []) this.engel(e);
  }

  // Alanın kenarı: kapalı salonda duvar (çarpma), açık havada görünmez sınır.
  sinirlar() {
    const a = this.harita.alan, r = this.harita.kapali ? UCUS.YARICAP : 0;
    for (const [p, v, az, cok] of [['x', 'vx', a.xMin, a.xMax], ['z', 'vz', a.zMin, a.zMax]]) {
      if (this[p] < az + r || this[p] > cok - r) {
        if (this.harita.kapali && Math.abs(this[v]) > 0.5) this.carpma++;
        this[p] = Math.max(az + r, Math.min(cok - r, this[p]));
        this[v] = 0;
      }
    }
  }

  // Kutu engel: drone içine girdiyse en yakın yüzeyden dışarı it, o yöndeki hızı sıfırla.
  engel(e) {
    const r = UCUS.YARICAP;
    const yakin = (d, orta, yari) => Math.max(orta - yari, Math.min(orta + yari, d));
    const cx = yakin(this.x, e.x, e.en / 2), cz = yakin(this.z, e.z, e.derin / 2);
    const cy = yakin(this.y, e.y + e.boy / 2, e.boy / 2);
    const dx = this.x - cx, dy = this.y - cy, dz = this.z - cz;
    const uzak = Math.hypot(dx, dy, dz);
    if (uzak >= r) return;
    if (uzak < 1e-6) {                        // merkez kutunun içinde: en kısa yoldan çık
      const secenek = [
        [e.x - e.en / 2 - r - this.x, 'x', 'vx'], [e.x + e.en / 2 + r - this.x, 'x', 'vx'],
        [e.z - e.derin / 2 - r - this.z, 'z', 'vz'], [e.z + e.derin / 2 + r - this.z, 'z', 'vz']];
      const [fark, p, v] = secenek.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))[0];
      if (Math.abs(this[v]) > 0.5) this.carpma++;
      this[p] += fark; this[v] = 0;
      return;
    }
    const nx = dx / uzak, ny = dy / uzak, nz = dz / uzak;
    this.x = cx + nx * r; this.y = cy + ny * r; this.z = cz + nz * r;
    const icine = this.vx * nx + this.vy * ny + this.vz * nz;   // engele doğru hız
    if (icine < -0.5) this.carpma++;          // sürtünerek kaymak çarpma sayılmaz
    if (icine < 0) { this.vx -= icine * nx; this.vy -= icine * ny; this.vz -= icine * nz; }
  }
}

// Drone bir karede "once" noktasından "simdi" noktasına gitti: kapıdan geçti mi?
function kapidanGecti(kapi, once, simdi) {
  const s = Math.sin(kapi.yon * RAD), c = Math.cos(kapi.yon * RAD);
  const ileri = p => (p.x - kapi.x) * s - (p.z - kapi.z) * c;
  const a = ileri(once), b = ileri(simdi);
  if (!(a < 0 && b >= 0)) return false;      // düzlemi doğru yönde kesmedi
  const o = a / (a - b);
  const x = once.x + (simdi.x - once.x) * o, z = once.z + (simdi.z - once.z) * o;
  const y = once.y + (simdi.y - once.y) * o;
  const yana = (x - kapi.x) * c + (z - kapi.z) * s;
  return Math.abs(yana) <= kapiEn(kapi) / 2 && Math.abs(y - kapi.y) <= kapiBoy(kapi) / 2;
}

// Kapılar sırayla geçilir. Süre 1. kapıda başlar, son kapıda durur.
// Zamana karşı haritada "kalan" süre de tutulur; sıfırlanırsa tur başarısız biter.
class Yaris {
  constructor(harita = HARITALAR.yaris) {
    this.harita = Array.isArray(harita) ? {kapilar: harita} : harita;   // testler kapı listesi verebilir
    this.kapilar = this.harita.kapilar;
    this.sifirla();
  }

  sifirla() {
    this.gecilen = 0; this.sure = 0; this.bitti = false; this.basarisiz = false;
    this.kalan = this.harita.zaman ? this.harita.zaman.baslangic : null;
  }

  // Olay olduysa 'kapi', 'bitti' ya da 'sure' (zaman doldu) döner.
  adim(once, simdi, dt) {
    if (this.bitti) return null;
    if (this.gecilen > 0) {
      this.sure += dt;
      if (this.kalan !== null) {
        this.kalan -= dt;
        if (this.kalan <= 0) { this.kalan = 0; this.bitti = this.basarisiz = true; return 'sure'; }
      }
    }
    if (!kapidanGecti(this.kapilar[this.gecilen], once, simdi)) return null;
    if (this.kalan !== null && this.gecilen > 0) this.kalan += this.harita.zaman.kapiBasina;
    this.gecilen++;
    this.bitti = this.gecilen === this.kapilar.length;
    return this.bitti ? 'bitti' : 'kapi';
  }
}

if (typeof module !== 'undefined') module.exports = {UCUS, HARITALAR, KAPILAR, KAPI_EN, KAPI_BOY, Ucus, Yaris, kapidanGecti};
