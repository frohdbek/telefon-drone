// İki cihaz modu uçtan uca: bir pencere bilgisayar (ekran.html), bir pencere telefon (?ekran=KOD).
// Gerçek PeerJS eşleşme sunucusunu kullanır (internet gerekir). Edge gerekir.
// Kullanım: node test_iki_cihaz.mjs [tr|en]   (kendi sunucusunu açar)
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {sunucuAc} from './test_sunucu.mjs';
const sunucu = await sunucuAc(), KOK = `http://127.0.0.1:${sunucu.port}/`;
const DIL = process.argv[2] || 'tr';  // tarayıcı dili: tr ya da en
const BEKLENIYOR = DIL === 'tr' ? 'Telefon bekleniyor' : 'Waiting for phone';
const YANLIS_KOD = DIL === 'tr' ? /bulunamadı|aranıyor|deneniyor/ : /not found|Looking|retrying/i;
console.log('Tarayıcı dili:', DIL);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new',
  '--remote-debugging-port=9335', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-test-'))}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1000,700',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  'about:blank']);
const bekle = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) { await bekle(200); try { await fetch('http://127.0.0.1:9335/json/version'); break; } catch {} }

async function sekme(ad, url) {
  const t = await (await fetch('http://127.0.0.1:9335/json/new?about:blank', {method: 'PUT'})).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let no = 0; const b = new Map(), hatalar = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (b.has(d.id)) { b.get(d.id)(d); b.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') hatalar.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') { if (!/favicon\.ico$/.test(d.params.entry.url || '')) hatalar.push(d.params.entry.text + ' ' + (d.params.entry.url || '')); }
    if (d.method === 'Runtime.consoleAPICalled') console.log(`  [${ad}]`, d.params.args.map(a => a.value ?? a.description).join(' '));
  };
  const cdp = (method, params = {}) => new Promise(r => { const id = ++no; b.set(id, r); ws.send(JSON.stringify({id, method, params})); });
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
  await cdp('Emulation.setFocusEmulationEnabled', {enabled: true});
  const js = async ifade => {
    const r = await cdp('Runtime.evaluate', {expression: ifade, awaitPromise: true, returnByValue: true, userGesture: true});
    if (r.result?.exceptionDetails) throw new Error(ad + ': ' + r.result.exceptionDetails.exception?.description);
    return r.result?.result?.value;
  };
  // Dili sayfanın kendi kaydıyla seç (ayarlardaki dil düğmesiyle aynı yol), sonra asıl sayfayı aç.
  await cdp('Page.navigate', {url: KOK + 'dil.js'}); await bekle(300);
  await js(`localStorage.setItem('dil', '${DIL}'); true`);
  await cdp('Page.navigate', {url});
  await bekle(1500);
  return {js, cdp, hatalar, kapat: () => ws.close()};
}
const sonuc = [];
const kontrol = (ad, kosul, ek = '') => { sonuc.push(kosul); console.log((kosul ? 'GEÇTİ ' : 'KALDI ') + ad + ' ' + ek); };
async function bekleKadar(f, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await bekle(250); } return false; }

// --- Bilgisayar ---
const pc = await sekme('pc', KOK + 'ekran.html');
const pcDurum = () => pc.js('JSON.stringify(droneDurumu())').then(JSON.parse);
const kayitli = await bekleKadar(async () => (await pc.js(`document.getElementById('baglanti').textContent`)) === BEKLENIYOR);
const kod = (await pcDurum()).kod;
kontrol('bilgisayar eşleşme sunucusuna kaydoldu', kayitli, 'kod=' + kod);
kontrol('QR çizildi', await pc.js(`!!document.querySelector('#qr img')?.naturalWidth`));

// --- Telefon ---
async function telefonAc(k) {
  const tel = await sekme('tel', KOK + '?ekran=' + k);
  await tel.js(`window.__s = {b: 0, g: 0, a: 100};
    setInterval(() => { const t = performance.now(), s = window.__s;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta: s.b + 0.3 * Math.sin(t / 90), gamma: s.g, alpha: s.a}));
    }, 16); true`);
  await tel.js(`new Promise(r => { const b = document.getElementById('basla'); const t = setInterval(() => { if (!b.disabled) { clearInterval(t); b.click(); r(true); } }, 50); })`);
  return tel;
}

// Yanlış kodla: ARM olmamalı.
const yanlis = await telefonAc('ZZZZZZ');
await bekle(2000);
await yanlis.js(`document.getElementById('arm').click(); true`);
await bekle(300);
let d = JSON.parse(await yanlis.js('JSON.stringify(durum())'));
kontrol('bilgisayara bağlı değilken ARM olmuyor', !d.kumanda.arm, d.kumanda.neden);
kontrol('yanlış kodda anlaşılır uyarı', YANLIS_KOD.test(await yanlis.js(`document.getElementById('uzakBaglanti').textContent`)),
        await yanlis.js(`document.getElementById('uzakBaglanti').textContent`));
yanlis.kapat();

const tel = await telefonAc(kod);
const telDurum = () => tel.js('JSON.stringify(durum())').then(JSON.parse);
kontrol('telefon bilgisayara bağlandı', await bekleKadar(async () => (await telDurum()).bagli),
        await tel.js(`document.getElementById('uzakBaglanti').textContent`));
kontrol('bilgisayar telefonu gördü', await bekleKadar(async () => (await pcDurum()).bagli));
kontrol('sayfa dili doğru (iki sekme)', await pc.js('document.documentElement.lang') === DIL && await tel.js('document.documentElement.lang') === DIL);
kontrol('telefonda pist çizilmiyor', await tel.js(`getComputedStyle(document.getElementById('sahne')).display === 'none'`));

// Düz tutarak ARM, gaz 60, öne eğ.
const egim = (b, g = 0, a = 100) => tel.js(`Object.assign(window.__s, {b: ${b}, g: ${g}, a: ${a}}); true`);
await egim(40); await bekle(600); await egim(0); await bekle(2600);
d = await pcDurum();
kontrol('telefonda ARM -> bilgisayarda motorlar açık', d.komut.arm, d.komut.neden);
await tel.js(`const g = document.getElementById('gaz'); g.value = 60; g.dispatchEvent(new Event('input')); true`);
await egim(-20); await bekle(3000);
d = await pcDurum();
kontrol('bilgisayardaki drone kalktı ve ileri gitti', d.y > 1 && d.z < -2, `y=${d.y.toFixed(1)} z=${d.z.toFixed(1)}`);
await egim(0);

// Telefon 1,5 sn donsun: bilgisayar motoru kesmeli, telefon dönünce de kapalı kalmalı.
await tel.js(`const t0 = performance.now(); while (performance.now() - t0 < 1500) {} true`);
d = await pcDurum();
kontrol('telefon donunca bilgisayar motorları kesti', !d.komut.arm, d.komut.neden);
await bekle(2500);
const td = await telDurum();
d = await pcDurum();
kontrol('bağlantı dönünce ikisi de kapalı, kendiliğinden ARM yok', !td.kumanda.arm && !d.komut.arm, `tel: ${td.kumanda.neden}`);

// Düğmeyle yeniden ARM ve DURDUR.
await tel.js(`document.getElementById('arm').click(); true`);
kontrol('düğmeyle yeniden ARM bilgisayara ulaştı', await bekleKadar(async () => (await pcDurum()).komut.arm, 3000));
await tel.js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`);
kontrol('DURDUR bilgisayara ulaştı', await bekleKadar(async () => !(await pcDurum()).komut.arm, 3000));

// Telefon sekmesi kapanırsa (bağlantı tamamen gider) bilgisayar motoru keser.
// Gerçek dokunuş: önce pointerdown, sonra click.
await tel.js(`const b = document.getElementById('arm'); b.dispatchEvent(new PointerEvent('pointerdown')); b.click(); true`);
kontrol('ikinci dokunuşla yeniden ARM', await bekleKadar(async () => (await pcDurum()).komut.arm, 3000));
const t0 = Date.now();
await tel.cdp('Page.navigate', {url: 'about:blank'});
console.log('  navigate döndü:', Date.now() - t0, 'ms; telefon adresi:', await tel.js('location.href'));
for (let i = 0; i < 8; i++) {
  const x = await pc.js('JSON.stringify((d => [d.komut.arm, d.sonKomutMs, d.sira])(droneDurumu()))').catch(e => e.message);
  console.log('  ', Date.now() - t0, 'ms: pc [arm, son komuttan beri ms, sıra] =', x);
  await bekle(250);
}
d = await pcDurum();
kontrol('telefon gidince 1 sn içinde motorlar kesildi', !d.komut.arm, d.komut.neden);

kontrol('telefon gidince bilgisayar kodu yeniden gösterdi', await bekleKadar(async () =>
  !(await pcDurum()).bagli && await pc.js(`!document.getElementById('esles').classList.contains('gizli')`), 6000),
  await pc.js(`document.getElementById('baglanti').textContent`));
const r = await pc.cdp('Page.captureScreenshot', {format: 'png'});
writeFileSync(join(tmpdir(), 'telefon-drone-pc.png'), Buffer.from(r.result.data, 'base64'));
kontrol('JavaScript hatası yok', pc.hatalar.length + tel.hatalar.length === 0, [...pc.hatalar, ...tel.hatalar].join(' | '));
edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
