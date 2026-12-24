// Telefondan telefona yarış uçtan uca: iki telefon (index.html), bilgisayar yok, gerçek PeerJS sunucusu üzerinden.
// Aynı bilgisayarda çalışır: iki ayrı internet arasındaki bağlantıyı SINAMAZ. İnternet ve Edge gerekir.
// Kullanım: node test_telefon_yaris.mjs [tr|en]   (GPU=1 ile ekran kartını kullanır: daha hızlı ve kararlı)
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sunucuAc} from './test_sunucu.mjs';
const sunucu = await sunucuAc(), KOK = `http://127.0.0.1:${sunucu.port}/`;
const DIL = process.argv[2] || 'tr', TR = DIL === 'tr';
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new',
  '--remote-debugging-port=9339', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-test-'))}`,
  // GPU=1: gerçek ekran kartıyla çizer. Yazılımsal çizimde pencereler yavaşlayıp adımları kaçırabiliyor.
  ...(process.env.GPU ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--window-size=412,915',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  'about:blank']);
process.on("uncaughtException", e => { console.log(e); edge.kill(); process.exit(1); });
const bekle = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) { await bekle(200); try { await fetch('http://127.0.0.1:9339/json/version'); break; } catch {} }

async function sekme(ad, url) {
  const t = await (await fetch('http://127.0.0.1:9339/json/new?about:blank', {method: 'PUT'})).json();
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
  await js(`localStorage.setItem('dil', '${DIL}'); localStorage.setItem('ayarlar', '{"harita":"egitim","kalite":"dusuk","profil":"kargo"}'); true`);
  await cdp('Page.navigate', {url});
  await bekle(1500);
  return {js, cdp, hatalar, kapat: () => ws.close()};
}
const sonuc = [];
const kontrol = (ad, kosul, ek = '') => { sonuc.push(kosul); console.log((kosul ? 'GEÇTİ ' : 'KALDI ') + ad + ' ' + ek); };
async function bekleKadar(f, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await bekle(250); } return false; }


// Her telefon ayrı bir tarayıcı profili gibi: aynı adresin localStorage'ı ortak, o yüzden ayarlar sekme açılırken yazılır.
async function telefonAc(ad, ek = '') {
  const tel = await sekme(ad, KOK + ek);
  await tel.cdp('Emulation.setDeviceMetricsOverride', {width: 412, height: 915, deviceScaleFactor: 1, mobile: true});
  if (!await bekleKadar(() => tel.js(`!!window.yarisDurumu`), 8000)) throw new Error('sayfa açılmadı: ' + tel.hatalar.join(' | '));
  await tel.js(`window.__s = {b: 0};
    setInterval(() => { const t = performance.now(); dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta: window.__s.b + 0.3 * Math.sin(t / 90), gamma: 0, alpha: 100})); }, 16);
    HARITALAR.gece.kapilar.splice(0, 99, {x: 0, y: 1.6, z: -7, yon: 0}); HARITALAR.gece.toplanabilir = []; true`);        // kısa yarış: tek, yakın kapı
  tel.d = async () => JSON.parse(await tel.js('JSON.stringify({y: yarisDurumu(), d: durum()})'));
  tel.yazi = id => tel.js(`document.getElementById('${id}').textContent`);
  tel.arm = () => tel.js(`{ const b = document.getElementById('arm'); b.dispatchEvent(new PointerEvent('pointerdown')); b.click(); } true`);
  tel.dur = () => tel.js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`);
  tel.gaz = v => tel.js(`{ const g = document.getElementById('gaz'); g.value = ${v}; g.dispatchEvent(new Event('input')); } true`);
  tel.egim = b => tel.js(`window.__s.b = ${b}; true`);
  tel.uc = async () => { await tel.js(`document.getElementById('basla').click(); true`); return bekleKadar(() => tel.js(`getComputedStyle(document.getElementById('giris')).display === 'none'`), 20000); };
  return tel;
}
const cek = async (p, ad) => writeFileSync(join(process.env.CIKTI || tmpdir(), 'telyaris-' + ad + '.png'), Buffer.from((await p.cdp('Page.captureScreenshot', {format: 'png'})).result.data, 'base64'));
const haritaya = (t, id) => t.js(`{ const k = document.getElementById('kayan'); k.scrollLeft = Object.keys(HARITALAR).indexOf('${id}') * k.clientWidth; } true`);

const A = await telefonAc('A');
await A.js(`document.getElementById('navYaris').click(); document.getElementById('odaKur').click(); true`);
const kod = (await A.d()).y.kod;
kontrol('telefon oda kurdu, rakip bekliyor', await bekleKadar(async () => /arkadaşına|your friend/.test(await A.yazi('odaDurum')), 3000), `${kod} ${await A.yazi('odaDurum')}`);
await cek(A, 'oda');
await bekle(1500);
const B = await telefonAc('B', '?yaris=' + kod);
kontrol('davet bağlantısıyla gelen telefon odaya girdi', await bekleKadar(async () => (await B.d()).y?.oda?.ben === 2 && (await A.d()).y.oda.yarisci.length === 2));
kontrol('davet adresi silindi (yenileyen yanlışlıkla geri girmesin)', await B.js(`location.search === ''`));
await A.js(`document.querySelector('#yarisPanel .kapat').click(); true`);
await haritaya(A, 'gece');
kontrol('odayı kuran haritayı seçti, öteki telefonda da değişti', await bekleKadar(async () => (await B.d()).d.ayar.harita === 'gece'));
await haritaya(B, 'orman'); await bekle(500);
kontrol('katılan telefon haritayı ve modu değiştiremiyor', (await B.d()).d.ayar.harita === 'gece' && await B.js(`document.querySelector('[data-mod=gercekci]').disabled`));
await A.js(`document.querySelector('[data-mod=gercekci]').click(); true`);
kontrol('odanın Gerçekçi modu katılana da geçti', await bekleKadar(() => B.js(`document.querySelector('[data-mod=gercekci]').getAttribute('aria-pressed') === 'true'`), 4000));
await A.js(`document.querySelector('[data-mod=kolay]').click(); true`);
kontrol('Kolay moda dönüş de geçti', await bekleKadar(() => B.js(`document.querySelector('[data-mod=kolay]').getAttribute('aria-pressed') === 'true'`), 4000));
await cek(B, 'menu');
kontrol('iki telefonda pist açıldı', await A.uc() && await B.uc());
await bekle(1500);
kontrol('herkes aynı drone ile, kendi renginde ve yerinde', await B.js(`pistNesnesi().ucus.profilAd === 'tracker' && Math.abs(pistNesnesi().ucus.x) > 0.3`) && await A.js(`pistNesnesi().ucus.x`) !== await B.js(`pistNesnesi().ucus.x`));
await A.arm();
kontrol('ilk hazır olan yerde bekliyor', await bekleKadar(async () => { const d = await A.d(); return d.d.kumanda.arm && d.y.bekle && d.y.oda.asama === 'bekle'; }, 4000), await A.yazi('mesaj'));
await A.gaz(70); await bekle(800);
kontrol('beklerken gaz verse de kalkmıyor', (await A.d()).d.ucus.y === 0);
await A.gaz(0);
await B.arm();
kontrol('herkes hazır olunca yarış başladı', await bekleKadar(async () => (await A.d()).y.oda.asama === 'yaris' && (await B.d()).y.oda.asama === 'yaris', 4000));
kontrol('BAŞLA iki telefonda geldi, saat işliyor', await bekleKadar(async () => (await A.d()).y.sure > 0 && (await B.d()).y.sure > 0, 9000));
{ const [a, b] = await Promise.all([A.d(), B.d()]); kontrol('iki yarış saati yakın', Math.abs(a.y.sure - b.y.sure) < 0.5, `A=${a.y.sure.toFixed(2)} B=${b.y.sure.toFixed(2)}`); }
await B.gaz(62); await bekleKadar(async () => (await B.d()).d.ucus.y > 1.1, 6000); await B.gaz(50); await bekle(500);
{ const [a, b] = await Promise.all([A.d(), B.d()]), r = a.y.rakipler[0], u = b.d.ucus;
  kontrol('rakip kendi telefonundaki yerinde görünüyor', r?.gorunur && u.y > 0.7 && Math.abs(r.x - u.x) < 0.5 && Math.abs(r.y - u.y) < 0.8, JSON.stringify({r, u})); }
await cek(A, 'yaris');
// A donar: saati yine de gerçek süreyi göstermeli (eskiden donan cihaz avantaj kazanırdı).
{ await A.js(`{ const t0 = performance.now(); while (performance.now() - t0 < 900); } true`); await bekle(600);
  const [a, b] = await Promise.all([A.d(), B.d()]); kontrol('donan telefonun saati geri kalmadı', Math.abs(a.y.sure - b.y.sure) < 0.5, `A=${a.y.sure.toFixed(2)} B=${b.y.sure.toFixed(2)}`); }
await B.egim(-15);
kontrol('B bitirdi, sonucu A da gördü', await bekleKadar(async () => { const s = (await A.d()).y.oda.sira[0]; return s?.no === 2 && s.bitti; }, 15000), JSON.stringify((await A.d()).y.oda.sira));
await B.egim(0); await B.dur();
await A.js(`document.getElementById('odaBasla').click(); true`);
kontrol('yarış kapandı, iki telefonda sonuç çıktı', await bekleKadar(async () => /KAZANDIN|YOU WIN/.test(await B.yazi('sonucSira')) && /KAZANAN|WINNER/.test(await A.yazi('sonucSira')), 5000), await A.yazi('sonucSira'));
await bekle(400); await cek(B, 'sonuc');
kontrol('yarış süresi rekorlara ve yıldızlara yazılmadı', await B.js(`localStorage.getItem('liste:gece') === null && localStorage.getItem('yildiz') === null`));
await A.dur(); await bekle(400);
// Sayfa yenilenince (telefon arka planda kapatırsa) aynı odaya, aynı numarayla dönülür.
await B.js(`localStorage.setItem('ayarlar', '{"harita":"egitim","kalite":"dusuk"}'); true`);     // iki sekme aynı depoyu paylaşır: A'nın seçimi silinsin
await B.cdp('Page.reload'); await bekleKadar(() => B.js(`!!window.yarisDurumu`).catch(() => false));
kontrol('yenilenen telefon kendi yerine döndü', await bekleKadar(async () => (await B.d()).y?.oda?.ben === 2, 10000));
await B.js(`document.getElementById('odaCik').click(); true`);
kontrol('odadan çıkınca kendi haritası ve drone\'u geri geldi', await bekleKadar(async () => { const d = await B.d(); return d.y === null && d.d.ayar.harita !== 'gece' && !await B.js(`document.querySelector('[data-mod=gercekci]').disabled`); }, 3000));
kontrol('giden rakip "bağlantı yok" oldu ve çizilmiyor', await bekleKadar(async () => { const y = (await A.d()).y; return !y.oda.yarisci[1]?.bagli && !y.rakipler.some(r => r.gorunur); }, 8000));
await B.js(`document.getElementById('odaGir').value = 'zzzzz'; document.querySelector('#odaForm button').click(); true`);
kontrol('yanlış kodda anlaşılır uyarı', await bekleKadar(async () => /bulunamadı|not found/.test(await B.yazi('odaDurum')), 8000), await B.yazi('odaDurum'));
// Bilgisayar + telefonla oynayan biri de aynı odaya girebilir.
const P = await sekme('pc', KOK + 'ekran.html'); await bekleKadar(() => P.js(`!!window.droneDurumu`));
await P.js(`HARITALAR.gece.kapilar.splice(0, 99, {x: 0, y: 1.6, z: -7, yon: 0}); HARITALAR.gece.toplanabilir = []; document.getElementById('odaGir').value = '${kod}'; document.querySelector('#odaForm button').click(); true`);
kontrol('bilgisayar da telefonun odasına katılabiliyor', await bekleKadar(async () => (await A.d()).y.oda.yarisci.some(y => y.no > 1 && y.bagli && y.uygun), 15000), JSON.stringify((await A.d()).y.oda.yarisci.map(y => [y.no, y.bagli, y.uygun])));
const hatalar = [A, B, P].flatMap(p => p.hatalar);
kontrol('JavaScript hatası yok', !hatalar.length, hatalar.join(' | '));
edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
