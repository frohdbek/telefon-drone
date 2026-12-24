// Uzaktan yarış uçtan uca: iki "bilgisayar" (ekran.html) ve her birinin kendi telefonu, gerçek PeerJS sunucusu üzerinden.
// Aynı bilgisayarda çalışır: iki ayrı internet arasındaki bağlantıyı SINAMAZ. İnternet ve Edge gerekir.
// Kullanım: node test_uzak_yaris.mjs [tr|en]   (GPU=1 ile ekran kartını kullanır: daha hızlı ve kararlı)
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sunucuAc} from './test_sunucu.mjs';
const sunucu = await sunucuAc(), KOK = `http://127.0.0.1:${sunucu.port}/`;
const DIL = process.argv[2] || 'tr', TR = DIL === 'tr';
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new',
  '--remote-debugging-port=9337', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-test-'))}`,
  // GPU=1: gerçek ekran kartıyla çizer. Yazılımsal çizimde pencereler yavaşlayıp adımları kaçırabiliyor.
  ...(process.env.GPU ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--window-size=1000,700',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  'about:blank']);
process.on("uncaughtException", e => { console.log(e); edge.kill(); process.exit(1); });
const bekle = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) { await bekle(200); try { await fetch('http://127.0.0.1:9337/json/version'); break; } catch {} }

async function sekme(ad, url) {
  const t = await (await fetch('http://127.0.0.1:9337/json/new?about:blank', {method: 'PUT'})).json();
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
  await js(`localStorage.setItem('dil', '${DIL}'); localStorage.setItem('ekranAyar', '{"harita":"egitim","kalite":"dusuk"}'); true`);
  await cdp('Page.navigate', {url});
  await bekle(1500);
  return {js, cdp, hatalar, kapat: () => ws.close()};
}
const sonuc = [];
const kontrol = (ad, kosul, ek = '') => { sonuc.push(kosul); console.log((kosul ? 'GEÇTİ ' : 'KALDI ') + ad + ' ' + ek); };
async function bekleKadar(f, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await bekle(250); } return false; }


async function telefonAc(k, ad = 'tel') {
  const tel = await sekme(ad, KOK + '?oda=' + k);
  await tel.js(`window.__s = {b: 0, g: 0, a: 100};
    setInterval(() => { const t = performance.now(), s = window.__s;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta: s.b + 0.3 * Math.sin(t / 90), gamma: s.g, alpha: s.a}));
    }, 16); true`);
  await tel.js(`new Promise(r => { const b = document.getElementById('basla'); const t = setInterval(() => { if (!b.disabled) { clearInterval(t); b.click(); r(true); } }, 50); })`);
  return tel;
}


const pcAc = async (ad, ek = '') => {
  const pc = await sekme(ad, KOK + 'ekran.html' + ek);
  await bekleKadar(() => pc.js(`!!window.droneDurumu`));
  // Kısa yarış: haritada tek, yakın bir kapı olsun (iki bilgisayarda da aynı).
  await pc.js(`HARITALAR.gece.kapilar.splice(0, 99, {x: 0, y: 1.6, z: -7, yon: 0}); HARITALAR.gece.toplanabilir = []; true`);
  pc.d = async () => JSON.parse(await pc.js('JSON.stringify({e: droneDurumu(), u: uzakDurumu()})'));
  pc.yazi = id => pc.js(`document.getElementById('${id}').textContent`);
  return pc;
};
const cek = async (p, ad) => writeFileSync(join(process.env.CIKTI || tmpdir(), 'uzak-' + ad + '.png'), Buffer.from((await p.cdp('Page.captureScreenshot', {format: 'png'})).result.data, 'base64'));
const armla = tel => tel.js(`{ const b = document.getElementById("arm"); b.dispatchEvent(new PointerEvent("pointerdown")); b.click(); } true`);
const durdur = tel => tel.js(`document.getElementById('arm').dispatchEvent(new PointerEvent('pointerdown')); true`);
const gaz = (tel, v) => tel.js(`{ const g = document.getElementById('gaz'); g.value = ${v}; g.dispatchEvent(new Event('input')); } true`);
const egim = (tel, b) => tel.js(`window.__s.b = ${b}; true`);

const A = await pcAc('A');
await A.js(`document.getElementById('odaKur').click(); true`);
const oda = (await A.d()).u.kod;
kontrol('oda kuruldu, tek başına bekliyor', await bekleKadar(async () => /arkadaşına|your friend/.test(await A.yazi("odaDurum")), 3000), await A.yazi('odaDurum'));
await cek(A, 'oda');
await bekle(1500);
const B = await pcAc('B', '?yaris=' + oda);                 // paylaşılan bağlantıyla
kontrol('ikinci bilgisayar bağlantıyla odaya girdi', await bekleKadar(async () => (await B.d()).u?.oda?.ben === 2 && (await A.d()).u.oda.yarisci.length === 2));
kontrol('haritayı yalnızca odayı kuran seçer', await B.js(`document.getElementById('haritaSec').disabled`) && !await A.js(`document.getElementById('haritaSec').disabled`));
await A.js(`document.querySelector('[data-harita=gece]').click(); true`);
kontrol('harita öteki bilgisayarda da değişti', await bekleKadar(async () => (await B.d()).e.harita === 'gece'));
const [t1, t2] = [await telefonAc((await A.d()).e.kod, 'tel1'), await telefonAc((await B.d()).e.kod, 'tel2')];
kontrol('telefonlar kendi bilgisayarına bağlandı', await bekleKadar(async () => (await A.d()).u.oda.yarisci.every(y => y.telefon)));
kontrol('ikinci yarışçı odadaki numarasını ve rengini aldı', await bekleKadar(async () => /2 · (Pembe|Pink)/.test(await t2.js(`document.getElementById('oyuncuBilgi').textContent`))),
  await t2.js(`document.getElementById('oyuncuBilgi').textContent`));

await armla(t1);
kontrol('ilk hazır olan yerde bekliyor', await bekleKadar(async () => { const d = await A.d(); return d.e.komut.arm && d.u.bekle && d.u.oda.asama === 'bekle'; }, 4000), await A.yazi('mesaj'));
await gaz(t1, 70); await bekle(800);
kontrol('beklerken gaz verse de kalkmıyor', (await A.d()).e.y === 0);
await gaz(t1, 0);
await armla(t2);
kontrol('herkes hazır olunca yarış başladı', await bekleKadar(async () => (await A.d()).u.oda.asama === 'yaris' && (await B.d()).u.oda.asama === 'yaris', 4000));
kontrol('BAŞLA iki ekranda birlikte geldi, saat işliyor', await bekleKadar(async () => (await A.d()).u.sure > 0 && (await B.d()).u.sure > 0, 9000));
{ const [a, b] = await Promise.all([A.d(), B.d()]); kontrol('iki yarış saati yakın', Math.abs(a.u.sure - b.u.sure) < 0.5, `A=${a.u.sure.toFixed(2)} B=${b.u.sure.toFixed(2)} rtt=${b.u.rtt.toFixed(3)}`); }
await gaz(t2, 62); await bekleKadar(async () => (await B.d()).e.y > 1.1, 6000); await gaz(t2, 50); await bekle(500);
{ const [a, b] = await Promise.all([A.d(), B.d()]), r = a.u.rakipler[0];
  kontrol('rakip kendi bilgisayarındaki yerinde görünüyor', r.gorunur && b.e.y > 0.7 && Math.abs(r.x - b.e.x) < 0.5 && Math.abs(r.y - b.e.y) < 0.8, JSON.stringify({r, gercek: [b.e.x, b.e.y, b.e.z]})); }
await cek(A, 'yaris');
await egim(t2, -15);
kontrol('B bitirdi, sonucu A da gördü', await bekleKadar(async () => (await A.d()).u.oda.sira[0]?.no === 2 && (await A.d()).u.oda.sira[0].bitti, 15000), JSON.stringify((await A.d()).u.oda.sira));
kontrol('ötekine kalan süre işliyor', (await A.d()).u.oda.son > 30);
await egim(t2, 0); await durdur(t2);
await A.js(`document.getElementById('odaBasla').click(); true`);
kontrol('yarış kapandı, kazanan yazdı', await bekleKadar(async () => /KAZANDIN|YOU WIN/.test(await B.yazi('mesaj')) && /KAZANAN|WINNER/.test(await A.yazi('mesaj')), 5000), await A.yazi('mesaj'));
await cek(B, 'sonuc');
kontrol('uzaktan yarış süresi rekorlara yazılmadı', await B.js(`localStorage.getItem('liste:gece') === null`));

// Failsafe aynen çalışır: telefon donunca o bilgisayar motoru keser.
await armla(t2); await bekle(600);
await t2.js(`{ const t0 = performance.now(); while (performance.now() - t0 < 1500); } true`);
kontrol('telefon donunca motor kesildi, yarışa hazır sayılmıyor', await bekleKadar(async () => { const d = await B.d(); return !d.e.komut.arm && !d.u.oda.yarisci[1].hazir; }, 3000));
// B gider: A görür. Odadan çıkınca her şey eski haline döner.
await B.cdp('Page.navigate', {url: 'about:blank'});
kontrol('giden rakip "bağlantı yok" oldu ve çizilmiyor', await bekleKadar(async () => { const u = (await A.d()).u; return !u.oda.yarisci[1]?.bagli && !u.rakipler.some(r => r.gorunur); }, 8000), JSON.stringify(await A.d().then(d => ({yarisci: d.u.oda.yarisci.map(y => ({no: y.no, bagli: y.bagli})), rakipler: d.u.rakipler}))));
const cik = () => A.js(`document.getElementById('odaCik').click(); true`);
if ((await A.d()).e.komut.arm) {
  await cik(); await bekle(200);
  kontrol('motor açıkken odadan çıkılmıyor, nedeni yazıyor', (await A.d()).u !== null && /motorları durdur|Stop the motors/.test(await A.yazi('odaDurum')), await A.yazi('odaDurum'));
}
await durdur(t1);
kontrol('durdurma bilgisayara ulaştı', await bekleKadar(async () => !(await A.d()).e.komut.arm, 5000), JSON.stringify((await A.d()).e.komut));
await bekle(300);
await A.js(`document.getElementById('kucuk').click(); document.getElementById('odaCik').click(); true`); await bekle(300);
kontrol('odadan çıkınca normal oyuna döndü', (await A.d()).u === null && !await A.js(`document.getElementById('haritaSec').disabled`));
await A.js(`document.getElementById('odaGir').value = 'zzzzz'; document.querySelector('#odaForm button').click(); true`);
kontrol('yanlış kodda anlaşılır uyarı', await bekleKadar(async () => /bulunamadı|not found/.test(await A.yazi('odaDurum')), 8000), await A.yazi('odaDurum'));
const hatalar = [A, B, t1, t2].flatMap(p => p.hatalar);
kontrol('JavaScript hatası yok', !hatalar.length, hatalar.join(' | '));
edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
