// Pist fiziği ve kapı sayacının testleri.  Çalıştır:  node test_ucus.js
const test = require('node:test');
const assert = require('node:assert');
const {UCUS, HARITALAR, KAPILAR, KAPI_EN, Ucus, Yaris, kapidanGecti} = require('./app/ucus.js');
const {DonenEksen} = require('./app/pid.js');

const DT = 1 / 60;
const K = ek => ({arm: true, pitch: 0, roll: 0, gaz: 50, yaw: 0, ...ek});
function havada() { const u = new Ucus(); u.y = 5; return u; }
function uc(u, k, sn) { for (let t = 0; t < sn; t += DT) u.adim(k, DT); return u; }

test('öne eğince ileri, sağa eğince sağa gider', () => {
  const on = uc(havada(), K({pitch: -15}), 2);
  assert.ok(on.z < -2 && Math.abs(on.x) < 1e-9);
  const sag = uc(havada(), K({roll: 15}), 2);
  assert.ok(sag.x > 2 && Math.abs(sag.z) < 1e-9);
});
test('sağa 90° döndükten sonra ileri = +x', () => {
  const u = uc(havada(), K({yaw: 90}), 1);
  assert.ok(Math.abs(u.yon - 90) < 3);
  uc(u, K({pitch: -15}), 2);
  assert.ok(u.x > 2 && Math.abs(u.z) < 1);
});
test('%50 gazda yükseklik sabit, fazlası tırmanır, azı alçalır', () => {
  assert.equal(uc(havada(), K(), 3).y, 5);
  assert.ok(uc(havada(), K({gaz: 60}), 2).y > 5.5);
  assert.ok(uc(havada(), K({gaz: 40}), 2).y < 4.5);
});
test('düzelince yavaşlar', () => {
  const u = uc(havada(), K({pitch: -20}), 3), hiz = u.hiz;
  assert.ok(uc(u, K(), 3).hiz < hiz * 0.15);
});
test('motor kesilince yere düşer ve durur', () => {
  const u = uc(havada(), K({pitch: -20}), 2);
  uc(u, {arm: false, pitch: -20, roll: 0, gaz: 0, yaw: 0}, 3);
  assert.equal(u.y, 0);
  assert.ok(u.hiz < 0.01);
});
test('kapı: içinden doğru yönde sayılır, tersten ve yandan sayılmaz', () => {
  for (const k of KAPILAR) {
    const r = k.yon * Math.PI / 180, s = Math.sin(r), c = Math.cos(r);
    const p = (ileri, yana, dy = 0) => ({x: k.x + s * ileri + c * yana, y: k.y + dy, z: k.z - c * ileri + s * yana});
    assert.ok(kapidanGecti(k, p(-0.1, 0), p(0.1, 0)));
    assert.ok(!kapidanGecti(k, p(0.1, 0), p(-0.1, 0)));
    assert.ok(!kapidanGecti(k, p(-0.1, KAPI_EN), p(0.1, KAPI_EN)));
    assert.ok(!kapidanGecti(k, p(-0.1, 0, 3), p(0.1, 0, 3)));
  }
});
test('kapılar sırayla sayılır, süre ilk kapıda başlar', () => {
  const y = new Yaris([{x: 0, y: 2, z: -5, yon: 0}, {x: 0, y: 2, z: -10, yon: 0}]);
  const p = z => ({x: 0, y: 2, z});
  assert.equal(y.adim(p(-9), p(-11), 1), null);       // önce 2. kapı: sayılmaz
  assert.equal(y.sure, 0);
  assert.equal(y.adim(p(-4), p(-6), 1), 'kapi');
  assert.equal(y.adim(p(-6), p(-9), 2), null);
  assert.equal(y.adim(p(-9), p(-11), 1), 'bitti');
  assert.equal(y.sure, 3);
  y.adim(p(-11), p(-12), 5);
  assert.equal(y.sure, 3);                            // bitince süre durur
});

// Basit otomatik pilot: yalnızca telefonun verebileceği komutları kullanır.
function otomatikPilot(harita, sinir = 180) {
  const u = new Ucus(harita), y = new Yaris(harita);
  for (let t = 0; t < sinir && !y.bitti; t += DT) {
    const k = harita.kapilar[y.gecilen], r = k.yon * Math.PI / 180;
    // Önce kapının 4,5 m önüne, hizaya gelince kapının içinden ileriye nişan al.
    const s = Math.sin(r), c = Math.cos(r);
    const ileri = (u.x - k.x) * s - (u.z - k.z) * c, yana = (u.x - k.x) * c + (u.z - k.z) * s;
    const nisan = ileri > -4.5 && Math.abs(yana) < 1 ? 3 : -4.5;
    const dx = k.x + s * nisan - u.x, dz = k.z - c * nisan - u.z;
    let fark = Math.atan2(dx, -dz) * 180 / Math.PI - u.yon;
    fark = ((fark + 180) % 360 + 360) % 360 - 180;
    const b = u.yon * Math.PI / 180, vsag = u.vx * Math.cos(b) + u.vz * Math.sin(b);
    const sinirla = (v, m) => Math.max(-m, Math.min(m, v));
    const once = {x: u.x, y: u.y, z: u.z};
    const yakin = Math.hypot(dx, dz) < 6;                 // dar yerde yavaşla
    u.adim({arm: true, yaw: sinirla(fark * 2, 90), roll: sinirla(-vsag * 8, 20),
            pitch: Math.abs(fark) < 30 && u.y > 1 ? (yakin ? -6 : -10) + sinirla(u.hiz - 5, 4) : sinirla(u.hiz * 3, 15),
            gaz: 50 + 5 * Math.round(sinirla((k.y - u.y) * 4, 4))}, DT);
    y.adim(once, u, DT);
  }
  return {u, y};
}

for (const [id, h] of Object.entries(HARITALAR)) {
  test(`otomatik pilot "${id}" haritasını çarpmadan bitirir`, () => {
    const {u, y} = otomatikPilot(h);
    assert.ok(y.bitti && !y.basarisiz, `${y.gecilen}/${h.kapilar.length} kapıda kaldı, kalan süre ${y.kalan}`);
    assert.equal(u.carpma, 0, 'çarptı');
    console.log(`  ${id}: ${y.sure.toFixed(1)} sn${y.kalan !== null ? `, kalan ${y.kalan.toFixed(1)} sn` : ''}`);
  });
}
test('haritalar: kapılar alanın içinde ve engellere değmiyor', () => {
  for (const [id, h] of Object.entries(HARITALAR)) for (const k of h.kapilar) {
    assert.ok(k.x > h.alan.xMin && k.x < h.alan.xMax && k.z > h.alan.zMin && k.z < h.alan.zMax, id);
    assert.ok(k.y + (k.boy ?? 2.8) / 2 < h.tavan, id + ' tavan');
    for (const e of h.engeller)
      assert.ok(Math.abs(k.x - e.x) > e.en / 2 + 0.5 || Math.abs(k.z - e.z) > e.derin / 2 + 0.5 ||
                k.y - (k.boy ?? 2.8) / 2 > e.y + e.boy || k.y + (k.boy ?? 2.8) / 2 < e.y, `${id} kapı engelin içinde`);
  }
});
test('kapalı salon: duvara ve direğe çarpınca durur, içinden geçemez', () => {
  const h = HARITALAR.kapali, u = new Ucus(h);
  u.y = 2; u.x = 4.5; u.z = -9; u.vz = 0;
  uc(u, K({roll: 25}), 3);                                // sağ duvara doğru
  assert.ok(u.x <= h.alan.xMax - UCUS.YARICAP + 1e-9 && u.carpma > 0);
  const v = new Ucus(h);
  v.y = 2; v.x = -3; v.z = -17;
  uc(v, K({roll: 25}), 3);                                // ortadaki ayırıcı duvara doğru
  assert.ok(v.x < -0.2 - UCUS.YARICAP + 0.01 && v.carpma > 0, `x=${v.x}`);
});
test('kapalı salon: tavana çıkamaz', () => {
  const u = uc(Object.assign(new Ucus(HARITALAR.kapali), {y: 2, x: -4.5, z: -5}), K({gaz: 100}), 5);
  assert.ok(u.y <= HARITALAR.kapali.tavan - UCUS.YARICAP + 1e-9);
});
test('zamana karşı: havada beklersen süre biter', () => {
  const h = HARITALAR.zaman, y = new Yaris(h), p = z => ({x: 0, y: 2, z});
  assert.equal(y.adim(p(-9), p(-11), 0.1), 'kapi');        // süre başladı
  let olay = null;
  for (let i = 0; i < 200 && !olay; i++) olay = y.adim(p(-11), p(-11), 0.1);
  assert.equal(olay, 'sure');
  assert.ok(y.bitti && y.basarisiz && y.kalan === 0);
});
test('zamana karşı: kapı süre ekler', () => {
  const h = HARITALAR.zaman, y = new Yaris(h);
  y.adim({x: 0, y: 2, z: -9}, {x: 0, y: 2, z: -11}, 0);
  const k = h.kapilar[1], r = k.yon * Math.PI / 180, s = Math.sin(r), c = Math.cos(r);
  y.adim({x: k.x - s * 0.1, y: k.y, z: k.z + c * 0.1}, {x: k.x + s * 0.1, y: k.y, z: k.z - c * 0.1}, 1);
  assert.equal(y.kalan, h.zaman.baslangic - 1 + h.zaman.kapiBasina);
});
test('PID: istenen açıya 1,5 sn içinde oturur, en fazla %30 aşar', () => {
  const e = new DonenEksen();
  let tepe = 0;
  for (let t = 0; t < 1.5; t += DT) tepe = Math.max(tepe, e.adim(20, DT));
  assert.ok(Math.abs(e.aci - 20) < 1, `açı ${e.aci}`);
  assert.ok(tepe < 26, `tepe ${tepe}`);
});
