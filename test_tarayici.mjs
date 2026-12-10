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

// Düz tutarak ARM: önce eğ, sonra 2+ sn düz tut.
await egim(40); await bekle(600); await egim(0); await bekle(2600);
d = await durum();
kontrol('eğip düz tutunca ARM oldu', d.kumanda.arm, d.kumanda.neden);

// Gaz düğmesiyle %60, öne eğ: drone kalkıp ileri gitmeli.
await js(`const g = document.getElementById('gaz'); g.value = 60; g.dispatchEvent(new Event('input')); true`);
await egim(-20); await bekle(3000);
d = await durum();
kontrol('gaz %60 + öne eğim: yükseldi ve ileri (-z) gitti', d.ucus.y > 1 && d.ucus.z < -2, `y=${d.ucus.y.toFixed(1)} z=${d.ucus.z.toFixed(1)}`);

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

// Görüntü al.
const r = await cdp('Page.captureScreenshot', {format: 'png'});
const {writeFileSync} = await import('node:fs');
writeFileSync(join(tmpdir(), 'telefon-drone-tek.png'), Buffer.from(r.result.data, 'base64'));

kontrol('sayfada JavaScript hatası yok', hatalar.length === 0, hatalar.join(' | '));
ws.close(); edge.kill();
console.log(sonuc.every(Boolean) ? 'HEPSİ GEÇTİ' : 'HATA VAR');
sunucu.kapat();
process.exit(sonuc.every(Boolean) ? 0 : 1);
