// Açı kontrolü: pid_sim.py'deki PID'in ve motor modelinin JavaScript sürümü.
// Sanal drone eğimi "anında" almaz: istenen açıyı, gerçek drone'daki gibi
// iki motorun hız farkıyla ve PID kontrolcüsüyle yakalar.
// Katsayılar pid_ayarla.py'nin simülasyonda bulduğu değerler; gerçek drone'da yeniden ayarlanacak.

const PID_AYAR = {
  KP: 2.1, KI: 2.6, KD: 0.36,
  MAKS_I: 15,          // %. I en fazla bu kadar güç ekleyebilir (birikip taşmasın).
  MAKS_DUZELTME: 50,   // %. Motor farkı bundan büyük olamaz.
  MOTOR_GECIKME: 0.05, // sn. Motor istenen hıza anında çıkamaz.
  MOTOR_ETKI: 20,      // motorlar arası her %1 fark kaç derece/sn² ivme yapar
  SURTUNME: 0.3,       // havanın dönüşü yavaşlatması
  ADIM: 0.002,         // sn. Gerçek drone'daki gibi 500 Hz.
};

class PID {
  constructor(kp = PID_AYAR.KP, ki = PID_AYAR.KI, kd = PID_AYAR.KD) {
    this.kp = kp; this.ki = ki; this.kd = kd;
    this.i = 0;
  }

  // hedef ve aci derece, donusHizi derece/sn. Motor farkı düzeltmesini (%) döndürür.
  hesapla(hedef, aci, donusHizi, dt) {
    const hata = hedef - aci;
    const p = this.kp * hata;                     // hata büyükse güçlü düzelt
    // I: kalan hatayı zamanla biriktirir. Sınır koymazsak sonsuza kadar birikir.
    this.i = this.ki ? Math.max(-PID_AYAR.MAKS_I, Math.min(PID_AYAR.MAKS_I, this.i + this.ki * hata * dt)) : 0;
    const d = -this.kd * donusHizi;               // hızlı dönüyorsa frenle
    return p + this.i + d;
  }
}

// Tek eksen (pitch ya da roll): iki motor, aradaki fark eğimi döndürür.
class DonenEksen {
  constructor() { this.sifirla(); }

  // etki: motorların gücü (1 = normal). Drone çeşitleri bununla hızlı ya da yavaş tepki verir.
  sifirla() { this.aci = 0; this.hiz = 0; this.fark = 0; this.pid = new PID(); this.etki = this.etki ?? 1; }

  // hedef: istenen açı (derece). dt kadar ilerler (küçük adımlarla).
  adim(hedef, dt) {
    const A = PID_AYAR;
    for (let kalan = dt; kalan > 1e-9; kalan -= A.ADIM) {
      const h = Math.min(A.ADIM, kalan);
      const d = Math.max(-A.MAKS_DUZELTME, Math.min(A.MAKS_DUZELTME, this.pid.hesapla(hedef, this.aci, this.hiz, h)));
      // Bir motor +d, öteki -d: fark 2d'ye gecikmeyle yaklaşır.
      this.fark += (2 * d - this.fark) * (1 - Math.exp(-h / A.MOTOR_GECIKME));
      this.hiz += (A.MOTOR_ETKI * this.etki * this.fark - A.SURTUNME * this.hiz) * h;
      this.aci += this.hiz * h;
    }
    return this.aci;
  }
}

if (typeof module !== 'undefined') module.exports = {PID_AYAR, PID, DonenEksen};
