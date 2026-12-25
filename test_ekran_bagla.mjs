// Büyük ekranı bağlama: kodu telefon üretir, bilgisayar yalnızca adresi açar, telefon kendiliğinden bağlanır.
// Gerçek PeerJS sunucusu kullanır (internet ister). Kullanım: GPU=1 node test_ekran_bagla.mjs [tr|en]
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sunucuAc} from './test_sunucu.mjs';
const sunucu = await sunucuAc(), KOK = `http://127.0.0.1:${sunucu.port}/`;
const DIL = process.argv[2] || 'tr', TR = DIL === 'tr';
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new',
  '--remote-debugging-port=9347', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-test-'))}`,
  // GPU=1: gerçek ekran kartıyla çizer. Yazılımsal çizimde pencereler yavaşlayıp adımları kaçırabiliyor.
  ...(process.env.GPU ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--window-size=412,915',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  'about:blank']);
process.on("uncaughtException", e => { console.log(e); edge.kill(); process.exit(1); });
const bekle = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) { await bekle(200); try { await fetch('http://127.0.0.1:9347/json/version'); break; } catch {} }

async function sekme(ad, url) {
  const t = await (await fetch('http://127.0.0.1:9347/json/new?about:blank', {method: 'PUT'})).json();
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
  await js(`localStorage.setItem('dil', '${DIL}'); localStorage.setItem('ayarlar', '{"harita":"gece","kalite":"dusuk"}'); true`);
  await cdp('Page.navigate', {url});
  await bekle(1500);
  return {js, cdp, hatalar, kapat: () => ws.close()};
}
const sonuc = [];
const kontrol = (ad, kosul, ek = '') => { sonuc.push(kosul); console.log((kosul ? 'GEÇTİ ' : 'KALDI ') + ad + ' ' + ek); };
async function bekleKadar(f, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await bekle(250); } return false; }


const cek = async (s, ad) => writeFileSync(join(process.env.CIKTI || tmpdir(), 'bagla-' + ad + '.png'), Buffer.from((await s.cdp('Page.captureScreenshot', {format: 'png'})).result.data, 'base64'));
const T = await sekme('tel', KOK);
await T.cdp('Emulation.setDeviceMetricsOverride', {width: 360, height: 640, deviceScaleFactor: 2, mobile: true});
await bekleKadar(() => T.js('!!window.durum'));
const tikla = id => T.js(`document.getElementById('${id}').click(); true`), gizli = id => T.js(`document.getElementById('${id}').hidden`);
await T.js(`document.querySelector('#tanitim .kapat').click(); true`); await bekle(400);
kontrol('eğimle oynayana menüde de öneriliyor', !await gizli('ekranOneri')); await cek(T, '1-menu');
await tikla('ekranOneri'); await bekle(1000); await bekleKadar(() => T.js('!!window.durum').catch(() => false)); await bekle(500); await cek(T, '2-bekliyor');
const adres = await T.js(`document.getElementById('bekleAdres').textContent`), kod = adres.slice(-5);
kontrol('telefon adresi gösteriyor ve bekliyor', !await gizli('bekleBilgi') && adres === KOK + 'ekran.html?kod=' + kod && await T.js(`document.getElementById('basla').disabled`), adres);
// Bilgisayar: yalnızca telefondaki adres açılır.
const P = await sekme('pc', adres);
kontrol('telefona dokunmadan bağlandı', await bekleKadar(async () => JSON.parse(await T.js('JSON.stringify(durum())')).bagli, 25000));
await bekle(4500);                        // 3 sn sessizlik bağlantıyı düşürürdü: menüde beklerken de bağlı kalmalı
const pc = async () => JSON.parse(await P.js(`JSON.stringify({bagli: document.querySelectorAll('#yuvalar .dolu').length, salon: !document.getElementById('esles').classList.contains('gizli'), kod: document.getElementById('kod').textContent})`));
let p = await pc();
kontrol('telefon menüdeyken bağlı kaldı, salon açık (harita seçilebilir)', p.bagli === 1 && p.salon && p.kod === kod, JSON.stringify(p));
kontrol('telefonda UÇ açıldı', await T.js(`!document.getElementById('basla').disabled && /^(UÇ|FLY)$/.test(document.getElementById('basla').textContent)`), await T.js(`document.getElementById('basla').textContent`));
await cek(T, '3-baglandi'); await cek(P, '4-bilgisayar');
await T.js(`setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta: 0.3 * Math.sin(performance.now() / 90), gamma: 0, alpha: 100})), 16); document.getElementById('basla').click(); true`);
kontrol('UÇ deyince bilgisayarda salon kapandı', await bekleKadar(async () => !(await pc()).salon, 6000));
await T.js(`{ const b = document.getElementById('arm'); b.dispatchEvent(new PointerEvent('pointerdown')); b.click(); } true`); await bekle(400);
kontrol('bağlıyken ARM oluyor', JSON.parse(await T.js('JSON.stringify(durum())')).kumanda.arm);
// Kod telefonda saklanır: ikinci sefer adres aynı.
await T.js(`location.href = '${KOK}'; true`); await bekle(1000); await bekleKadar(() => T.js('!!window.durum').catch(() => false));
kontrol('telefon gidince salon geri geldi', await bekleKadar(async () => (await pc()).salon, 8000));
await tikla('navEkran'); await bekle(1000); await bekleKadar(() => T.js('!!window.durum').catch(() => false));
kontrol('ikinci sefer adres aynı', await T.js(`document.getElementById('bekleAdres').textContent`) === adres);
kontrol('açık kalan bilgisayara kendiliğinden yeniden bağlandı', await bekleKadar(async () => JSON.parse(await T.js('JSON.stringify(durum())')).bagli, 20000));
kontrol('JavaScript hatası yok', !T.hatalar.length && !P.hatalar.length, [...T.hatalar, ...P.hatalar].join(' | '));
edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
