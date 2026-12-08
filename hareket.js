// El hareketlerini tanır. Telefonda çalışır, çünkü hareket 0,2 saniye sürüyor:
// Wi-Fi takılsa sunucu hareketin yarısını göremezdi.

const HAREKET = {
  BASLA: 3,          // m/s². Dikey ivme bunu geçince hareket başlamış sayılır.
  HIZ: 0.9,          // m/s. El bu hıza ulaşırsa kademe atar. Büyürse daha sert çekmek gerekir.
  SAKIN: 2,          // m/s². Bunun altı "el duruyor" demektir.
  SAKIN_SURE: 150,   // ms. Yeni hareketten önce el bu kadar durmalı.
  TERS_BEKLE: 800,   // ms. Kademeden sonra ters yön bu süre sayılmaz (el geri dönüyor).
};

// Yer çekimi yönündeki ivme, yukarı +. Telefon eğik tutulsa da doğru çıkar.
//   ivme: yer çekimsiz ivme     toplam: yer çekimi dahil ivme
function dikeyIvme(ivme, toplam) {
  if (!ivme || !toplam || ivme.x === null || toplam.x === null) return null;
  const x = toplam.x - ivme.x, y = toplam.y - ivme.y, z = toplam.z - ivme.z;
  const boy = Math.hypot(x, y, z);
  return boy < 5 ? null : (ivme.x * x + ivme.y * y + ivme.z * z) / boy;
}

// Eli yukarı çekince ivme önce +, dururken - olur; aşağıda tersi. Yani yönü İLK
// itme söyler. İvmeyi toplayıp hıza bakıyoruz: ekrana dokunma da büyük ivme
// yapar ama çok kısa sürdüğü için hız kazandırmaz ve elenir.
class GazHareketi {
  constructor() { this.sifirla(); }

  sifirla() {
    this.durum = 'bekle';               // bekle -> hazir -> itme -> bekle
    this.sakinden = null;
    this.onceki = null;
    this.sonYon = 0;
    this.sonZaman = -1e9;
  }

  // a: dikey ivme, t: zaman (ms). Hareket bitince {yon, tepe, hiz} döner.
  // yon: +1 yukarı, -1 aşağı, 0 = hareket vardı ama sayılmadı.
  olc(a, t) {
    const dt = this.onceki === null ? 0 : Math.min(t - this.onceki, 50) / 1000;
    this.onceki = t;

    if (this.durum === 'bekle') {
      if (Math.abs(a) > this.ayar.SAKIN) this.sakinden = null;
      else if (this.sakinden === null) this.sakinden = t;
      else if (t - this.sakinden >= this.ayar.SAKIN_SURE) this.durum = 'hazir';
      return null;
    }
    if (this.durum === 'hazir') {
      if (Math.abs(a) < this.ayar.BASLA) return null;
      this.durum = 'itme';
      this.isaret = Math.sign(a);
      this.hiz = this.tepe = 0;
    }
    this.hiz += a * this.isaret * dt;
    this.tepe = Math.max(this.tepe, a * this.isaret);
    const yeterli = this.hiz >= this.ayar.HIZ;
    if (!yeterli && a * this.isaret > 0) return null;      // itme sürüyor

    this.durum = 'bekle';
    this.sakinden = null;
    const donus = this.isaret === -this.sonYon && t - this.sonZaman < this.ayar.TERS_BEKLE;
    const yon = yeterli && !donus ? this.isaret : 0;
    if (yon) { this.sonYon = yon; this.sonZaman = t; }
    return {yon, tepe: this.tepe, hiz: this.hiz};
  }
}
GazHareketi.prototype.ayar = HAREKET;

if (typeof module !== 'undefined') module.exports = {HAREKET, dikeyIvme, GazHareketi};
