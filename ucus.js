// Pistin çizimsiz kısmı: drone'un hareketi, kapılar, sayaç ve süre.
// Birimler metre, saniye, derece. Yer y = 0. Başlangıçta burun -z yönüne bakar.

const UCUS = {
  YERCEKIMI: 9.8,
  ACI_SURE: 0.12,      // sn. Drone'un istenen eğime ulaşma yavaşlığı.
  SURTUNME: 0.9,       // 1/sn. Hava direnci. Büyürse drone yavaşlar, kontrol kolaylaşır.
  TIRMANMA: 4,         // m/sn. %100 gazda tırmanma, %0 gazda alçalma hızı.
  DIKEY_SURE: 0.35,    // sn. Dikey hızın gaza uyma yavaşlığı.
  ASILI: 2.5,          // %50 gaza bu kadar yakınken yükseklik sabit kalır.
  TAVAN: 12, SINIR: 60,
};
const RAD = Math.PI / 180;

// yon: kapıdan geçiş yönü. 0 = ileri (-z), 90 = sağ (+x).   y: açıklığın ortası
const KAPILAR = [
  {x: 0,  y: 2,   z: -10, yon: 0},
  {x: 0,  y: 2.4, z: -22, yon: 0},
  {x: 8,  y: 2.8, z: -33, yon: 50},
  {x: 20, y: 2.8, z: -36, yon: 95},
  {x: 31, y: 3.4, z: -27, yon: 155},
  {x: 32, y: 2.6, z: -12, yon: 180},
  {x: 25, y: 2.2, z: 2,   yon: 220},
  {x: 11, y: 2,   z: 8,   yon: 265},
];
const KAPI_EN = 3.4, KAPI_BOY = 2.8;     // açıklık

// Basit fizik: telefonun eğimi hedef açıdır. Eğilen drone, itkisinin yatay parçası
// yüzünden o yöne hızlanır; düzelince hava direnci yavaşlatır.
// Kolaylık: gaz itki değil tırmanma hızıdır, %50'de drone havada asılı kalır.
class Ucus {
  constructor() { this.sifirla(); }

  sifirla() {
    this.x = this.y = this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.yon = this.pitch = this.roll = 0;   // yon sağa +, pitch burun yukarı +, roll sağa +
  }

  get hiz() { return Math.hypot(this.vx, this.vz); }

  adim(k, dt) {
    const U = UCUS;
    // Yerdeyken eğilip dönemez; ilk yarım metrede yavaş yavaş serbest kalır.
    const serbest = k.arm ? Math.min(1, this.y / 0.5) : 0;
    const yaklas = 1 - Math.exp(-dt / U.ACI_SURE);
    this.pitch += (k.pitch * serbest - this.pitch) * yaklas;
    this.roll += (k.roll * serbest - this.roll) * yaklas;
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
    if (this.y <= 0) { this.y = 0; this.vy = Math.max(0, this.vy); }
    if (this.y >= U.TAVAN) { this.y = U.TAVAN; this.vy = Math.min(0, this.vy); }
    for (const [p, v] of [['x', 'vx'], ['z', 'vz']])
      if (Math.abs(this[p]) > U.SINIR) { this[p] = Math.sign(this[p]) * U.SINIR; this[v] = 0; }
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
  return Math.abs(yana) <= KAPI_EN / 2 && Math.abs(y - kapi.y) <= KAPI_BOY / 2;
}

// Kapılar sırayla geçilir. Süre 1. kapıda başlar, son kapıda durur.
class Yaris {
  constructor(kapilar = KAPILAR) { this.kapilar = kapilar; this.sifirla(); }

  sifirla() { this.gecilen = 0; this.sure = 0; this.bitti = false; }

  // Olay olduysa 'kapi' ya da 'bitti' döner.
  adim(once, simdi, dt) {
    if (this.bitti) return null;
    if (this.gecilen > 0) this.sure += dt;
    if (!kapidanGecti(this.kapilar[this.gecilen], once, simdi)) return null;
    this.gecilen++;
    this.bitti = this.gecilen === this.kapilar.length;
    return this.bitti ? 'bitti' : 'kapi';
  }
}

if (typeof module !== 'undefined') module.exports = {UCUS, KAPILAR, KAPI_EN, KAPI_BOY, Ucus, Yaris, kapidanGecti};
