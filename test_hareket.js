// Hareket tanımanın testleri (telefon gerekmez).  Çalıştır:  node test_hareket.js
const test = require('node:test');
const assert = require('node:assert');
const {YUKSEKLIK, dikeyIvme, elYuksekligi, GazHareketi, YukseklikGazi, Sallama} = require('./app/hareket.js');

// Saniyede 60 ölçüm veren sahte el. Duran el bir mesafeyi T saniyede gidip durur.
class El {
  constructor() { this.h = new GazHareketi(); this.t = 0; this.yonler = []; this.dur(0.5); }
  ver(a) {
    this.t += 1000 / 60;
    const s = this.h.olc(a, this.t);
    if (s && s.yon) this.yonler.push(s.yon);
  }
  dur(sn) { for (let i = 0; i < sn * 60; i++) this.ver(0.3 * Math.sin(i)); return this; }
  git(metre, sn) {
    const n = Math.round(sn * 60), tepe = 2 * Math.PI * metre / sn ** 2;
    for (let i = 0; i < n; i++) this.ver(tepe * Math.sin(2 * Math.PI * (i + 0.5) / n));
    return this;
  }
}

test('hızlı yukarı +1, hızlı aşağı -1', () => {
  assert.deepEqual(new El().git(0.25, 0.3).dur(1).yonler, [1]);
  assert.deepEqual(new El().git(-0.25, 0.3).dur(1).yonler, [-1]);
});
test('yukarı çekip eli yavaşça indirmek tek kademe', () => {
  assert.deepEqual(new El().git(0.25, 0.3).dur(0.3).git(-0.25, 1).dur(1).yonler, [1]);
});
test('eli hemen ve hızlı geri getirmek de tek kademe', () => {
  assert.deepEqual(new El().git(0.25, 0.3).dur(0.2).git(-0.25, 0.35).dur(1).yonler, [1]);
});
test('üç kez çekmek üç kademe', () => {
  const el = new El();
  for (let i = 0; i < 3; i++) el.git(0.25, 0.3).dur(0.25).git(-0.25, 0.6).dur(0.4);
  assert.deepEqual(el.yonler, [1, 1, 1]);
});
test('bekledikten sonra ters yön sayılır', () => {
  assert.deepEqual(new El().git(0.25, 0.3).dur(1).git(-0.25, 0.3).dur(1).yonler, [1, -1]);
});
test('yavaş hareket sayılmaz', () => {
  assert.deepEqual(new El().git(0.3, 1).dur(0.5).git(-0.3, 1).dur(1).yonler, []);
});
test('ekrana dokunma darbesi sayılmaz', () => {
  const el = new El();
  for (const a of [15, -12, 6, -4]) el.ver(a);
  assert.deepEqual(el.dur(1).yonler, []);
});
// Yükseklik: saniyede 30 kare veren sahte kamera, elde 5 mm titreme.
class Kamera {
  constructor(y = 1) { this.g = new YukseklikGazi(); this.t = 0; this.y = y; this.kayma = 0; this.bekle(0.2); }
  kare(y) { this.t += 33; return this.g.olc(y, this.t); }
  bekle(sn) {
    let gaz;
    for (let i = 0; i < sn * 30; i++) gaz = this.kare(this.y + this.kayma + 0.005 * Math.sin(i));
    return gaz;
  }
  git(metre, sn = 0.6) {
    const bas = this.y, n = Math.round(sn * 30);
    for (let i = 1; i <= n; i++) { this.y = bas + metre * i / n; this.kare(this.y + this.kayma); }
    return this.bekle(0.3);
  }
}
test('yükseklik: ARM yüksekliği %0, 30 cm %50, 60 cm ve üstü %100', () => {
  const k = new Kamera();
  assert.equal(k.bekle(1), 0);
  assert.equal(k.git(0.3), 50);
  assert.equal(k.git(0.3), 100);
  assert.equal(k.git(0.2), 100);
  assert.equal(k.git(-0.5), 50);
  assert.equal(k.git(-0.6), 0);
  assert.equal(k.git(0.6), 50);             // sınırdan taşmak sıfırı kaydırmaz
});
// El h yüksekliğindeyken ve telefon (b, g) eğikken kameranın göreceği yükseklik.
function kameraY(h, b, g) {
  const R = Math.PI / 180;
  return h + YUKSEKLIK.KAMERA_UST * Math.sin(b * R) - YUKSEKLIK.KAMERA_SAG * Math.cos(b * R) * Math.sin(g * R);
}
test('yükseklik: el sabitken eğmek gazı değiştirmez', () => {
  const gaz = new YukseklikGazi();
  let t = 0;
  const kare = (h, b, g) => gaz.olc(elYuksekligi(kameraY(h, b, g), b, g), t += 33);
  kare(1, 10, 0);
  for (let i = 1; i <= 30; i++) kare(1 + 0.01 * i, 10, 0);
  assert.equal(gaz.gaz, 50);
  for (let i = 0; i <= 50; i++) assert.equal(kare(1.3, 10 - i, i / 2), 50);
});
test('yükseklik: öne eğerken kaldırmak yalnızca kaldırma kadar artırır', () => {
  const gaz = new YukseklikGazi();
  let t = 0;
  for (let i = 0; i <= 30; i++) gaz.olc(elYuksekligi(kameraY(1 + 0.01 * i, -i, 0), -i, 0), t += 33);
  assert.equal(gaz.gaz, 50);
});
test('yükseklik: yavaş hareket de izlenir', () => assert.equal(new Kamera().git(0.3, 10), 50));
test('yükseklik: 50 kez inip çıkınca aynı gaza döner', () => {
  const k = new Kamera();
  k.git(0.3);
  for (let i = 0; i < 50; i++) { k.git(-0.2); assert.equal(k.git(0.2), 50); }
});
test('yükseklik: izleme kesilince gaz sabit, dönünce kaldığı yerden sürer', () => {
  const k = new Kamera();
  k.git(0.3);
  for (let i = 0; i < 30; i++) assert.equal(k.kare(null), 50);
  k.kayma = 0.8;                             // kamera dönünce başka bir yükseklik söylüyor
  assert.equal(k.bekle(1), 50);
  assert.equal(k.git(0.15), 75);
});
test('yükseklik: kamera yerini düzeltince gaz zıplamaz', () => {
  const k = new Kamera();
  k.git(0.3);
  k.kayma = -0.25;
  assert.equal(k.bekle(1), 50);
});
test('yükseklik: kaydırıcıdan sonra oradan devam eder', () => {
  const k = new Kamera();
  k.git(0.3);
  k.g.ayarla(70);
  assert.equal(k.bekle(1), 70);
  assert.equal(k.git(-0.12), 50);
});

// Sallama: tepe m/s² sertliğinde, saniyede hz kez gidip gelme.
function salla(tepe, hz, sn, s = new Sallama()) {
  for (let i = 0; i < sn * 60; i++) {
    const a = tepe * Math.sin(2 * Math.PI * hz * i / 60);
    if (s.olc({x: a * 0.6, y: 0, z: a * 0.8}, i * 1000 / 60)) return i / 60;
  }
  return null;
}
test('sert sallama 1 saniyede yakalanır', () => {
  assert.ok(salla(30, 4, 2) < 1);
  assert.ok(salla(25, 3, 2) < 1);
});
test('hafif ya da yavaş sallama acil durdurmaz', () => {
  assert.equal(salla(12, 4, 5), null);
  assert.equal(salla(30, 1.5, 5), null);
});
test('arka arkaya sert gaz hareketleri acil durdurmaz', () => {
  const s = new Sallama();
  let t = 0;
  const git = (metre, sn) => {
    const n = Math.round(sn * 60), tepe = 2 * Math.PI * metre / sn ** 2;
    for (let i = 0; i < n; i++, t += 1000 / 60)
      assert.equal(s.olc({x: 0, y: 0, z: tepe * Math.sin(2 * Math.PI * (i + 0.5) / n)}, t), false);
  };
  for (let i = 0; i < 10; i++) { git(0.2, 0.22); git(0, 0.15); git(-0.2, 0.4); git(0, 0.25); }
});
test('dikey ivme telefon eğikken de doğru', () => {
  const egik = {x: 0, y: 9.81 * Math.sin(0.5), z: 9.81 * Math.cos(0.5)};
  const yukari = {x: 0, y: 4 * Math.sin(0.5), z: 4 * Math.cos(0.5)};
  const topla = i => ({x: egik.x + i.x, y: egik.y + i.y, z: egik.z + i.z});
  assert.ok(Math.abs(dikeyIvme(yukari, topla(yukari)) - 4) < 1e-9);
  const yana = {x: 8, y: 0, z: 0};
  assert.ok(Math.abs(dikeyIvme(yana, topla(yana))) < 1e-9);
  assert.equal(dikeyIvme(null, egik), null);
});
