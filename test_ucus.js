// Pist fiziği ve kapı sayacının testleri.  Çalıştır:  node test_ucus.js
const test = require('node:test');
const assert = require('node:assert');
const {UCUS, OYUN, PROFILLER, HARITALAR, KAPILAR, KAPI_EN, Ucus, Yaris, Toplama, kapidanGecti, kapiSapma, hedefSapma, yolUret, gunlukHarita} = require('./app/ucus.js');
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
function otomatikPilot(harita, sinir = 320, ucak = null) {
  const u = ucak || new Ucus(harita), y = new Yaris(harita);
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

for (const [id, h] of Object.entries(HARITALAR)) if (!h.hedefli) {
  test(`otomatik pilot "${id}" haritasını çarpmadan bitirir`, () => {
    const {u, y} = otomatikPilot(h);
    // Hayatta kal haritasında süre bilerek yetmez (yavaş pilot): en az 8 kapı yeter.
    if (h.skor === 'kapi') assert.ok(y.gecilen >= 8, `${y.gecilen} kapı`);
    else assert.ok(y.bitti && !y.basarisiz, `${y.gecilen}/${h.kapilar.length} kapıda kaldı, kalan süre ${y.kalan}`);
    assert.equal(u.carpma, 0, 'çarptı');
    console.log(`  ${id}: ${y.gecilen} kapı, ${y.sure.toFixed(1)} sn${y.kalan !== null ? `, kalan ${y.kalan.toFixed(1)} sn` : ''}`);
  });
}
test('haritalar: kapılar alanın içinde ve engellere değmiyor', () => {
  for (const [id, h] of Object.entries(HARITALAR)) for (const k of h.kapilar) {
    assert.ok(k.x > h.alan.xMin && k.x < h.alan.xMax && k.z > h.alan.zMin && k.z < h.alan.zMax, id);
    assert.ok(k.y + (k.boy ?? 2.8) / 2 < h.tavan, id + ' tavan');
    for (const e of h.engeller) if (!(k.hedef && e.x === k.x && e.z === k.z))      // tankın kendi kutusu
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

// --- Eğlence katmanı ---
test('günlük pist: aynı tarih aynı pist, farklı tarih farklı; 40 farklı günde de bitirilebilir', () => {
  assert.deepEqual(gunlukHarita(20261219).kapilar, gunlukHarita(20261219).kapilar);
  assert.notDeepEqual(gunlukHarita(20261219).kapilar, gunlukHarita(20261220).kapilar);
  for (let g = 1; g <= 40; g++) {
    const h = gunlukHarita(20260100 + g), {u, y} = otomatikPilot(h);
    assert.ok(y.bitti && !y.basarisiz && u.carpma === 0, `gün ${g}: ${y.gecilen}/8`);
    for (const k of h.kapilar) assert.ok(Math.abs(k.x) < h.alan.xMax && Math.abs(k.z) < h.alan.zMax);
  }
});
test('nitro: eğimde daha hızlı, enerji biter, bitince kilitlenir ve dolunca açılır', () => {
  const normal = uc(havada(), K({pitch: -15}), 3), nitro = uc(havada(), K({pitch: -15, nitro: true}), 3);
  assert.ok(nitro.hiz > normal.hiz * 1.3, `${nitro.hiz} / ${normal.hiz}`);
  const u = havada();
  uc(u, K({pitch: -15, nitro: true}), 2);
  assert.ok(u.nitro > 0 && u.nitroAktif);
  uc(u, K({pitch: -15, nitro: true}), 2);                    // toplam 4 sn > 100/35
  assert.equal(u.nitro, 0); assert.ok(!u.nitroAktif && u.nitroKilit);
  uc(u, K({pitch: -15, nitro: true}), 1);                    // basılı tutmak doldurmaz, açmaz
  assert.ok(!u.nitroAktif);
  uc(u, K({pitch: -15}), 2.5);                               // bırakınca dolar (10 %/sn): >= 20'de kilit açılır
  assert.ok(!u.nitroKilit && u.nitro >= OYUN.NITRO_KILIT);
  u.nitroDoldur(500); assert.equal(u.nitro, 100);
});
test('nitro yerdeyken ve motor kapalıyken çalışmaz', () => {
  const u = new Ucus();
  uc(u, K({nitro: true, gaz: 0}), 0.2);
  assert.ok(!u.nitroAktif);
  uc(havada(), {arm: false, pitch: 0, roll: 0, gaz: 0, yaw: 0, nitro: true}, 1);
});
test('drone çeşitleri: yarış daha hızlı çıkar ve gider, kargo daha yavaş; hepsinin PID\'si oturur', () => {
  const al = ad => Object.assign(new Ucus(HARITALAR.yaris, ad), {y: 5});
  const yaris = uc(al('yaris'), K({gaz: 100}), 2), tracker = uc(al('tracker'), K({gaz: 100}), 2), kargo = uc(al('kargo'), K({gaz: 100}), 2);
  assert.ok(yaris.y > tracker.y && tracker.y > kargo.y);
  assert.ok(uc(al('yaris'), K({pitch: -15}), 3).hiz > uc(al('kargo'), K({pitch: -15}), 3).hiz);
  for (const [ad, p] of Object.entries(PROFILLER)) {
    const e = new DonenEksen(); e.etki = p.tepki;
    let tepe = 0;
    for (let t = 0; t < 2.5; t += DT) tepe = Math.max(tepe, e.adim(20, DT));
    assert.ok(Math.abs(e.aci - 20) < 1 && tepe < 28, `${ad}: açı ${e.aci.toFixed(1)}, tepe ${tepe.toFixed(1)}`);
    const o = otomatikPilotProfil(HARITALAR.yaris, ad);
    assert.ok(o.y.bitti && o.u.carpma === 0, `${ad} yarış haritasını bitiremedi (${o.y.gecilen}/8)`);
  }
});
function otomatikPilotProfil(harita, profil) {   // ortak pilot, farklı drone
  const taklit = new Ucus(harita, profil);
  return otomatikPilot(harita, 180, taklit);
}
test('gerçek itki modu: %50 asılı kalır, %55 hızlanarak çıkar, %45 alçalır', () => {
  const al = () => Object.assign(new Ucus(HARITALAR.yaris, 'tracker', {gercek: true}), {y: 8});
  assert.ok(Math.abs(uc(al(), K(), 3).y - 8) < 1e-6);
  const yukari = uc(al(), K({gaz: 55}), 2);
  assert.ok(yukari.y > 9 && yukari.vy > 1);
  assert.ok(uc(al(), K({gaz: 45}), 2).y < 7);
});
test('rüzgâr: havadaki drone rüzgâr yönüne sürüklenir, ruzgarKat 0 ise sürüklenmez, yerde etkilemez', () => {
  const h = HARITALAR.kanyon;                                  // ruzgarYon 90: +x
  const al = kat => Object.assign(new Ucus(h, 'tracker', {ruzgarKat: kat}), {y: 5, x: 0, z: -5});
  assert.ok(uc(al(1), K(), 4).x > 1.5);
  assert.ok(uc(al(2), K(), 4).x > uc(al(1), K(), 4).x * 1.5);
  assert.ok(Math.abs(uc(al(0), K(), 4).x) < 1e-6);
  const yerde = new Ucus(h); yerde.x = 0; yerde.z = -5;
  uc(yerde, {arm: false, pitch: 0, roll: 0, gaz: 0, yaw: 0}, 3);
  assert.equal(yerde.x, 0);
  const tersi = uc(al(1), K({roll: -10}), 6);                  // rüzgâra karşı eğilince sürüklenme azalır
  assert.ok(tersi.x < uc(al(1), K(), 6).x);
});
test('hassas geçiş: ortadan geçince bonus, kenardan geçince bonus yok; çarpma ceza ekler', () => {
  const kapilar = [{x: 0, y: 2, z: -5, yon: 0}, {x: 0, y: 2, z: -10, yon: 0}, {x: 0, y: 2, z: -15, yon: 0}, {x: 0, y: 2, z: -20, yon: 0}];
  const y = new Yaris(kapilar), p = (x, z) => ({x, y: 2, z});
  assert.equal(y.adim(p(0, -4), p(0, -6), 1), 'kapi');         // 1. kapı: süre başlar, bonus sayılmaz
  assert.equal(y.bonus, 0);
  assert.equal(y.adim(p(0, -9), p(0, -11), 1), 'kapi');        // 2. kapı tam ortadan
  assert.ok(y.sonHassas && Math.abs(y.bonus - OYUN.HASSAS_BONUS) < 1e-9);
  assert.equal(y.adim(p(1.6, -14), p(1.6, -16), 1), 'kapi');   // 3. kapı kenardan (1.6 / 1.7 = 0.94)
  assert.ok(!y.sonHassas && Math.abs(y.bonus - OYUN.HASSAS_BONUS) < 1e-9);
  y.cezaEkle(); y.cezaEkle();
  assert.equal(y.adim(p(0, -19), p(0, -21), 1), 'bitti');
  assert.ok(Math.abs(y.sonuc - (y.sure - OYUN.HASSAS_BONUS * 2 + 2 * OYUN.CARPMA_CEZA)) < 1e-9, `${y.sonuc}`);
  y.cezaEkle(); assert.equal(y.ceza, 2 * OYUN.CARPMA_CEZA);    // bitince ceza eklenmez
  assert.equal(kapiSapma(kapilar[0], p(0, -6), p(0, -4)), null);   // ters yönden geçmez
});
test('ceza ilk kapıdan önce işlemez (süre başlamadı)', () => {
  const y = new Yaris([{x: 0, y: 2, z: -5, yon: 0}, {x: 0, y: 2, z: -10, yon: 0}]);
  y.cezaEkle(); assert.equal(y.ceza, 0);
});
test('toplanabilir: yaklaşınca bir kez alınır, sıfırlayınca yeniden; zaman halkası süre verir', () => {
  const h = {toplanabilir: [{x: 0, y: 2, z: -10, tur: 'turbo'}, {x: 0, y: 2, z: -20, tur: 'zaman'}]};
  const t = new Toplama(h);
  assert.deepEqual(t.adim({x: 5, y: 2, z: -10}), []);
  assert.equal(t.adim({x: 0.5, y: 2, z: -10})[0].tur, 'turbo');
  assert.deepEqual(t.adim({x: 0.5, y: 2, z: -10}), []);
  t.sifirla(); assert.equal(t.adim({x: 0, y: 2.5, z: -10}).length, 1);
  const zaman = new Yaris(HARITALAR.zaman), kalan = zaman.kalan;
  zaman.zamanHalkasi(); assert.equal(zaman.kalan, kalan + OYUN.ZAMAN_BONUS);
  const yaris = new Yaris(HARITALAR.yaris);
  yaris.zamanHalkasi(); assert.equal(yaris.bonus, OYUN.ZAMAN_BONUS_YARIS);
});
test('hayatta kal: her kapı bir öncekinden az süre verir, en az 3 sn', () => {
  const h = HARITALAR.hayatta, y = new Yaris(h);
  const gec = i => {
    const k = h.kapilar[i], r = k.yon * Math.PI / 180, s = Math.sin(r), c = Math.cos(r);
    return y.adim({x: k.x - s * 0.1, y: k.y, z: k.z + c * 0.1}, {x: k.x + s * 0.1, y: k.y, z: k.z - c * 0.1}, 0);
  };
  gec(0);
  const ekler = [];
  for (let i = 1; i < 30; i++) { const once = y.kalan; gec(i); ekler.push(y.kalan - once); }
  assert.ok(ekler[0] > ekler[10] && ekler[10] > ekler[20]);
  assert.equal(Math.min(...ekler), 3);
  assert.ok(h.kapilar[29].z !== h.kapilar[1].z);
});
test('yol üretici: aynı tohum aynı yol, kapılar arası mesafe istenen aralıkta', () => {
  const a = yolUret(3, 12, {aralik: 12}), b = yolUret(3, 12, {aralik: 12});
  assert.deepEqual(a, b);
  for (let i = 1; i < a.length; i++) assert.ok(Math.abs(Math.hypot(a[i].x - a[i - 1].x, a[i].z - a[i - 1].z) - 12) < 0.2);
});

// --- Tank görevi ---
// Pilot: 9 m'de sıradaki tanka uçar, yaklaşınca dalar. Vuruştan sonra pist.js gibi yeni drone ile sürer.
function tankPilotu(gercek = false) {
  const h = HARITALAR.tank, u = new Ucus(h, 'tracker', {gercek}), y = new Yaris(h), sureler = [];
  y.basladi = true;
  const lim = (v, m) => Math.max(-m, Math.min(m, v));
  for (let t = 0, bas = 0; t < 400 && !y.bitti; t += DT) {
    const k = h.kapilar[y.gecilen], dx = k.x - u.x, dz = k.z - u.z, d = Math.hypot(dx, dz);
    let fark = Math.atan2(dx, -dz) * 180 / Math.PI - u.yon; fark = ((fark + 180) % 360 + 360) % 360 - 180;
    const b = u.yon * Math.PI / 180, vsag = u.vx * Math.cos(b) + u.vz * Math.sin(b), hedefY = d < 9 ? 1.3 : 9;
    const once = {x: u.x, y: u.y, z: u.z}, vy = lim((hedefY - u.y) * 1.2, 3.5);
    u.adim({arm: true, yaw: lim(fark * 2, 90), roll: lim(-vsag * 8, 20), pitch: Math.abs(fark) < 30 && u.y > 1 ? -20 : 0,
            gaz: Math.max(0, Math.min(100, gercek ? 50 + (vy - u.vy) * 12 : 50 + vy * 12))}, DT);
    const olay = y.adim(once, u, DT);
    if (olay === 'kapi') { sureler.push(+(y.sure - bas).toFixed(1)); bas = y.sure; u.yeniDrone(0, h.kapilar[y.gecilen]); }
  }
  return {u, y, sureler};
}
for (const gercek of [false, true]) test(`tank avı süre bitmeden tamamlanabilir (${gercek ? 'gerçekçi' : 'kolay'})`, () => {
  const {u, y, sureler} = tankPilotu(gercek);
  assert.ok(y.bitti && !y.basarisiz, `${y.gecilen} hedef, kalan ${y.kalan}`);
  assert.equal(u.carpma, 0, 'isabet çarpma sayıldı ya da yolda engele çarptı');
  console.log(`  tank: ${y.sure.toFixed(1)} sn, kalan ${y.kalan.toFixed(1)}, hedefler ${sureler}, tepeden ${y.hassas}`);
});
test('hedef: yalnız değince vurulur, tepeden vuruş hassas sayılır', () => {
  const k = {x: 0, y: 1.3, z: 0, en: 3.4, derin: 6.4, boy: 2.6, hedef: true};
  assert.equal(hedefSapma(k, {x: 0, y: 5, z: 0}), null);
  assert.equal(hedefSapma(k, {x: 0, y: 3.3, z: 1}), 0);
  assert.equal(hedefSapma(k, {x: 2.4, y: 1, z: 0}), 1);
  assert.equal(hedefSapma(k, {x: 6, y: 1, z: 0}), null);
});
test('hedefli görevde saat BAŞLA ile işler, süre dolunca biter; öbür haritalarda ilk kapı beklenir', () => {
  const y = new Yaris(HARITALAR.tank), p = {x: 0, y: 6, z: 0};
  y.adim(p, p, 1); assert.equal(y.sure, 0);
  y.basladi = true; y.adim(p, p, 1); assert.equal(y.sure, 1); assert.equal(y.kalan, HARITALAR.tank.zaman.baslangic - 1);
  assert.equal(y.adim(p, p, 100), 'sure'); assert.ok(y.basarisiz);
});
test('yeni drone sıradaki hedefe dönük, havada ve durgun başlar; nitro ve çarpma sayısı korunur', () => {
  const u = new Ucus(HARITALAR.tank); Object.assign(u, {nitro: 30, carpma: 2, vx: 5});
  u.yeniDrone(0, {x: 10, z: -10});
  assert.equal(Math.round(u.yon), 45); assert.equal(u.hiz, 0); assert.equal(u.nitro, 30); assert.equal(u.carpma, 2); assert.ok(u.y > 3);
});
