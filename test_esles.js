// İki cihaz modunun bilgisayar tarafındaki failsafe testleri.  Çalıştır:  node test_esles.js
const test = require('node:test');
const assert = require('node:assert');
const {ESLES, yeniKod, kodTemizle, Alici} = require('./app/esles.js');

// Saniyede 50 komut yollayan sahte telefon.
class Telefon {
  constructor() { this.A = new Alici(); this.t = 100; this.s = 0; this.k = {arm: false, pitch: 0, roll: 0, gaz: 0, yaw: 0}; }
  yolla(sure = 1, ek = {}) {
    Object.assign(this.k, ek);
    for (let i = 0; i < Math.round(sure / 0.02); i++) { this.t += 0.02; this.A.al({...this.k, s: this.s++}, this.t); }
    return this.A.komut(this.t);
  }
  sus(sure) { this.t += sure; return this.A.komut(this.t); }
}
const ucan = () => { const f = new Telefon(); f.yolla(1, {arm: true, pitch: 10, roll: -5, gaz: 60, yaw: 30}); return f; };

test('kod: 6 harf, karışan harf yok', () => {
  for (let i = 0; i < 200; i++) {
    const k = yeniKod();
    assert.equal(k.length, 6);
    assert.equal(kodTemizle(k), k);
    assert.ok(!/[01OIL]/.test(k));
  }
});
test('kod: elle yazılanı düzeltir, yanlışı reddeder', () => {
  assert.equal(kodTemizle(' ab2 c-de '), 'AB2CDE');
  assert.equal(kodTemizle('ABCDE'), null);
  assert.equal(kodTemizle('ABCDE!'), null);
  assert.equal(kodTemizle(null), null);
});
test('telefon yokken motor kapalı', () => {
  const k = new Alici().komut(5);
  assert.deepEqual([k.arm, k.gaz], [false, 0]);
  assert.match(k.neden, /bekleniyor/);
});
test('komut aynen geçer', () => {
  const k = ucan().A.komut(ucan().t);
  assert.deepEqual([k.arm, k.pitch, k.roll, k.gaz, k.yaw], [true, 10, -5, 60, 30]);
});
test('failsafe: 0,3 sn sonra düz durur, gaz aynı; komut gelince sürer', () => {
  const f = ucan();
  let k = f.sus(0.4);
  assert.deepEqual([k.arm, k.pitch, k.roll, k.yaw, k.gaz], [true, 0, 0, 0, 60]);
  k = f.yolla(0.1);
  assert.equal(k.pitch, 10);
});
test('failsafe: 1 sn sonra keser; bağlantı dönünce telefon "kapalı" demeden açılmaz', () => {
  const f = ucan();
  f.sus(0.5);
  let k = f.sus(0.51);
  assert.deepEqual([k.arm, k.gaz], [false, 0]);
  k = f.yolla(1);                            // telefon hâlâ ARM sanıyor
  assert.equal(k.arm, false);
  assert.match(k.neden, /koptuğu/);
  f.yolla(0.1, {arm: false});                // telefon durdurdu
  assert.equal(f.yolla(0.1, {arm: true}).arm, true);   // yeni ARM çalışır
});
test('sırasız gelen eski komut yok sayılır', () => {
  const f = ucan();
  assert.equal(f.A.al({arm: false, pitch: 0, roll: 0, gaz: 0, yaw: 0, s: 3}, f.t), false);
  assert.equal(f.A.komut(f.t).arm, true);
});
test('yeni telefon bağlanınca sıra baştan başlar', () => {
  const f = ucan();
  f.A.yeniTelefon();
  assert.ok(f.A.al({arm: false, pitch: 0, roll: 0, gaz: 0, yaw: 0, s: 0}, f.t));
  assert.equal(f.A.komut(f.t).arm, false);
});
test('bozuk komut hiçbir şeyi değiştirmez', () => {
  const f = ucan(), once = f.A.komut(f.t);
  for (const bozuk of [null, {}, {arm: 'evet', pitch: 0, roll: 0, gaz: 0, yaw: 0, s: 999},
                       {arm: true, pitch: NaN, roll: 0, gaz: 0, yaw: 0, s: 999},
                       {arm: true, pitch: 0, roll: 0, gaz: '50', yaw: 0, s: 999},
                       {arm: true, pitch: 0, roll: 0, gaz: 0, yaw: 0}])
    assert.equal(f.A.al(bozuk, f.t), false);
  assert.deepEqual(f.A.komut(f.t), once);
});
test('failsafe süreleri kumandayla aynı', () => {
  const {KUMANDA_AYAR} = require('./app/kumanda.js');
  assert.deepEqual([ESLES.DUZLE, ESLES.KES], [KUMANDA_AYAR.DUZLE, KUMANDA_AYAR.KES]);
});
