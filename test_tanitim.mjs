// İlk açılış tanıtımı ve joystick: sensör hiç yokken kollarla uçuş.
// Aynı bilgisayarda çalışır: iki ayrı internet arasındaki bağlantıyı SINAMAZ. İnternet ve Edge gerekir.
// Kullanım: node test_tanitim.mjs [tr|en]   (GPU=1 ile ekran kartını kullanır: daha hızlı ve kararlı)
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sunucuAc} from './test_sunucu.mjs';
const sunucu = await sunucuAc(), KOK = `http://127.0.0.1:${sunucu.port}/`;
const DIL = process.argv[2] || 'tr', TR = DIL === 'tr';
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new',
  '--remote-debugging-port=9341', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-test-'))}`,
  // GPU=1: gerçek ekran kartıyla çizer. Yazılımsal çizimde pencereler yavaşlayıp adımları kaçırabiliyor.
  ...(process.env.GPU ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--window-size=412,915',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  'about:blank']);
process.on("uncaughtException", e => { console.log(e); edge.kill(); process.exit(1); });
const bekle = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) { await bekle(200); try { await fetch('http://127.0.0.1:9341/json/version'); break; } catch {} }

async function sekme(ad, url) {
  const t = await (await fetch('http://127.0.0.1:9341/json/new?about:blank', {method: 'PUT'})).json();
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


const cek = async ad => writeFileSync(join(process.env.CIKTI || tmpdir(), 'tanitim-' + ad + '.png'), Buffer.from((await A.cdp('Page.captureScreenshot', {format: 'png'})).result.data, 'base64'));
const A = await sekme('A', KOK), js = A.js;
await A.cdp('Emulation.setDeviceMetricsOverride', {width: 360, height: 640, deviceScaleFactor: 2, mobile: true});
await bekleKadar(() => js('!!window.durum'));
const d = async () => JSON.parse(await js('JSON.stringify(durum())'));
const acik = id => js(`document.getElementById('${id}').classList.contains('acik')`);
const tikla = s => js(`document.querySelector(${JSON.stringify(s)}).click(); true`);
// Kolu it: x sağa, y yukarı, -1..1. Parmak basılı kalır.
const it = (id, x, y, no) => js(`{ const e = document.getElementById('${id}'), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  e.setPointerCapture = () => {};      // sahte dokunuş gerçek parmak değil: yakalama hata verirdi
  e.dispatchEvent(new PointerEvent('pointerdown', {pointerId: ${no}, clientX: x, clientY: y}));
  e.dispatchEvent(new PointerEvent('pointermove', {pointerId: ${no}, clientX: x + ${x} * r.width * 0.4, clientY: y - ${y} * r.width * 0.4})); } true`);
const armBas = () => js(`{ const b = document.getElementById('arm'); b.dispatchEvent(new PointerEvent('pointerdown')); b.click(); } true`);
const birak = (id, no) => js(`document.getElementById('${id}').dispatchEvent(new PointerEvent('pointerup', {pointerId: ${no}})); true`);

kontrol('ilk açılışta tanıtım kendiliğinden geldi', await acik('tanitim'));
await bekle(400); await cek('1-secim');
await tikla('#tanitimSec [data-kumanda=egim]');
kontrol('eğim seçilince önce bilgisayar ekranı öneriliyor', await js(`!document.getElementById('tanitimOneri').hidden && document.getElementById('tanitimAnlat').hidden`));
await bekle(300); await cek('1b-oneri');
await tikla('#oneriTelefon');
kontrol('yalnız telefon: kamera anlatımı yok, eğitim var', await js(`document.getElementById('anlatKamera').hidden && !document.getElementById('tanitimEgitim').hidden && !document.getElementById('tanitimBitir').hidden`));
await tikla('#tanitimGeri'); await tikla('#oneriEkran');
kontrol('eğim seçilince iki figürlü kart var', await js(`document.querySelectorAll('#tanitimAnlat .figur canvas').length === 2 && !document.querySelector('[data-icin=egim]').hidden && document.querySelector('[data-icin=joystick]').hidden`));
await bekle(3900); await cek('2-egim');
kontrol('3D figürler kart oranında çizildi', await js(`[...document.querySelectorAll('.figur canvas')].every(c => Math.abs(c.height / c.width - 4 / 3) < 0.02 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v > 200))`));
await js(`document.querySelector('#tanitim .panelKutu').scrollTop = 9999; true`); await bekle(200); await cek('3-egim-alt');
await tikla('#tanitimGeri'); await tikla('#tanitimGeri');
await tikla('#tanitim .kapat');
kontrol('Atla tanıtımı kapattı, harita ve kumanda değişmedi', !await acik('tanitim') && (await d()).ayar.harita === 'gece' && (await d()).ayar.kumanda === 'egim');
await A.cdp('Page.reload'); await bekle(500); await bekleKadar(() => js('!!window.durum').catch(() => false));
kontrol('ikinci açılışta tanıtım gelmiyor', !await acik('tanitim'));
await tikla('#tanitimAc');
await tikla('#tanitimSec [data-kumanda=joystick]'); await bekle(300); await cek('4-joystick');
await tikla('#tanitimEgitim');
kontrol('eğitim uçuşu sensör olmadan açıldı', await bekleKadar(async () => (await d()).harita === 'egitim' && await js(`getComputedStyle(document.getElementById('giris')).display === 'none'`), 20000));
await bekle(2600);
kontrol('"sensör gelmiyor" uyarısı çıkmıyor', (await d()).egim === null && !/Sens|sens/.test(await js(`document.getElementById('mesaj').textContent`)));
await it('kolSag', 0, 1, 5); await bekle(500); await birak('kolSag', 5); await bekle(2600);
kontrol('kolu oynatmak motoru açmıyor', !(await d()).kumanda.arm);
await cek('5-yerde');
await armBas(); await bekle(300);
kontrol('ARM düğmesiyle motor açıldı, gaz 0', (await d()).kumanda.arm && (await d()).gaz === 0, (await d()).kumanda.neden);
await bekleKadar(async () => (await d()).geriSayim <= 0, 8000);
await it('kolSol', 0, 1, 1); await bekle(1200);
kontrol('sol kol yukarı: yükseliyor', (await d()).gaz === 100 && (await d()).ucus.y > 1, JSON.stringify((await d()).ucus));
await birak('kolSol', 1); await bekle(700);
const y1 = (await d()).ucus.y; await bekle(800); const y2 = (await d()).ucus.y;
kontrol('sol kol bırakılınca %50, asılı kaldı', (await d()).gaz === 50 && Math.abs(y1 - y2) < 0.3, `${y1.toFixed(2)} -> ${y2.toFixed(2)}`);
const z0 = (await d()).ucus.z; await it('kolSag', 0, 1, 2); await bekle(1000); await cek('6-ucus');
kontrol('sağ kol yukarı: ileri gidiyor', (await d()).ucus.z < z0 - 1 && (await d()).kumanda.pitch < -20, `z ${z0.toFixed(1)} -> ${(await d()).ucus.z.toFixed(1)}`);
await birak('kolSag', 2); await it('kolSol', 1, 0, 1); await bekle(700);
kontrol('sol kol sağa: sağa dönüyor, gaz %50', (await d()).ucus.yon > 15 && (await d()).gaz === 50, `yön ${(await d()).ucus.yon.toFixed(0)}`);
await birak('kolSol', 1); await bekle(300);
kontrol('bırakınca dönüş durdu', (await d()).kumanda.yaw === 0);
await js(`const t0 = performance.now(); while (performance.now() - t0 < 1200) {} true`); await bekle(200);
kontrol('sayfa donunca failsafe joystick\'te de kesti', !(await d()).kumanda.arm, (await d()).kumanda.neden);
await bekle(2500); await armBas(); await bekle(200);
await js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`); await bekle(200);
kontrol('DURDUR çalışıyor', !(await d()).kumanda.arm && (await d()).gaz === 0);
// Gerçekçi mod: gaz kolu bırakılan yerde kalır.
await tikla('#menuDugme'); await bekle(500); await tikla('[data-mod=gercekci]'); await tikla('#basla'); await bekle(1500);
await armBas(); await bekle(200); await it('kolSol', 0, 1, 1); await birak('kolSol', 1); await bekle(200);
const g = (await d()).gaz; await cek('7-gercekci');
kontrol('Gerçekçi modda gaz bırakılan yerde duruyor', g > 30 && g < 50 && (await d()).kumanda.gaz === g, `gaz ${g}`);
await js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`); await bekle(200);
await tikla('#oyunAyar'); await tikla('#kumandaSecenek [data-kumanda=egim]'); await bekle(200);
kontrol('Ayarlardan eğime dönülüyor', (await d()).ayar.kumanda === 'egim' && await js(`!document.getElementById('oyun').classList.contains('joystick')`));
// Büyük ekrana bağlanan telefon: kollar burada da var, haritayı bilgisayar seçtiği için eğitim düğmesi yok.
await js(`localStorage.removeItem('tanitim'); location.href = '${KOK}?oda=ZZZZZ'; true`); await bekle(800); await bekleKadar(() => js('!!window.durum').catch(() => false));
await tikla('#tanitimSec [data-kumanda=joystick]');
kontrol('büyük ekran modunda eğitim düğmesi yok', await js(`document.getElementById('tanitimEgitim').hidden && /Tamam|OK/.test(document.getElementById('tanitimBitir').textContent)`));
await tikla('#tanitimBitir'); await tikla('#basla'); await bekle(1200); await cek('8-buyuk-ekran');
kontrol('büyük ekran modunda kollar görünüyor', await js(`document.getElementById('kolSol').clientWidth > 90 && document.getElementById('kolSag').clientWidth > 90`));
await armBas(); await bekle(200);
kontrol('bilgisayara bağlı değilken joystick ile de ARM yok', !(await d()).kumanda.arm, (await d()).kumanda.neden);
kontrol('JavaScript hatası yok', !A.hatalar.length, A.hatalar.join(' | '));
edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
