// Tek cihaz modundaki kumanda mantığının testleri (telefon gerekmez).  Çalıştır:  node test_kumanda.js
// test_kumanda.py ile aynı senaryolar: iki sürüm aynı kurallarla çalışmalı.
const test = require('node:test');
const assert = require('node:assert');
const {KUMANDA_AYAR: A, Kumanda} = require('./app/kumanda.js');

const DUZ = {b: 0, g: 0, a: 100, gaz: 0, yaw: 0};

// Saniyede 50 ölçüm veren sahte telefon.
class Telefon {
  constructor(ek = {}) {
    this.K = new Kumanda(); this.t = 100; this.d = {...DUZ, ...ek};
    this.K.paket(this.d, this.t);
  }
  yolla(sure = 1, ek = {}) {
    Object.assign(this.d, ek);
    for (let i = 0; i < Math.round(sure / 0.02); i++) { this.t += 0.02; this.K.paket(this.d, this.t); }
    return this.K.komut(this.t);
  }
  arm() { this.K.armIste(this.t); return this.K.arm; }
  sus(sure) { this.t += sure; return this.K.komut(this.t); }
}

function ucan() {
  const f = new Telefon();
  assert.ok(f.arm());
  const k = f.yolla(1, {b: 20, g: -20, gaz: 60, yaw: 1});
  assert.ok(k.arm && k.pitch > 10 && k.gaz === 60 && k.yaw === 90);
  return f;
}

test('ARM: gaz varken açılmaz', () => assert.ok(!new Telefon({gaz: 10}).arm()));
test('ARM değilken gaz ve dönüş sıfır', () => {
  const k = new Telefon().yolla(1, {gaz: 50, a: 50});
  assert.deepEqual([k.gaz, k.yaw], [0, 0]);
});
test('failsafe: kısa kesintide düz durur, sonra sürer', () => {
  const f = ucan(), k = f.sus(0.4);
  assert.ok(k.arm);
  assert.deepEqual([k.pitch, k.roll, k.yaw, k.gaz], [0, 0, 0, 60]);
  assert.ok(f.yolla().pitch > 10);
});
test('failsafe: 1 saniyede keser ve kapalı kalır', () => {
  const f = ucan();
  f.sus(0.5);
  const k = f.sus(0.51);
  assert.deepEqual([k.arm, k.gaz, k.yaw], [false, 0, 0]);
  assert.ok(!f.yolla().arm);
});
test('failsafe: çok geç gelen ölçüm motoru açık bırakmaz', () => {
  const f = ucan();
  f.t += 1.5;
  assert.ok(!f.yolla(0.02).arm);
});
test('bozuk ölçüm hiçbir şeyi değiştirmez', () => {
  const f = ucan(), once = f.K.komut(f.t);
  for (const a of [NaN, 'x', [1]]) assert.throws(() => f.K.paket({...f.d, a}, f.t), TypeError);
  assert.deepEqual(f.K.komut(f.t), once);
});

// Tarayıcıda a (alpha) telefon SOLA dönünce artar.
function armli(a = 100) { const f = new Telefon({a}); assert.ok(f.arm()); return f; }
test('yaw: ARM anındaki yön sıfırdır', () => assert.equal(armli(237).yolla().yaw, 0));
test('yaw: sağa, sola ve merkeze dönüş', () => {
  const f = armli();
  assert.ok(f.yolla(1, {a: 70}).yaw > 0);
  assert.equal(f.yolla(1, {a: 100}).yaw, 0);
  assert.ok(f.yolla(1, {a: 130}).yaw < 0);
});
test('yaw: ölü bölge ve üst sınır', () => {
  const f = armli();
  assert.equal(f.yolla(1, {a: 100 - A.YON_OLU}).yaw, 0);
  assert.equal(f.yolla(1, {a: 100 - A.YON_MAKS - 20}).yaw, A.YAW_HIZI);
});
test('yaw: 360 sınırından geçerken zıplamaz', () => assert.ok(armli(10).yolla(1, {a: 340}).yaw > 0));
test('yaw: 180 dereceyi geçince ters dönmez', () => {
  const f = armli(100);
  let k;
  for (const a of [50, 0, 310, 260]) k = f.yolla(1, {a});
  assert.equal(k.yaw, A.YAW_HIZI);
});
test('yaw: eğmek tek başına döndürmez', () => assert.equal(armli().yolla(1, {b: 30, g: 30}).yaw, 0));
test('yaw: telefon yana devrilince yön zıplamaz', () => {
  const f = armli();
  f.yolla(1, {b: 5, g: 89});
  assert.equal(f.yolla(1, {a: 280, b: 175, g: -89}).yaw, 0);
});
test('yaw: yedek düğme öncelikli', () => assert.equal(armli().yolla(1, {a: 40, yaw: -1}).yaw, -A.YAW_HIZI));
test('yaw: yön sensörü yoksa düğme çalışır', () => {
  const f = new Telefon({a: null});
  assert.ok(f.arm());
  assert.equal(f.yolla().yaw, 0);
  assert.equal(f.yolla(1, {yaw: 1}).yaw, A.YAW_HIZI);
});
test('yaw: yeniden ARM yönü yeniden sıfırlar', () => {
  const f = armli();
  assert.ok(f.yolla(1, {a: 60}).yaw > 0);
  f.K.durdur('deneme');
  assert.ok(f.arm());
  assert.equal(f.yolla().yaw, 0);
});

// Telefonu elde tutar: açı sürekli biraz oynar.
function tut(f, sure, b = 0, titreme = 0.3) {
  let k;
  for (let i = 0; i < Math.round(sure / 0.02); i++) k = f.yolla(0.02, {b: b + titreme * (Math.floor(i / 10) % 2), g: 0});
  return k;
}
function hazir() { const f = new Telefon(); tut(f, 0.5, 40); return f; }

test('düz tutma: eğip 2 sn düz tutunca açılır', () => {
  const f = hazir();
  let k = tut(f, 1.9);
  assert.ok(!k.arm);
  assert.match(k.neden, /düz tut/);
  k = tut(f, 0.2);
  assert.deepEqual([k.arm, k.gaz], [true, 0]);
});
test('düz tutma: önce eğilmediyse açılmaz', () => assert.ok(!tut(new Telefon(), 5).arm));
test('düz tutma: masadaki telefon açılmaz', () => {
  const f = hazir();
  assert.ok(!tut(f, 10, 0, 0.05).arm);
  f.yolla(0.02, {b: 2});                                  // masaya bir kez çarpıldı
  assert.ok(!tut(f, 5, 0, 0.05).arm);
});
test('düz tutma: arada eğilirse baştan sayar', () => {
  const f = hazir();
  tut(f, 1.5); tut(f, 0.1, 12);
  assert.ok(!tut(f, 1.5).arm);
});
test('düz tutma: veri kesilirse baştan sayar', () => {
  const f = hazir();
  tut(f, 1.5); f.sus(0.6);
  assert.ok(!tut(f, 1.5).arm);
});
test('düz tutma: gaz varken açılmaz', () => {
  const f = hazir();
  f.d.gaz = 10;
  assert.ok(!tut(f, 5).arm);
});
test('düz tutma: durunca hareketle ARM kapanır, düğmeyle geri açılır', () => {
  const f = hazir();
  assert.ok(tut(f, 2.1).arm);
  f.K.durdur('deneme');
  for (let i = 0; i < 3; i++) {                           // elde evirip çevirme
    tut(f, 1, 40);
    const k = tut(f, 4);
    assert.deepEqual([k.arm, k.hareketArm], [false, false]);
  }
  f.K.hareketArm = true;
  assert.ok(!tut(f, 4).arm);                              // önce eğilmeli
  tut(f, 0.5, 40);
  assert.ok(tut(f, 2.1).arm);
});
test('düz tutma: hareketle ARM kapalıyken düğme çalışır', () => {
  const f = new Telefon();
  f.K.hareketArm = false;
  assert.ok(f.arm());
});
test('failsafe sonrası kendiliğinden açılmaz', () => {
  const f = hazir();
  assert.ok(tut(f, 2.1).arm);
  assert.ok(!f.sus(1.1).arm);
  assert.ok(!tut(f, 10).arm);
});
test('dış engel varken ARM olmaz, kalkınca olur', () => {
  const f = new Telefon();
  let engel = 'bilgisayara bağlı değil';
  f.K.armEngeli = () => engel;
  assert.ok(!f.arm());
  assert.match(f.K.komut(f.t).neden, /bilgisayara bağlı değil/);
  engel = null;
  assert.ok(f.arm());
});

// Duyarlılık eğrisi ve ölçek (test_kumanda.py ile aynı sayılar).
function egimde(b, ayar) {
  const eski = {EGRI: A.EGRI, OLCEK: A.OLCEK};
  Object.assign(A, ayar);
  try { return new Telefon().yolla(1, {b}).pitch; } finally { Object.assign(A, eski); }
}
test('eğri: varsayılan doğrusal, EGRI=2 ortada yumuşak, uçta aynı', () => {
  assert.ok(Math.abs(egimde(15, {}) - 13.33) < 0.1);
  assert.ok(Math.abs(egimde(15, {EGRI: 2}) - 5.93) < 0.1);
  assert.ok(Math.abs(egimde(45, {EGRI: 2}) - 30) < 0.01);      // uçta (sınırda) aynı
});
test('ölçek: OLCEK 1,5 iken 20° eğim 30° gibi çalışır (sınırı geçmez)', () => {
  assert.ok(Math.abs(egimde(20, {OLCEK: 1.5}) - 30) < 0.01);
  assert.ok(egimde(40, {OLCEK: 1.5}) <= A.MAKS_ACI);
});
