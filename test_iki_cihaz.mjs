// İki cihaz modu uçtan uca: bir pencere bilgisayar (ekran.html), iki pencere telefon (?ekran=KOD).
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
const kayitli = await bekleKadar(async () => (await pc.js(`document.getElementById('eslesDurum').textContent`)) === BEKLENIYOR);
const kod = (await pcDurum()).kod;
kontrol('bilgisayar eşleşme sunucusuna kaydoldu', kayitli, 'kod=' + kod);
kontrol('QR çizildi', await pc.js(`!!document.querySelector('#qr img')?.naturalWidth`));

// Test ekran kartı olmadan çizer: ayrıntılı manzara çok yavaş, sayfa kendiliğinden düşük kaliteye iner ve o sırada
// kısa süre donar. Bu donma ARM anına denk gelirse failsafe haklı olarak keser; o yüzden önce kareler aksın.
kontrol('yavaş bilgisayarda kalite kendiliğinden düştü', await bekleKadar(() => pc.js(`document.getElementById('kalite').value === 'dusuk'`), 25000));
kontrol('bilgisayarda kareler akıyor', await pc.js(`new Promise(r => { let o = performance.now(), n = 0; const son = o + 20000;
  const f = () => { const t = performance.now(); n = t - o < 150 ? n + 1 : 0; o = t; n >= 15 || t > son ? r(n >= 15) : requestAnimationFrame(f); }; requestAnimationFrame(f); })`));

// --- Telefon ---
async function telefonAc(k, ad = 'tel') {
  const tel = await sekme(ad, KOK + '?oda=' + k);
  await tel.js(`window.__s = {b: 0, g: 0, a: 100};
    setInterval(() => { const t = performance.now(), s = window.__s;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta: s.b + 0.3 * Math.sin(t / 90), gamma: s.g, alpha: s.a}));
    }, 16); true`);
  await tel.js(`new Promise(r => { const b = document.getElementById('basla'); const t = setInterval(() => { if (!b.disabled) { clearInterval(t); b.click(); r(true); } }, 50); })`);
  return tel;
}

// Yanlış kodla: ARM olmamalı.
const yanlis = await telefonAc('ZZZZZ');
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
await egim(-20); await bekle(6000);   // 3 sn geri sayım + 3 sn uçuş
d = await pcDurum();
kontrol('bilgisayardaki drone kalktı ve ileri gitti', d.y > 1 && d.z < -2, `y=${d.y.toFixed(1)} z=${d.z.toFixed(1)}`);
await egim(0);

// --- İkinci telefon aynı koda katılır: ayrı numara, ayrı drone ---
const tel2 = await telefonAc(kod, 'tel2');
const tel2Durum = () => tel2.js('JSON.stringify(durum())').then(JSON.parse);
kontrol('ikinci telefon bağlandı', await bekleKadar(async () => (await tel2Durum()).uzakYaris?.oyuncu === 2),
        await tel2.js(`document.getElementById('oyuncuBilgi').textContent`));
d = await pcDurum();
kontrol('bilgisayarda iki oyuncu', d.bagliSayisi === 2 && d.oyuncular.map(o => o.no).join() === '1,2', JSON.stringify(d.oyuncular.map(o => o.no)));
kontrol('ilk telefon hâlâ 1. oyuncu', (await telDurum()).uzakYaris?.oyuncu === 1);
kontrol('kod kartı ikinci telefonla kapandı', !d.kartAcik);
await tel2.js(`document.getElementById('arm').click(); true`);
kontrol('ikinci telefonda ARM -> yalnızca 2. drone açık', await bekleKadar(async () => (await pcDurum()).oyuncular[1]?.komut.arm, 3000));
// Kaydırıcı motor kapalıyken 0'da kilitli: telefonun ekranı ARM'ı işleyene kadar bekle.
await bekleKadar(async () => !(await tel2.js(`document.getElementById('gaz').disabled`)), 3000);
await tel2.js(`const g = document.getElementById('gaz'); g.value = 70; g.dispatchEvent(new Event('input')); true`);
await bekle(5500);   // 3 sn geri sayım + 2,5 sn uçuş
d = await pcDurum();
kontrol('iki drone ayrı yerde, ikisi de havada', d.oyuncular[0].y > 1 && d.oyuncular[1].y > 1 && Math.abs(d.oyuncular[0].x - d.oyuncular[1].x) > 0.5,
        d.oyuncular.map(o => `${o.no}: x=${o.x.toFixed(1)} y=${o.y.toFixed(1)} z=${o.z.toFixed(1)} gaz=${o.komut.gaz} arm=${o.komut.arm} (${o.komut.neden})`).join(' | ') +
        ` tel2: gaz=${(await tel2Durum()).gaz} kaydırıcı=${await tel2.js("document.getElementById('gaz').disabled")}`);
// Bölünmüş ekran (varsayılan açık): iki bölme yan yana, her kart kendi bölmesinde.
d = await pcDurum();
kontrol('ekran ikiye bölündü, kartlar kendi bölmesinde', d.bolmeler?.length === 2 && d.bolmeler[1].x > 400 &&
        d.kartlar[0].x < d.bolmeler[1].x && d.kartlar[1].x >= d.bolmeler[1].x, JSON.stringify({b: d.bolmeler, k: d.kartlar}));
let r = await pc.cdp('Page.captureScreenshot', {format: 'png'});
writeFileSync(join(tmpdir(), 'telefon-drone-pc-iki.png'), Buffer.from(r.result.data, 'base64'));
await pc.js(`document.getElementById('bol').click(); true`);
await bekle(300);
d = await pcDurum();
kontrol('"Ekranı böl" kapatınca tek görüntü', d.bolmeler === null);
r = await pc.cdp('Page.captureScreenshot', {format: 'png'});
writeFileSync(join(tmpdir(), 'telefon-drone-pc-tek.png'), Buffer.from(r.result.data, 'base64'));
await pc.js(`document.getElementById('bol').click(); true`);

// Telefon 1,5 sn donsun: bilgisayar motoru kesmeli, telefon dönünce de kapalı kalmalı.
await tel.js(`const t0 = performance.now(); while (performance.now() - t0 < 1500) {} true`);
d = await pcDurum();
kontrol('telefon donunca bilgisayar motorları kesti', !d.komut.arm, d.komut.neden);
kontrol('öbür telefonun drone\'u uçmaya devam etti', d.oyuncular[1].komut.arm, d.oyuncular[1].komut.neden);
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
// İkinci telefon önce durdurup ayrılır.
await tel2.js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`);
kontrol('ikinci telefon DURDUR', await bekleKadar(async () => !(await pcDurum()).oyuncular[1]?.komut.arm, 3000));
await tel2.cdp('Page.navigate', {url: 'about:blank'});
kontrol('ikinci telefon gidince yalnızca o "bağlantı yok"', await bekleKadar(async () => {
  const x = await pcDurum(); return x.bagliSayisi === 1 && x.oyuncular[0].bagli && !x.oyuncular[1].bagli; }, 6000));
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
  !(await pcDurum()).bagli && await pc.js(`!document.getElementById('esles').classList.contains('gizli')`), 6000));
// Arka plandaki sekmede tarayıcı kareleri durdurabilir: yazıyı okumadan önce öne getir.
await pc.cdp('Page.bringToFront');
await bekle(500);
kontrol('kod kartında "Telefon bekleniyor"', await pc.js(`document.getElementById('eslesDurum').textContent`) === BEKLENIYOR,
  await pc.js(`document.getElementById('eslesDurum').textContent`));
r = await pc.cdp('Page.captureScreenshot', {format: 'png'});
writeFileSync(join(tmpdir(), 'telefon-drone-pc.png'), Buffer.from(r.result.data, 'base64'));
kontrol('JavaScript hatası yok', pc.hatalar.length + tel.hatalar.length + tel2.hatalar.length === 0, [...pc.hatalar, ...tel.hatalar, ...tel2.hatalar].join(' | '));
edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
