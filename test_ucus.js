// Pist fiziği ve kapı sayacının testleri.  Çalıştır:  node test_ucus.js
const test = require('node:test');
const assert = require('node:assert');
const {UCUS, KAPILAR, KAPI_EN, Ucus, Yaris, kapidanGecti} = require('./app/ucus.js');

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

test('basit bir otomatik pilot pisti telefonun verebileceği komutlarla bitirir', () => {
  const u = new Ucus(), y = new Yaris();
  let t = 0;
  for (; t < 180 && !y.bitti; t += DT) {
    const k = KAPILAR[y.gecilen], r = k.yon * Math.PI / 180;
    // Önce kapının 4 m önüne, hizaya gelince kapının içinden ileriye nişan al.
    const s = Math.sin(r), c = Math.cos(r);
    const ileri = (u.x - k.x) * s - (u.z - k.z) * c, yana = (u.x - k.x) * c + (u.z - k.z) * s;
    const nisan = ileri > -4.5 && Math.abs(yana) < 1.5 ? 3 : -4;
    const dx = k.x + s * nisan - u.x, dz = k.z - c * nisan - u.z;
    let fark = Math.atan2(dx, -dz) * 180 / Math.PI - u.yon;
    fark = ((fark + 180) % 360 + 360) % 360 - 180;
    const b = u.yon * Math.PI / 180, vsag = u.vx * Math.cos(b) + u.vz * Math.sin(b);
    const sinir = (v, m) => Math.max(-m, Math.min(m, v));
    const once = {x: u.x, y: u.y, z: u.z};
    u.adim({arm: true, yaw: sinir(fark * 2, 90), roll: sinir(-vsag * 8, 20),
            pitch: Math.abs(fark) < 40 && u.y > 1 ? -10 : 0,
            gaz: 50 + 5 * Math.round(sinir((k.y - u.y) * 4, 4))}, DT);
    y.adim(once, u, DT);
  }
  assert.ok(y.bitti, `${y.gecilen} kapıda kaldı`);
  console.log(`otomatik pilot: ${y.sure.toFixed(1)} sn`);
});
