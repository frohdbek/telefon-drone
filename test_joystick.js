// Joystick hesapları. Çalıştır: node test_joystick.js
const test = require('node:test'), assert = require('node:assert');
const {kolOlu, kolYeri, kolEgim, kolGaz} = require('./app/joystick.js');
const {KUMANDA_AYAR, egimCoz, Kumanda} = require('./app/kumanda.js');
const yakin = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} ~ ${b}`);

test('kol dairenin dışına çıkmaz, yönü korunur', () => {
  const k = kolYeri(300, -400, 50);
  yakin(k.x, 0.6); yakin(k.y, 0.8);
  assert.deepStrictEqual(kolYeri(0, 0, 50), {x: 0, y: 0});
  yakin(kolYeri(25, 0, 50).x, 0.5);
});
test('kolEgim, egimCoz\'un tersi: her yönde istenen eğim çıkar', () => {
  for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.6, 0.8], [-0.5, 0.5], [0.2, -0.1]]) {
    const {b, g} = kolEgim(x, y, 30), [pitch, roll] = egimCoz(b, g);
    yakin(pitch, -30 * y); yakin(roll, 30 * x);
  }
  assert.deepStrictEqual(kolEgim(0, 0, 30), {b: 0, g: 0});
});
test('sol kol: orta %50, uçlar 0 ve 100, küçük kayma yok sayılır', () => {
  assert.deepStrictEqual([kolGaz(0), kolGaz(0.1), kolGaz(1), kolGaz(-1)], [50, 50, 100, 0]);
  assert.strictEqual(kolOlu(-0.15), 0);
});
test('kol itilince drone ileri komutu alır; bırakınca düzelir; yaw düğme gibi işler', () => {
  const k = new Kumanda(); k.hareketArm = false;
  let s = 0;
  const ver = (x, y, gaz, yaw, sure) => { for (const son = s + sure; s < son; s += 0.02) k.paket({...kolEgim(x, y, KUMANDA_AYAR.MAKS_ACI), a: null, gaz, yaw}, s); };
  ver(0, 0, 0, 0, 0.5); k.armIste(s);
  assert.ok(k.komut(s).arm);
  ver(0, 1, 60, 0.5, 1);
  yakin(k.komut(s).pitch, -30, 0.1); yakin(k.komut(s).yaw, 45); assert.strictEqual(k.komut(s).gaz, 60);
  ver(0, 0, 50, 0, 1);
  assert.strictEqual(k.komut(s).pitch, 0); assert.strictEqual(k.komut(s).yaw, 0);
});
test('kolu itip bırakmak motoru kendiliğinden açmaz; ölçüm durursa failsafe keser', () => {
  const k = new Kumanda(); k.hareketArm = false;
  let s = 0;
  const ver = (y, sure) => { for (const son = s + sure; s < son; s += 0.02) k.paket({...kolEgim(0, y, 30), a: null, gaz: 0, yaw: 0}, s); };
  ver(1, 1); ver(0, 4);
  assert.ok(!k.komut(s).arm);
  k.armIste(s); assert.ok(k.komut(s).arm);
  assert.ok(!k.komut(s + 1.2).arm);
});
