// Hareket tanımanın testleri (telefon gerekmez).  Çalıştır:  node test_hareket.js
const test = require('node:test');
const assert = require('node:assert');
const {dikeyIvme, GazHareketi} = require('./hareket.js');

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
test('dikey ivme telefon eğikken de doğru', () => {
  const egik = {x: 0, y: 9.81 * Math.sin(0.5), z: 9.81 * Math.cos(0.5)};
  const yukari = {x: 0, y: 4 * Math.sin(0.5), z: 4 * Math.cos(0.5)};
  const topla = i => ({x: egik.x + i.x, y: egik.y + i.y, z: egik.z + i.z});
  assert.ok(Math.abs(dikeyIvme(yukari, topla(yukari)) - 4) < 1e-9);
  const yana = {x: 8, y: 0, z: 0};
  assert.ok(Math.abs(dikeyIvme(yana, topla(yana))) < 1e-9);
  assert.equal(dikeyIvme(null, egik), null);
});
