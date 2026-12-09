// El hareketlerini tanır. Telefonda çalışır, çünkü hareket 0,2 saniye sürüyor:
// Wi-Fi takılsa sunucu hareketin yarısını göremezdi.

const HAREKET = {
  BASLA: 3,          // m/s². Dikey ivme bunu geçince hareket başlamış sayılır.
  HIZ: 0.7,          // m/s. El bu hıza ulaşırsa kademe atar. Büyürse daha sert çekmek gerekir.
  SAKIN: 2,          // m/s². Bunun altı "el duruyor" demektir.
  SAKIN_SURE: 100,   // ms. Yeni hareketten önce el bu kadar durmalı.
  SALLA_IVME: 15,    // m/s². Sallamada her darbe en az bu kadar sert olmalı.
  SALLA_SAYI: 5,     // SALLA_SURE içinde bu kadar ters yönlü darbe = acil durdurma.
  SALLA_SURE: 1000,  // ms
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

// Gaz = telefonun ARM anına göre yüksekliği. Yüksekliği kamera ölçer (AR).
// Neden ivme değil: ivmeden yol hesabı denendi, hata birikip 1,5 saniyede
// onlarca santim kaydı. Kamera zemine baktığı için hata birikmez.
const YUKSEKLIK = {
  TAM: 0.60,           // m. Bu kadar kaldırınca gaz %100.
  OYNAMA: 3.5,         // %. Gaz, bundan küçük el oynamasında değişmez.
  OYNAMA_50: 6,        // %. Asılı kalma noktasında (%50) daha geniş: orada durmak kolay olsun.
  KAMERA_UST: 0.075,   // m. Kamera, telefonu tutan elden bu kadar üst kenara yakın (iki sürüşün kaydından: 10 ve 5 cm).
  KAMERA_SAG: 0.025,   // m. Ve bu kadar sağda.
  SICRAMA: 3,          // m/s. Bundan hızlı değişim el değil, kameranın yerini düzeltmesidir.
};

// Kamera telefonun üst ucunda: öne eğince el yerinde dursa da kamera alçalır ve
// gaz düşerdi. Eğimi bildiğimiz için kameranın değil elin yüksekliğini buluruz.
//   y: kameranın yüksekliği (m)     b, g: telefonun eğimi (beta, gamma, derece)
function elYuksekligi(y, b, g) {
  const R = Math.PI / 180;
  const ust = Math.sin(b * R), sag = -Math.cos(b * R) * Math.sin(g * R);   // kenarlar ne kadar yukarı bakıyor
  return y - YUKSEKLIK.KAMERA_UST * ust - YUKSEKLIK.KAMERA_SAG * sag;
}

class YukseklikGazi {
  constructor() { this.ayarla(0); }

  // Şu anki yükseklik bu gaza karşılık gelsin (ARM anında 0, kaydırıcıda onun değeri).
  ayarla(gaz) {
    this.gaz = gaz;
    this.h = gaz / 100 * YUKSEKLIK.TAM;
    this.y = null;
  }

  // y: kameranın ölçtüğü yükseklik (m), izleme yoksa null. t: ms. Gazı (%) döndürür.
  olc(y, t) {
    if (y === null) { this.y = null; return this.gaz; }      // göremiyor: gaz sabit
    // İzleme yeni geldiyse ya da sıçradıysa kaldığımız yükseklikten devam et.
    const sicradi = this.y !== null && Math.abs(y - this.y) > YUKSEKLIK.SICRAMA * Math.max(t - this.t, 16) / 1000;
    if (this.y === null || sicradi) this.taban = y - this.h;
    this.y = y;
    this.t = t;
    this.h = y - this.taban;
    const ham = Math.max(0, Math.min(100, this.h / YUKSEKLIK.TAM * 100));
    if (Math.abs(ham - this.gaz) > (this.gaz === 50 ? YUKSEKLIK.OYNAMA_50 : YUKSEKLIK.OYNAMA))
      this.gaz = Math.round(ham / 5) * 5;
    return this.gaz;
  }
}

// Sertçe sallama: kısa sürede, her seferinde ters yöne, çok sayıda sert darbe.
// Gaz hareketi de sert olabilir ama 1-3 darbede biter, o yüzden sayıyoruz.
class Sallama {
  constructor() { this.sifirla(); }
  sifirla() { this.son = null; this.zamanlar = []; }

  // ivme: yer çekimsiz ivme {x,y,z}, t: zaman (ms). Sallandıysa true döner.
  olc(ivme, t) {
    const {SALLA_IVME, SALLA_SAYI, SALLA_SURE} = HAREKET;
    if (Math.hypot(ivme.x, ivme.y, ivme.z) < SALLA_IVME) return false;
    this.zamanlar = this.zamanlar.filter(z => t - z <= SALLA_SURE);
    const s = this.zamanlar.length ? this.son : null;
    if (s && s.x * ivme.x + s.y * ivme.y + s.z * ivme.z >= 0) return false;   // aynı darbe
    this.son = {x: ivme.x, y: ivme.y, z: ivme.z};
    this.zamanlar.push(t);
    if (this.zamanlar.length < SALLA_SAYI) return false;
    this.sifirla();
    return true;
  }
}

if (typeof module !== 'undefined') module.exports = {HAREKET, YUKSEKLIK, dikeyIvme, elYuksekligi, GazHareketi, YukseklikGazi, Sallama};
