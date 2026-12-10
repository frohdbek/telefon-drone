// docs/img/ altındaki simülasyon grafiklerini üretir. Uydurma veri yok: telefonda çalışan
// kodun kendisi (app/kumanda.js, app/pid.js) sahte zamanla çalıştırılır ve çıktısı çizilir.
// Çalıştırma: node docs/grafik_uret.js
const fs = require('fs');
const path = require('path');
const {Kumanda} = require('../app/kumanda.js');
const {DonenEksen} = require('../app/pid.js');

const KLASOR = path.join(__dirname, 'img');
fs.mkdirSync(KLASOR, {recursive: true});

// Basit SVG çizgi grafiği. seriler: [{ad, renk, noktalar: [[x, y], ...], basamak}]
function grafik(dosya, baslik, xAd, yAd, seriler, {yMin, yMax, alanlar = [], cizgiler = []} = {}) {
  const G = 760, Y = 370, sol = 60, sag = 20, ust = 64, alt = 50;
  const tumX = seriler.flatMap(s => s.noktalar.map(n => n[0]));
  const xMin = Math.min(...tumX), xMax = Math.max(...tumX);
  const px = x => sol + (x - xMin) / (xMax - xMin) * (G - sol - sag);
  const py = y => ust + (yMax - y) / (yMax - yMin) * (Y - ust - alt);
  const s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${G} ${Y}" font-family="sans-serif" font-size="12">`);
  s.push(`<rect width="${G}" height="${Y}" fill="#ffffff"/>`);
  s.push(`<text x="${G / 2}" y="22" text-anchor="middle" font-size="15" font-weight="bold">${baslik}</text>`);
  for (const a of alanlar)       // arka plan bantları (ör. veri gelmeyen süre)
    s.push(`<rect x="${px(a.x1)}" y="${ust}" width="${px(a.x2) - px(a.x1)}" height="${Y - ust - alt}" fill="${a.renk}"/>`,
           `<text x="${(px(a.x1) + px(a.x2)) / 2}" y="${ust + 14}" text-anchor="middle" font-size="11" fill="#444">${a.yazi}</text>`);
  const yAdim = niceAdim((yMax - yMin) / 6), xAdim = niceAdim((xMax - xMin) / 8);
  for (let y = Math.ceil(yMin / yAdim) * yAdim; y <= yMax + 1e-9; y += yAdim)
    s.push(`<line x1="${sol}" x2="${G - sag}" y1="${py(y)}" y2="${py(y)}" stroke="#e3e3e3"/>`,
           `<text x="${sol - 6}" y="${py(y) + 4}" text-anchor="end">${+y.toFixed(1)}</text>`);
  for (let x = Math.ceil(xMin / xAdim) * xAdim; x <= xMax + 1e-9; x += xAdim)
    s.push(`<text x="${px(x)}" y="${Y - alt + 16}" text-anchor="middle">${+x.toFixed(2)}</text>`);
  for (const c of cizgiler)
    s.push(`<line x1="${sol}" x2="${G - sag}" y1="${py(c.y)}" y2="${py(c.y)}" stroke="${c.renk}" stroke-dasharray="5 4"/>`,
           `<text x="${G - sag - 4}" y="${py(c.y) - 4}" text-anchor="end" fill="${c.renk}">${c.yazi}</text>`);
  s.push(`<line x1="${sol}" x2="${sol}" y1="${ust}" y2="${Y - alt}" stroke="#333"/>`,
         `<line x1="${sol}" x2="${G - sag}" y1="${Y - alt}" y2="${Y - alt}" stroke="#333"/>`,
         `<text x="${G / 2}" y="${Y - 12}" text-anchor="middle">${xAd}</text>`,
         `<text transform="translate(16 ${(ust + Y - alt) / 2}) rotate(-90)" text-anchor="middle">${yAd}</text>`);
  seriler.forEach((sr, i) => {                 // basamak: değer bir sonraki noktaya kadar sabit
    let d = '';
    sr.noktalar.forEach(([x, y], j) => {
      if (j === 0) d += `M${px(x).toFixed(1)},${py(y).toFixed(1)}`;
      else if (sr.basamak) d += `H${px(x).toFixed(1)}V${py(y).toFixed(1)}`;
      else d += `L${px(x).toFixed(1)},${py(y).toFixed(1)}`;
    });
    s.push(`<path d="${d}" fill="none" stroke="${sr.renk}" stroke-width="2.2"${sr.kesik ? ' stroke-dasharray="6 4"' : ''}/>`);
    const lx = sol + 10 + i * 210, ly = 22;
    s.push(`<line x1="${lx}" x2="${lx + 22}" y1="${ly + 22}" y2="${ly + 22}" stroke="${sr.renk}" stroke-width="3"${sr.kesik ? ' stroke-dasharray="6 4"' : ''}/>`,
           `<text x="${lx + 28}" y="${ly + 26}">${sr.ad}</text>`);
  });
  s.push('</svg>');
  fs.writeFileSync(path.join(KLASOR, dosya), s.join('\n') + '\n');
  console.log('yazıldı: docs/img/' + dosya);
}

function niceAdim(x) {
  const u = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 5, 10].map(k => k * u).find(k => k >= x);
}

// 1) İki aşamalı failsafe: telefon 50 Hz ölçüm yollar, araya kesintiler girer.
//    0,25 sn kesinti: hiçbir şey olmaz. 0,6 sn: drone düzlenir, gaz aynı. 1,5 sn: motorlar kesilir.
function failsafe() {
  const k = new Kumanda();
  const kesintiler = [[2.0, 2.25], [4.0, 4.6], [6.5, 8.0]];
  const veriYok = t => kesintiler.some(([a, b]) => t >= a && t < b);
  const gaz = [], pitch = [], arm = [];
  let gazDeger = 0;
  for (let i = 0; i <= 500; i++) {
    const t = i * 0.02;                                      // ekran 50 Hz komut ister
    if (!veriYok(t)) {
      if (t >= 1.0 && k.arm) gazDeger = 50;
      k.paket({b: 12, g: 0, a: 0, gaz: k.arm ? gazDeger : 0, yaw: 0}, t);   // 12 derece öne eğik
      if (Math.abs(t - 0.5) < 1e-9) k.armIste(t);
    }
    const c = k.komut(t);
    gaz.push([t, c.gaz]); pitch.push([t, c.pitch]); arm.push([t, c.arm ? 100 : 0]);
  }
  grafik('failsafe.svg', 'İki aşamalı failsafe (app/kumanda.js, sahte zamanla)', 'zaman (sn)', 'gaz % / açı (derece)',
    [{ad: 'gaz komutu (%)', renk: '#0b6bcb', noktalar: gaz, basamak: true},
     {ad: 'pitch komutu (derece)', renk: '#d4380d', noktalar: pitch, basamak: true},
     {ad: 'ARM (açık = 100)', renk: '#555', noktalar: arm, basamak: true, kesik: true}],
    {yMin: 0, yMax: 100, alanlar: kesintiler.map(([a, b]) => ({
      x1: a, x2: b, renk: '#fde2e2', yazi: `${Math.round((b - a) * 1000)} ms veri yok`}))});
  return k;
}

// 2) PID adım cevabı: sanal drone 0'dan 20 dereceye eğilmesi istenince (app/pid.js).
function adimCevabi() {
  const e = new DonenEksen();
  const aci = [], hedef = [];
  for (let i = 0; i <= 300; i++) {
    const t = i * 0.01, h = t >= 0.2 ? 20 : 0;
    aci.push([t, e.aci]); hedef.push([t, h]);
    e.adim(h, 0.01);
  }
  const son = aci[aci.length - 1][1];
  const tepe = Math.max(...aci.map(n => n[1]));
  const yukselme = aci.find(n => n[1] >= 18)[0] - 0.2;
  grafik('pid_adim.svg', 'Açı kontrolü adım cevabı (app/pid.js, simülasyon katsayıları)', 'zaman (sn)', 'açı (derece)',
    [{ad: 'istenen açı', renk: '#999', noktalar: hedef, basamak: true, kesik: true},
     {ad: 'sanal drone açısı', renk: '#0b6bcb', noktalar: aci}],
    {yMin: -5, yMax: 25});
  return {tepe, son, yukselme};
}

failsafe();
const p = adimCevabi();
console.log(`PID adım: %90'a ${(p.yukselme * 1000).toFixed(0)} ms, tepe ${p.tepe.toFixed(1)}°, 3. sn ${p.son.toFixed(1)}°`);
