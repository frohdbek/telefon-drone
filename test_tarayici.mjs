// app/index.html'i görünmez Edge'de açar, sahte sensör verisiyle uçurur.
// Kullanım: node test_tarayici.mjs   (kendi sunucusunu açar; Edge gerekir)
import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {sunucuAc} from './test_sunucu.mjs';
const sunucu = await sunucuAc(), PORT = sunucu.port;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profil = mkdtempSync(join(tmpdir(), 'edge-test-'));
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profil}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=412,915', 'about:blank']);
const bekle = ms => new Promise(r => setTimeout(r, ms));

let hedef;
for (let i = 0; i < 50 && !hedef; i++) {
  await bekle(200);
  try { hedef = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(t => t.type === 'page'); } catch {}
}
const ws = new WebSocket(hedef.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let no = 0; const bekleyen = new Map(); const hatalar = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && bekleyen.has(d.id)) { bekleyen.get(d.id)(d); bekleyen.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') hatalar.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled') console.log('  konsol:', d.params.args.map(a => a.value ?? a.description).join(' '));
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') hatalar.push(d.params.entry.text + ' ' + (d.params.entry.url || ''));
};
const cdp = (method, params = {}) => new Promise(r => { const id = ++no; bekleyen.set(id, r); ws.send(JSON.stringify({id, method, params})); });
const js = async ifade => {
  const r = await cdp('Runtime.evaluate', {expression: ifade, awaitPromise: true, returnByValue: true, userGesture: true});
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
  return r.result?.result?.value;
};

await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
await cdp('Page.navigate', {url: `http://127.0.0.1:${PORT}/`});
await bekle(1500);

// Sahte sensör: saniyede 60 ölçüm, elde tutulan telefon gibi hafif titrer.
await js(`window.__s = {b: 0, g: 0, a: 100};
  setInterval(() => { const t = performance.now(), s = window.__s;
    dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta: s.b + 0.3 * Math.sin(t / 90), gamma: s.g, alpha: s.a}));
  }, 16); true`);
await js(`new Promise(r => { const b = document.getElementById('basla'); const t = setInterval(() => { if (!b.disabled) { clearInterval(t); b.click(); r(true); } }, 50); })`);
await bekle(1000);
const durum = () => js('JSON.stringify(durum())').then(JSON.parse);
const egim = (b, g = 0, a = 100) => js(`Object.assign(window.__s, {b: ${b}, g: ${g}, a: ${a}}); true`);
const sonuc = [];
const kontrol = (ad, kosul, ek = '') => { sonuc.push(kosul); console.log((kosul ? 'GEÇTİ ' : 'KALDI ') + ad + ' ' + ek); };

console.log('HATALAR:', hatalar, await js('JSON.stringify([document.readyState, getComputedStyle(document.getElementById("giris")).display, document.getElementById("girisDurum").textContent, location.href, typeof kodTemizle])')); let d = await durum();
kontrol('oyun ekranı açıldı, sensör geliyor', d.egim !== null, d.kumanda.neden);
kontrol('başta motorlar kapalı', !d.kumanda.arm);

// Bu test ekran kartı olmadan (yazılımla) çizer: ayrıntılı manzara çok yavaştır. Oyun bunu görüp ARM'dan
// önce kendiliğinden düşük kaliteye inmeli, yoksa yavaş kareler sensörü geciktirir ve failsafe keser.
const kaliteSonu = Date.now() + 25000;
while (await js('document.getElementById("kalite").value') !== 'dusuk' && Date.now() < kaliteSonu) await bekle(200);
kontrol('yavaş cihazda kalite kendiliğinden düştü', await js('document.getElementById("kalite").value') === 'dusuk');
// Geçiş ekranı kısa süre dondurur: art arda 15 kare 100 ms'den hızlı gelene kadar bekle (en çok 20 sn).
const akti = await js(`new Promise(r => { let o = performance.now(), n = 0; const son = o + 20000;
  const f = () => { const t = performance.now(); n = t - o < 100 ? n + 1 : 0; o = t; n >= 15 || t > son ? r(n >= 15) : requestAnimationFrame(f); }; requestAnimationFrame(f); })`);
kontrol('düşük kalitede kareler akıyor', akti);

// Düz tutarak ARM: önce eğ, sonra 2+ sn düz tut.
await egim(40); await bekle(600); await egim(0); await bekle(2600);
d = await durum();
kontrol('eğip düz tutunca ARM oldu', d.kumanda.arm, d.kumanda.neden);

// 3-2-1: ARM'dan sonra drone 3 sn yerde bekler (motorlar açık ama kalkış yok).
kontrol('ARM sonrası geri sayım başladı', d.geriSayim > 0, `kalan ${d.geriSayim}`);
await js(`const g = document.getElementById('gaz'); g.value = 60; g.dispatchEvent(new Event('input')); true`);
await egim(-20); await bekle(1200);
d = await durum();
kontrol('geri sayımda drone yerde bekliyor', d.ucus.y === 0 && d.geriSayim > 0, `y=${d.ucus.y.toFixed(2)} sayım=${d.geriSayim.toFixed(1)}`);
const ekranYazisi = await js(`document.getElementById('mesaj').textContent`);
kontrol('ekranda sayı görünüyor', /^[123]$/.test(ekranYazisi), JSON.stringify(ekranYazisi));

// Sayım bitince: gaz %60 + öne eğ, drone kalkıp ileri gitmeli.
await bekle(5000);
d = await durum();
kontrol('gaz %60 + öne eğim: yükseldi ve ileri (-z) gitti', d.ucus.y > 1 && d.ucus.z < -2, `y=${d.ucus.y.toFixed(1)} z=${d.ucus.z.toFixed(1)}`);

// Nitro: basılı tutunca hızlanmalı, enerji azalmalı.
const hizOnce = await js(`pist.ucus.hiz`).catch(() => null);
await js(`document.getElementById('nitro').dispatchEvent(new PointerEvent('pointerdown', {pointerId: 1})); true`).catch(() => {});
await bekle(1000);
d = await durum();
kontrol('nitro basılıyken aktif ve enerji azalıyor', d.nitro && d.nitro.aktif && d.nitro.seviye < 100, JSON.stringify(d.nitro));
await js(`document.getElementById('nitro').dispatchEvent(new PointerEvent('pointerup', {pointerId: 1})); true`);
await bekle(300);
d = await durum();
kontrol('nitro bırakılınca kapandı', d.nitro && !d.nitro.aktif);

// Telefonu sağa çevir (alpha azalır): drone sağa dönmeli.
await egim(0, 0, 60); await bekle(1000);
d = await durum();
kontrol('telefonu sağa çevirince sağa döndü', d.ucus.yon > 20 && d.kumanda.yaw > 0, `yön=${d.ucus.yon.toFixed(0)}°`);
await egim(0, 0, 100);

// Sayfa donması: ölçüm zamanlayıcısını 1,2 sn durdur. Failsafe motoru kesmeli.
await js(`const t0 = performance.now(); while (performance.now() - t0 < 1200) {} true`);
await bekle(100);
d = await durum();
kontrol('1,2 sn donmada failsafe motorları kesti', !d.kumanda.arm, d.kumanda.neden);
await bekle(3000);
d = await durum();
kontrol('failsafe sonrası kendiliğinden ARM olmadı', !d.kumanda.arm && !d.kumanda.hareketArm);

// Düğmeyle ARM, sonra DURDUR.
await js(`document.getElementById('arm').click(); true`);
await bekle(200);
kontrol('ARM düğmesi çalıştı', (await durum()).kumanda.arm);
await js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`);
await bekle(200);
kontrol('DURDUR düğmesi çalıştı', !(await durum()).kumanda.arm);

// --- Ayarlar: duyarlılık profili, sihirbaz, grafik, drone seçimi ---
await js(`document.getElementById('oyunAyar').click(); true`);
await bekle(300);
kontrol('ayarlar paneli açıldı', await js(`document.getElementById('ayarlar').classList.contains('acik')`));
await js(`document.querySelector('[data-duyar=acemi]').click(); true`);
let ka = await js(`JSON.stringify({maks: KUMANDA_AYAR.MAKS_ACI, olu: KUMANDA_AYAR.OLU_BOLGE, egri: KUMANDA_AYAR.EGRI, yum: KUMANDA_AYAR.YUMUSATMA})`).then(JSON.parse);
kontrol('Acemi profili kumanda ayarlarını değiştirdi', ka.maks === 22 && ka.olu === 4 && ka.egri === 1.6 && Math.abs(ka.yum - 0.16) < 1e-9, JSON.stringify(ka));
await js(`document.getElementById('maksAci').value = 25; document.getElementById('maksAci').dispatchEvent(new Event('input')); true`);
kontrol('kaydırıcı açı sınırını değiştirdi, profil "özel" oldu', await js(`KUMANDA_AYAR.MAKS_ACI === 25 && durum().ayar.duyar === 'ozel'`));
// Canlı grafik: birkaç kare çizildi mi (kanvasta boş olmayan piksel var mı)?
await egim(-10); await bekle(800);
kontrol('canlı grafik çiziliyor', await js(`(() => { const c = document.getElementById('grafik'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; })()`));
// Sihirbaz: dört yönde 3 sn.
await js(`document.getElementById('sihirbaz').click(); true`);
await egim(-20, 0); await bekle(3100); await egim(20, 0); await bekle(3050);
await egim(0, 20); await bekle(3050); await egim(0, -20); await bekle(3100); await egim(0, 0);
await bekle(300);
const er = await js(`JSON.stringify({erim: durum().ayar.erim, olcek: KUMANDA_AYAR.OLCEK, maks: KUMANDA_AYAR.MAKS_ACI})`).then(JSON.parse);
kontrol('sihirbaz rahat eğimi ~20° buldu ve ölçeği ayarladı', er.erim > 18 && er.erim < 22 && Math.abs(er.olcek - er.maks / er.erim) < 1e-6, JSON.stringify(er));
// Oyun ayarları, drone seçimi.
await js(`document.getElementById('geriSayim').click(); true`);
kontrol('"3-2-1" kapatılabiliyor', await js(`durum().ayar.geriSayim === false`));
await js(`document.querySelector('#droneAyar input[value=kargo]').click(); true`);
kontrol('Kargo drone seçildi', await js(`durum().profil === 'kargo' && durum().ayar.profil === 'kargo'`));
await js(`document.querySelector('#droneAyar .renkTopu.kilitli').click(); true`);
kontrol('kilitli renk seçilemiyor, yazı çıktı', await js(`durum().ayar.renk === 'beyaz' && /★/.test(document.querySelector('#droneAyar .yildizYazi').textContent)`));
await js(`document.querySelector('[data-kamera=tepe]').click(); true`);
kontrol('kamera modu yüksekten oldu', await js(`pistNesnesi().kamera === 'tepe'`));
await js(`document.getElementById('ayarKapat').click(); document.getElementById('kameraDugme').click(); true`);
kontrol('kamera düğmesi modu döndürdü (yüksekten → arkadan)', await js(`pistNesnesi().kamera === 'takip'`));

// Görüntü al.
const r = await cdp('Page.captureScreenshot', {format: 'png'});
const {writeFileSync} = await import('node:fs');
writeFileSync(join(tmpdir(), 'telefon-drone-tek.png'), Buffer.from(r.result.data, 'base64'));

// Menüye dönüş: motor kapalı kalır, menüdeyken ARM olmaz, başka harita seçilip yeniden uçulabilir.
await js(`document.getElementById('menuDugme').click()`); await bekle(500);
const menuGorunur = () => js(`getComputedStyle(document.getElementById('giris')).display !== 'none'`);
kontrol('menü düğmesi menüye döndürüyor', await menuGorunur());
await js(`document.getElementById('arm').click()`); await bekle(200);
kontrol('menü açıkken ARM olmuyor', !(await durum()).kumanda.arm);
await js(`{ const k = document.getElementById('kayan'); k.scrollLeft = 0; }`); await bekle(600);
await js(`document.getElementById('basla').click()`);
for (let i = 0; i < 100 && await menuGorunur(); i++) await bekle(200);
kontrol('kaydırılan harita açıldı', !(await menuGorunur()) && (await durum()).harita === 'egitim', (await durum()).harita);
await js('history.back()'); await bekle(500);
kontrol('Android geri tuşu menüye döndürüyor', await menuGorunur());

// Gerçekçi mod: menüden seçilir, gaz sağdaki dikey çubukla kesintisiz verilir.
await js(`document.querySelector('[data-mod=gercekci]').click(); document.getElementById('basla').click(); true`);
for (let i = 0; i < 100 && await menuGorunur(); i++) await bekle(200);
await bekle(1000);
kontrol('Gerçekçi: gerçek itki ve FPV kamera açıldı', await js(`pistNesnesi().ucus.gercek === true && pistNesnesi().kamera === 'fpv'`));
const cubuk = await js(`(() => { const k = document.getElementById('gazSira').getBoundingClientRect(); return JSON.stringify({x: k.x + k.width / 2, alt: k.bottom, boy: k.height, en: k.width, tas: k.right > innerWidth || k.bottom > innerHeight}); })()`).then(JSON.parse);
kontrol('gaz çubuğu dikey ve ekrana sığıyor', cubuk.boy > cubuk.en * 2 && !cubuk.tas, JSON.stringify(cubuk));
const dokun = (type, y) => cdp('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x: cubuk.x, y, id: 7}]});
const ortaY = cubuk.alt - cubuk.boy / 2;
await dokun('touchStart', ortaY); await dokun('touchMove', ortaY - 60); await dokun('touchEnd');
kontrol('motor kapalıyken çubuk gaz vermiyor', (await durum()).gaz === 0);
await js(`{ const a = document.getElementById('arm'); a.dispatchEvent(new PointerEvent('pointerdown')); a.click(); } true`); await bekle(300);
await dokun('touchStart', ortaY); await bekle(50);
kontrol('çubuğa dokunmak gazı sıçratmıyor', (await durum()).gaz === 0 && (await durum()).kumanda.arm);
await dokun('touchMove', ortaY - cubuk.boy * 0.4); await dokun('touchMove', ortaY - cubuk.boy * 0.63); await dokun('touchEnd'); await bekle(100);
d = await durum();
kontrol('gaz %5 kademesiz değişti ve parmak kalkınca kaldı', d.gaz >= 61 && d.gaz <= 65 && d.gaz % 5 !== 0, `gaz=${d.gaz}`);
const vyOku = () => js(`pistNesnesi().ucus.vy`);
let vy1 = 0; for (let i = 0; i < 60 && vy1 < 0.3; i++) { await bekle(100); vy1 = await vyOku(); }
await bekle(600); const vy2 = await vyOku();
kontrol('sabit gazda tırmanma hızlanıyor (itki)', vy1 >= 0.3 && vy2 > vy1 + 0.3, `${vy1.toFixed(2)} → ${vy2.toFixed(2)} m/sn`);
const gazOnce = (await durum()).gaz;
await js(`dispatchEvent(new DeviceMotionEvent('devicemotion', {acceleration: {x: 0, y: 0, z: 9}, accelerationIncludingGravity: {x: 0, y: 0, z: 18.8}, interval: 16})); true`);
await bekle(100);
await dokun('touchStart', ortaY); await dokun('touchMove', ortaY + 500); await dokun('touchMove', ortaY + 500 - cubuk.boy * 0.2); await dokun('touchEnd'); await bekle(100);
d = await durum();
kontrol('el sarsılması gazı değiştirmedi, çubuk uçtan hemen geri döndü', gazOnce > 60 && d.gaz >= 18 && d.gaz <= 22, `${gazOnce} → ${d.gaz}`);
await js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`); await bekle(300);
kontrol('durunca gaz 0', (await durum()).gaz === 0);
await js('history.back()'); await bekle(500);
await js(`document.querySelector('[data-mod=kolay]').click(); true`);
kontrol('Kolay moda dönünce eski uçuş geri geldi', await js(`pistNesnesi().ucus.gercek === false && pistNesnesi().kamera === 'takip' && document.getElementById('gazSira').clientHeight < 80`));

// Tank avı: tanka değince patlama, saat durur, yeni drone kalkar. Görev kamerası öbür haritaların ayarını bozmaz.
await js(`{ const k = document.getElementById('kayan'); k.scrollLeft = Object.keys(HARITALAR).indexOf('tank') * k.clientWidth; }`); await bekle(600);
await js(`document.getElementById('basla').click()`);
for (let i = 0; i < 100 && await menuGorunur(); i++) await bekle(200);
await bekle(1000);
kontrol('tank avı bodycam ile açıldı, ayar aynı kaldı', await js(`pistNesnesi().harita === 'tank' && pistNesnesi().kamera === 'bodycam' && durum().ayar.kamera === 'takip'`));
await js(`{ const a = document.getElementById('arm'); a.dispatchEvent(new PointerEvent('pointerdown')); a.click(); } true`); await bekle(600);
kontrol('kalkınca saat işliyor ve bodycam yazıları çıktı', await js(`pistNesnesi().yaris.isliyor && /m$/.test(document.querySelector('.osdHedef span').textContent)`));
await js(`{ const h = HARITALAR.tank.kapilar[0]; Object.assign(pistNesnesi().ucus, {x: h.x, y: 3.2, z: h.z, vx: 0, vy: -1, vz: 0}); window.__sure = null; } true`);
for (let i = 0; i < 40 && !(await js(`pistNesnesi().yaris.gecilen`)); i++) await bekle(50);
const vurus = await js(`JSON.stringify({n: pistNesnesi().yaris.gecilen, sure: pistNesnesi().yaris.sure, ceza: pistNesnesi().yaris.ceza})`).then(JSON.parse);
kontrol('tank vuruldu, çarpma cezası yazılmadı', vurus.n === 1 && !vurus.ceza, JSON.stringify(vurus));
await bekle(1000);
kontrol('patlama sırasında saat durdu', await js(`pistNesnesi().yaris.sure`) === vurus.sure);
for (let i = 0; i < 100 && await js(`pistNesnesi().yaris.sure`) === vurus.sure; i++) await bekle(100);
const yeni = await js(`JSON.stringify({x: pistNesnesi().ucus.x, z: pistNesnesi().ucus.z, arm: durum().kumanda.arm})`).then(JSON.parse);
kontrol('yeni drone kalkış yerinden sürüyor, motorlar açık', yeni.arm && Math.hypot(yeni.x, yeni.z) < 6, JSON.stringify(yeni));
await js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`); await bekle(300);

kontrol('sayfada JavaScript hatası yok', hatalar.length === 0, hatalar.join(' | '));
ws.close(); edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
