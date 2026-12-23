// Kara Orman: yabani vadi. Dev ladinler, dereler, kaya kemerli boğaz ve sondaki büyük şelale.
// Vadinin biçimi ucus.js'teki H.vadi'den gelir (çarpışma kutuları da ondan): gördüğün şey çarptığın şeydir.
// Ladin dalları gövde kutusundan taşar ama 9 m'den yukarıdadır ve yumuşaktır, çarpmaz.
// Işık: ağaç gölgeleri ve güneş lekeleri bir kez çizilen haritadan (uIsik), uçurumların gölgesi uGol'den okunur.
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';
import {GOLGELE, SON, bosaltYap, cevreYap, egreltiGeo, fbm, gokYap, gurultu, kapiParla, kuslar, levha, yumusak, zerre} from './manzara_arac.js';

const AYAR = {
  orta:   {adim: 3.6, dikey: 14, yerS: 2.8, yerX: 44, kat: 1.35, dal: 5, uzakAgac: 900,  egrelti: 260, ot: 2600,  tas: 260, huzme: 34, buhar: 80,  sis: 12, zerre: 100, bol: 10, lod: 44, golge: 1024},
  yuksek: {adim: 2.0, dikey: 30, yerS: 1.5, yerX: 90, kat: 0.78, dal: 7, uzakAgac: 3400, egrelti: 900, ot: 13000, tas: 1100, huzme: 90, buhar: 240, sis: 26, zerre: 380, bol: 22, lod: 78, golge: 2048},
};
const GUNES = new THREE.Vector3(0.776, 0.616, 0.137).normalize();       // sağdan, 38° yükseklikte
const GX = -70, GEN = 140, GZ = -566, GBOY = 624, SU_Y = -0.38, YUK = 90;
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform sampler2D uIsik; uniform sampler2D uGol; uniform float uT;
vec3 gokRenk(vec3 d){
  float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0);
  vec3 c = mix(vec3(0.60, 0.70, 0.70), vec3(0.16, 0.34, 0.58), smoothstep(0.0, 0.75, h));
  return c + vec3(1.0, 0.80, 0.48) * (pow(g, 5.0) * 0.28 + pow(g, 90.0) * 0.8);
}
vec3 sisle(vec3 renk, vec3 p){
  vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  float yk = exp(-0.022 * max(min(p.y, cameraPosition.y) + 0.35 * abs(p.y - cameraPosition.y), 0.0));      // sis alçakta yoğun
  float f = 1.0 - exp(-max(u - 7.0, 0.0) * 0.0068 * yk), g = max(dot(v, uGunes), 0.0);
  vec3 s = mix(vec3(0.085, 0.130, 0.120), vec3(0.40, 0.50, 0.50), smoothstep(15.0, 260.0, u));
  return mix(renk, mix(s, vec3(0.80, 0.70, 0.46), pow(g, 3.0) * 0.6), clamp(f, 0.0, 1.0));
}
vec2 yerUV(vec2 q){ return (q - vec2(${GX.toFixed(1)}, ${GZ.toFixed(1)})) / vec2(${GEN.toFixed(1)}, ${GBOY.toFixed(1)}); }
float gunesVar(vec3 p, vec3 n){
  vec2 u = yerUV(p.xz - uGunes.xz / uGunes.y * max(p.y, 0.0) + sin(uT * 0.6 + p.zx * 0.2) * 0.12), k = yerUV(p.xz + n.xz * 1.6);
  float s = abs(u.x - 0.5) > 0.498 ? 1.0 : texture2D(uIsik, u).r;
  s = mix(s, 1.0, smoothstep(14.0, 27.0, p.y));
  float ic = step(abs(k.x - 0.5), 0.498) * step(abs(k.y - 0.5), 0.498);
  return s * mix(1.0, smoothstep(-2.5, 1.5, p.y + n.y - texture2D(uGol, k).r * ${YUK.toFixed(1)}), ic);
}`;
const sinirla = (v, a, b) => Math.max(a, Math.min(b, v));

// --- Dokular: iğne yapraklı dal ve uzak ağaçlar için bütün bir ladin ---
function tuvalDoku(en, boy, ciz, bosRenk) {
  const c = document.createElement('canvas'), x = c.getContext('2d', {willReadFrequently: true});
  c.width = en; c.height = boy; ciz(x);
  const v = new Uint8Array(x.getImageData(0, 0, en, boy).data.buffer.slice(0));
  for (let i = 0; i < v.length; i += 4) if (v[i + 3] < 40) [v[i], v[i + 1], v[i + 2]] = bosRenk;      // uzakta kenar kararmasın
  const t = new THREE.DataTexture(v, en, boy, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
function dalCiz(x) {
  const r = tohumlu(17), igne = (ax, ay, bx, by, uz, ton) => {
    const n = Math.hypot(bx - ax, by - ay) / 1.9, a = Math.atan2(by - ay, bx - ax);
    x.lineWidth = 1.5;
    for (let i = 0; i < n; i++) { const o = i / n, X = ax + (bx - ax) * o, Y = ay + (by - ay) * o;
      for (const s of [-1, 1]) { const k = a + s * (0.65 + r() * 0.35), u = uz * (0.7 + r() * 0.5) * (1 - o * 0.5);
        x.strokeStyle = `hsl(${128 + r() * 26},${22 + r() * 12}%,${ton + o * 9 + r() * 8}%)`; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.cos(k) * u, Y + Math.sin(k) * u); x.stroke(); } }
  };
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
    const o = 0.05 + (i + r() * 0.5) / 12 * 0.86, X = o * 250, u = 118 * Math.sin(Math.PI * Math.min(1, 0.24 + o * 0.74)) ** 0.8 * (0.65 + r() * 0.4), a = 0.98 - o * 0.4 + (r() - 0.5) * 0.25, bx = X + Math.cos(a) * u, by = 128 + s * Math.sin(a) * u;
    igne(X, 128, bx, by, 8.5, 13 + r() * 6);
    for (const t of [0.35, 0.62]) { const px = X + (bx - X) * t, py = 128 + (by - 128) * t, k = s * a + (r() < 0.5 ? 0.7 : -0.7), v = u * 0.32; igne(px, py, px + Math.cos(k) * v, py + Math.sin(k) * v, 7.5, 15 + r() * 6); }
  }
  igne(0, 128, 252, 128, 11, 15);
  x.strokeStyle = '#3a2d20'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 128); x.lineTo(180, 128); x.stroke();
}
const dalDokusu = () => tuvalDoku(256, 256, dalCiz, [30, 48, 34]);
const agacDokusu = () => tuvalDoku(256, 512, x => {          // satır 0 = ağacın dibi (DataTexture çevrilmez)
  const r = tohumlu(23), dal = document.createElement('canvas');
  dal.width = dal.height = 256; dalCiz(dal.getContext('2d'));
  x.fillStyle = '#2c241c'; x.beginPath(); x.moveTo(121, 0); x.lineTo(135, 0); x.lineTo(129, 500); x.lineTo(127, 500); x.fill();
  for (let y = 500; y > 118; y -= 9 + (500 - y) * 0.022) {   // tepeden aşağı: alttaki dal üsttekinin önünde
    const L = 112 * (1 - (y - 118) / 396) ** 0.85 + 8;
    for (const s of [-1, 1, -1, 1]) { const u = L * (0.45 + r() * 0.6); x.save(); x.translate(128, y + r() * 6); x.scale(s, 1); x.rotate(-0.22 - r() * 0.25); x.drawImage(dal, 0, -u * 0.27, u, u * 0.54); x.restore(); }
  }
  x.globalCompositeOperation = 'source-atop';                // gövdeye yakın yer karanlık: taç dolgun dursun
  const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(6,12,9,0)'); g.addColorStop(0.5, 'rgba(6,12,9,0.6)'); g.addColorStop(1, 'rgba(6,12,9,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 512);
}, [20, 32, 24]);

export function selaleKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, V = H.vadi, grup = new THREE.Group(), r = tohumlu(911);
  const gur = gurultuDokusu(), dalD = dalDokusu(), agacD = agacDokusu();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), renk = new THREE.Color();
  const tur = ad => H.engeller.filter(x => x.gorsel === ad);
  const geo = (poz, ind, ek = {}) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3));
    for (const k in ek) g.setAttribute(k, new THREE.Float32BufferAttribute(ek[k], ek[k].length / (poz.length / 3)));
    g.setIndex(ind); g.computeVertexNormals(); return g;
  };
  const izgara = (nu, nv, ters = false) => { const d = []; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, f = c + 1; ters ? d.push(a, b, c, b, f, c) : d.push(a, c, b, b, c, f); } return d; };

  // --- Vadinin dış çizgisi: sağ duvar, sondaki yay, sol duvar, baştaki yay. Her noktada dışarı yönü ve tepe yüksekliği. ---
  const cizgi = [];
  {
    const {UC0, UC1, BAS, SON: SN} = V, ekle = (x, z, ox, oz, tepe) => { const b = cizgi[cizgi.length - 1], u = Math.hypot(ox, oz); cizgi.push({x, z, ox: ox / u, oz: oz / u, tepe, s: b ? b.s + Math.hypot(x - b.x, z - b.z) : 0}); };
    const yay = (z0, Rz, a0, a1) => { const o = (V.sol(z0) + V.sag(z0)) / 2, R = (V.sag(z0) - V.sol(z0)) / 2, n = Math.ceil(R * 3.3 / A.adim);
      for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n, z = z0 + Math.sin(a) * Rz; ekle(o + Math.cos(a) * R, z, Math.cos(a) / R, Math.sin(a) / Rz, (Math.cos(a) > 0 ? V.tepeSag : V.tepeSol)(z)); } };
    const n = Math.ceil((UC0 - UC1) / A.adim);
    for (let i = 0; i <= n; i++) { const z = UC0 + (UC1 - UC0) * i / n; ekle(V.sag(z), z, 1, 0, V.tepeSag(z)); }
    yay(UC1, UC1 - SN, 0, -Math.PI);
    for (let i = 0; i <= n; i++) { const z = UC1 + (UC0 - UC1) * i / n; ekle(V.sol(z), z, -1, 0, V.tepeSol(z)); }
    yay(UC0, BAS - UC0, Math.PI, 0);
    ekle(cizgi[0].x, cizgi[0].z, 1, 0, cizgi[0].tepe);
  }
  const cevreS = cizgi[cizgi.length - 1].s;
  const nokta = s => {                                             // çizgi üzerinde s metredeki nokta
    s = ((s % cevreS) + cevreS) % cevreS; let a = 0, b = cizgi.length - 1;
    while (b - a > 1) { const o = a + b >> 1; cizgi[o].s <= s ? a = o : b = o; }
    const A0 = cizgi[a], B = cizgi[b], o = (s - A0.s) / (B.s - A0.s || 1), k = ad => A0[ad] + (B[ad] - A0[ad]) * o;
    return {x: k('x'), z: k('z'), ox: k('ox'), oz: k('oz'), tepe: k('tepe'), s};
  };
  const selale = V.selaleler.map(f => ({...f, s: cizgi.reduce((a, b) => Math.hypot(b.x - f.x, b.z - f.z) < Math.hypot(a.x - f.x, a.z - f.z) ? b : a).s}));
  const selaleyeUzak = s => { let en = 1e9; for (const f of selale) { const d = Math.abs(s - f.s); en = Math.min(en, Math.min(d, cevreS - d) - f.en / 2); } return en; };
  // Kaya yüzeyinin çizgiden geriye kaçıklığı: basamaklar, girinti çıkıntı, orman bölümünde yatıklık.
  const kayaGeri = (s, h, tepe, fu = selaleyeUzak(s)) => {
    const ac = yumusak(0, 9, fu), dik = 0.05 + (0.62 - 0.55 * yumusak(26, 40, tepe)) * ac, kat = h / 6.2 + gurultu(s * 0.03, 4) * 3, k = kat - Math.floor(kat);
    const kaba = fbm(s * 0.055 + 7, h * 0.035 + 50) * 7.5 * (0.18 + 0.82 * ac), orta = fbm(s * 0.23 + 31, h * 0.2 + 9) * 2.6 * (0.35 + 0.65 * ac);
    return 0.1 + h * dik * 0.8 + (kaba + orta + yumusak(0.55, 1, k) * 1.5 * ac) * yumusak(-1, 5, h);
  };
  const ustY = (s, tepe, d) => tepe + d * 0.30 * (0.4 + fbm(s * 0.02, d * 0.02 + 3)) + yumusak(15, 330, d) * 170 * (1 - Math.abs(2 * fbm(s * 0.006 + 2, d * 0.007 + 8) - 1)) ** 1.6 + (fbm(s * 0.09, d * 0.09) - 0.5) * 5 * yumusak(0, 12, d);

  // --- Işık: önce uçurumların gölgesi (yükseklik alanından), sonra ağaçların yere düşen gölgesi ---
  const golW = kalite === 'yuksek' ? 176 : 124, golH = kalite === 'yuksek' ? 784 : 552, golV = new Uint8Array(golW * golH * 4);
  {
    const ad = 1.6, x0 = -72, z0 = -640, nx = 170, nz = 460, Y = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const X = x0 + i * ad, Z = z0 + j * ad, so = V.sol(Z), sa = V.sag(Z), ic = Z < V.BAS && Z > V.SON, d = ic ? (X > sa ? X - sa : so - X) : Math.min(60, Math.max(Z - V.BAS, V.SON - Z) + 8);
      Y[j * nx + i] = d <= 0 ? 0 : yumusak(-1, 5, d) * ((X > (so + sa) / 2 ? V.tepeSag : V.tepeSol)(Z) + d * 0.2 + gurultu(X * 0.3, Z * 0.3) * 7);
    }
    const oku = (X, Z) => { const i = Math.round((X - x0) / ad), j = Math.round((Z - z0) / ad); return i < 0 || j < 0 || i >= nx || j >= nz ? 0 : Y[j * nx + i]; };
    const yat = Math.hypot(GUNES.x, GUNES.z), tg = GUNES.y / yat, ux = GUNES.x / yat, uz = GUNES.z / yat;
    for (let j = 0; j < golH; j++) for (let i = 0; i < golW; i++) {
      const X = GX + (i + 0.5) / golW * GEN, Z = GZ + (j + 0.5) / golH * GBOY; let S = 0;
      for (let t = 2; t * tg < 72; t += 2.2) S = Math.max(S, oku(X + ux * t, Z + uz * t) - t * tg);
      const su = V.suUzaklik(X, Z), ic = X > V.sol(Z) + 0.4 && X < V.sag(Z) - 0.4, o = (j * golW + i) * 4;
      golV[o] = Math.min(255, S / YUK * 255); golV[o + 1] = ic && Math.hypot(X, Z) > 1.8 ? 255 * yumusak(0.5, 1.8, su) : 0; golV[o + 2] = 255 * sinirla(su / 8, 0, 1); golV[o + 3] = 255;
    }
  }
  const golDoku = new THREE.DataTexture(golV, golW, golH, THREE.RGBAFormat); golDoku.magFilter = golDoku.minFilter = THREE.LinearFilter; golDoku.needsUpdate = true;
  const agac = tur('agac').map(a => { const b = a.en / 0.95; return {x: a.x, z: a.z, b, by: 0.82 + r() * 0.34, a: r() * 6.28, ton: 0.75 + r() * 0.5}; });
  const isiklar = [];
  let isikDoku;
  {
    const W = 512, Hh = 2048, c = document.createElement('canvas'), x = c.getContext('2d'), kx = W / GEN, kz = Hh / GBOY, px = v => (v - GX) * kx, pz = v => (v - GZ) * kz, gx = GUNES.x / GUNES.y, gz = GUNES.z / GUNES.y;
    c.width = W; c.height = Hh; x.fillStyle = '#fff'; x.fillRect(0, 0, W, Hh);
    for (const t of agac) {
      for (let i = 0; i < 22; i++) { const o = r(), h = (9.5 + o * 19) * t.by, R = (3.6 * (1 - o) + 0.4) * t.b, a = r() * 6.283, u = Math.sqrt(r()) * R, b = 0.5 + r() * 1.2;
        x.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.35})`; x.beginPath(); x.ellipse(px(t.x - gx * h + Math.cos(a) * u), pz(t.z - gz * h + Math.sin(a) * u), b * kx * 1.4, b * kz, 0, 0, 6.283); x.fill(); }
      x.strokeStyle = 'rgba(0,0,0,0.8)'; x.lineWidth = 0.8 * t.b * kz; x.beginPath(); x.moveTo(px(t.x), pz(t.z)); x.lineTo(px(t.x - gx * 13), pz(t.z - gz * 13)); x.stroke();
    }
    // Taçların arasındaki açıklıklar: ışık huzmeleri tam buralara iner.
    const yol = [{x: 0, z: 0}, ...H.kapilar];
    for (let d = 0; d < 4000 && isiklar.length < A.huzme; d++) {
      const i = Math.floor(r() * (yol.length - 1)), o = r(), yan = (r() < 0.5 ? -1 : 1) * (r() * r() * 20 + 1.5), X = yol[i].x + (yol[i + 1].x - yol[i].x) * o + yan, Z = yol[i].z + (yol[i + 1].z - yol[i].z) * o + (r() - 0.5) * 6;
      if (X < V.sol(Z) + 2 || X > V.sag(Z) - 2 || golV[(sinirla(Math.floor((Z - GZ) / GBOY * golH), 0, golH - 1) * golW + sinirla(Math.floor((X - GX) / GEN * golW), 0, golW - 1)) * 4] > 12) continue;
      if (agac.filter(t => Math.hypot(t.x - X, t.z - Z) < 15).length < 5 || isiklar.some(k => Math.hypot(k[0] - X, k[1] - Z) < 4)) continue;
      const R = 0.7 + r() * r() * 1.9; isiklar.push([X, Z, R, r()]);
      x.save(); x.translate(px(X), pz(Z)); x.scale(kx * 1.5, kz);
      const g = x.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 1.25); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 1.25, 0, 6.283); x.fill(); x.restore();
    }
    isikDoku = new THREE.CanvasTexture(c); isikDoku.flipY = false; isikDoku.anisotropy = 4;
  }
  const dokular = [gur, dalD, agacD, golDoku, isikDoku], ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uIsik: {value: isikDoku}, uGol: {value: golDoku}, uT: {value: 0}};
  const yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL}), golgeli = (m, o = {}) => yama(m, {...o, isik: GOLGELE + (o.isik || '')});
  const std = o => new THREE.MeshStandardMaterial({roughness: 0.95, envMapIntensity: 0.7, ...o});

  grup.add(gokYap(ortak, GLSL, `if (d.y > 0.0) { vec2 k = d.xz / (d.y + 0.2) * 0.13 + uT * 0.0009;
    float n = texture2D(uGurultu, k).r * 0.6 + texture2D(uGurultu, k * 2.6 + 0.3).g * 0.27 + texture2D(uGurultu, k * 7.0).b * 0.13, n2 = texture2D(uGurultu, k + uGunes.xz * 0.03).r;
    c = mix(c, mix(vec3(0.62, 0.68, 0.74), vec3(1.3, 1.22, 1.08), clamp(0.5 + (n - n2) * 3.5, 0.0, 1.0)), smoothstep(0.46, 0.68, n) * smoothstep(0.02, 0.2, d.y) * 0.85); }
    c = mix(c, vec3(0.44, 0.53, 0.53), smoothstep(0.22, 0.0, d.y));`));

  // --- Kaya: katmanlar, çatlaklar, üstte yosun, su kenarında ıslak ---
  const KAYA = {
    parcaBas: `float kayaY(vec3 p){ vec2 a = vec2(p.x + p.z, p.y); return texture2D(uGurultu, a * vec2(0.05, 0.16)).b * 0.55 + texture2D(uGurultu, a * vec2(0.21, 0.09) + p.z * 0.04).b * 0.3 + texture2D(uGurultu, a * 0.6).b * 0.15; }`,
    renk: `
      vec3 kn = normalize(vNd); float uzk = length(vDunya - cameraPosition), ky = kayaY(vDunya), kY2 = texture2D(uGurultu, vec2(vDunya.x + vDunya.z, vDunya.y) * vec2(0.04, 0.12)).g * 0.7 + texture2D(uGurultu, vec2(vDunya.x + vDunya.z, vDunya.y) * vec2(0.09, 0.05)).b * 0.3, kb = texture2D(uGurultu, vec2(vDunya.x + vDunya.z, vDunya.y * 1.7) * 0.018).g, ki = texture2D(uGurultu, vDunya.xz * 0.35 + vDunya.y * 0.2).b;
      vec3 tas = mix(vec3(0.050, 0.054, 0.052), vec3(0.255, 0.245, 0.215), smoothstep(0.28, 0.72, ky)) * (0.65 + 0.7 * kb);
      tas = mix(tas, tas * vec3(1.15, 0.92, 0.66), smoothstep(0.52, 0.72, texture2D(uGurultu, vec2(vDunya.x - vDunya.z, vDunya.y) * 0.03).g) * 0.7);
      vec3 yosun = mix(vec3(0.020, 0.046, 0.012), vec3(0.105, 0.165, 0.030), ki * 0.7 + kb * 0.3);
      float yos = smoothstep(0.18, 0.62, kn.y + (ki - 0.5) * 0.55 + (kb - 0.45) * 0.7);
      float islak = smoothstep(3.0, 0.0, vDunya.y) * 0.5; tas *= 1.0 - islak;
      diffuseColor.rgb = mix(tas, yosun, yos);`,
    puruz: 'roughnessFactor = mix(roughnessFactor, 0.35, islak * (1.0 - yos));',
    normal: 'normal = kabart(normal, -vViewPosition, kY2 * 0.55 * (1.0 - smoothstep(25.0, 110.0, uzk)));',
  };
  {
    const D = [3, 8, 15, 25, 40, 60, 85, 120, 170, 240, 330, 430], poz = [], nu = cizgi.length - 1, nv = A.dikey + D.length;
    const g0 = cizgi.map(c => selaleyeUzak(c.s));
    for (let j = 0; j <= nv; j++) cizgi.forEach((c, i) => {
      const s = i === nu ? 0 : c.s, h = j <= A.dikey ? -2 + (c.tepe + 2) * j / A.dikey : c.tepe;
      let d = kayaGeri(s, h, c.tepe, g0[i === nu ? 0 : i]), y = h;
      if (j > A.dikey) { d += D[j - A.dikey - 1]; y = ustY(s, c.tepe, D[j - A.dikey - 1]); }
      poz.push(c.x + c.ox * d, y, c.z + c.oz * d);
    });
    const g = geo(poz, izgara(nu, nv)), n = g.attributes.normal;                          // çizginin iki ucu aynı yer: dikiş görünmesin
    for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; p3.fromBufferAttribute(n, a).add(s3.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, p3.x, p3.y, p3.z); n.setXYZ(b, p3.x, p3.y, p3.z); }
    const m = new THREE.Mesh(g, golgeli(std({side: THREE.DoubleSide}), {...KAYA, renk: KAYA.renk + 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020, 0.045, 0.026) * (0.6 + ki), smoothstep(0.35, 0.8, kn.y) * smoothstep(22.0, 40.0, vDunya.y));'}));
    m.receiveShadow = true; m.renderOrder = 2; m.frustumCulled = false;
    grup.add(m);
  }
  // Boğazın üstündeki kaya kemer
  for (const k of tur('kemer')) {
    const g = new THREE.BoxGeometry(k.en, k.boy, k.derin, 60, 12, 12), t = g.attributes.position;
    for (let i = 0; i < t.count; i++) {
      const X = t.getX(i), y = t.getY(i), Z = t.getZ(i), u = X / k.en * 2, n = fbm(X * 0.16 + 60, (y * 1.3 + Z) * 0.22 + 5) * 0.65 + fbm(X * 0.5 + 9, (y - Z * 1.2) * 0.45 + 40) * 0.35, a = Math.max(0, 1 - u * u * 4);
      t.setXYZ(i, X, y > 0 ? y - n * 2.6 + (1 - a) * 2.5 : y + (a * 1.8 + (n - 0.25) * 2.4) * (y < -k.boy * 0.4 ? 1 : 0.5), Z * (0.72 + 1.1 * (n - 0.42) + 0.3 * (1 - a)));
    }
    g.computeVertexNormals(); g.translate(k.x, k.y + k.boy / 2, k.z);
    const m = new THREE.Mesh(g, golgeli(std(), KAYA)); m.receiveShadow = m.castShadow = true; m.renderOrder = 2; grup.add(m);
  }

  // --- Orman zemini: iğne yaprak döküntüsü, yosun, dere kıyısında ıslak çakıl ---
  {
    const zs = [], poz = []; for (let z = V.BAS + 1; z > V.SON - 1; z -= A.yerS) zs.push(z); zs.push(V.SON - 1);
    for (const z of zs) { const a = V.sol(z) - 1.5, b = V.sag(z) + 1.5; for (let i = 0; i <= A.yerX; i++) { const X = a + (b - a) * i / A.yerX, su = V.suUzaklik(X, z); poz.push(X, -1.6 * yumusak(0.9, -2.6, su) + 0.10 * (fbm(X * 0.4, z * 0.4) - 0.6) * yumusak(0, 2, su), z); } }
    const m = new THREE.Mesh(geo(poz, izgara(A.yerX, zs.length - 1, true)), golgeli(std(), {
      parcaBas: 'float yerY(vec2 w){ return texture2D(uGurultu, w * 0.9).b * 0.05 + texture2D(uGurultu, w * 0.21).b * 0.10; }',
      renk: `
        vec2 w = vDunya.xz; float uzak = length(vDunya - cameraPosition), yk = 1.0 - smoothstep(10.0, 34.0, uzak);
        float n1 = texture2D(uGurultu, w * 0.022).r, n2 = texture2D(uGurultu, w * 0.13).g, n3 = texture2D(uGurultu, w * 0.8).b, n4 = texture2D(uGurultu, w * vec2(3.1, 2.3)).a, kiyi = texture2D(uGol, yerUV(w)).b;
        vec3 igne = mix(vec3(0.050, 0.028, 0.016), vec3(0.155, 0.086, 0.042), n3 * 0.6 + n4 * 0.5 * yk);
        vec3 yosun = mix(vec3(0.018, 0.045, 0.010), vec3(0.090, 0.155, 0.024), n3 * 0.6 + n2 * 0.4);
        diffuseColor.rgb = mix(igne, yosun, smoothstep(0.36, 0.56, n1 * 0.5 + n2 * 0.5 + (n3 - 0.5) * 0.2));
        vec3 cakil = mix(vec3(0.045, 0.038, 0.028), vec3(0.17, 0.155, 0.125), smoothstep(0.3, 0.7, n3)) * (0.55 + 0.9 * mix(0.5, n4, yk));
        diffuseColor.rgb = mix(cakil * (0.4 + 0.6 * smoothstep(-0.3, 0.1, vDunya.y)), diffuseColor.rgb, smoothstep(0.03, 0.20, kiyi + (n3 - 0.5) * 0.18 + (n2 - 0.5) * 0.12));`,
      puruz: 'roughnessFactor = mix(0.45, roughnessFactor, smoothstep(0.06, 0.2, kiyi));',
      normal: `float h0 = yerY(w), ince = 1.0 - smoothstep(10.0, 45.0, uzak);
        normal = normalize(normal - (viewMatrix * vec4(yerY(w + vec2(0.04, 0.0)) - h0, 0.0, yerY(w + vec2(0.0, 0.04)) - h0, 0.0)).xyz / 0.04 * ince);`,
    }));
    m.receiveShadow = true; m.renderOrder = 2; m.frustumCulled = false;
    grup.add(m);
  }

  // --- Ağaçlar. Yakındaki ayrıntılı, uzaktaki üç çapraz resim: geçiş gölgelendiricide, her kameraya göre. ---
  const UZAKLIK = 'float lodU = distance(cameraPosition.xz, instanceMatrix[3].xz) + fract(instanceMatrix[3].x * 3.7) * 9.0;';
  const ISIK_DAL = 'outgoingLight += diffuseColor.rgb * vec3(1.6, 1.35, 0.5) * gunesVar(vDunya, vNd) * (0.15 + 1.4 * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 3.0));';
  const caprazlar = (n = 3) => { const poz = [], uv = [], nor = [], ind = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, c = Math.cos(a), s = Math.sin(a), k = i * 6;
    for (const [v, y] of [[0, 0], [0.45, 14.4], [1, 32]]) for (const u of [-1, 1]) { poz.push(c * u * 4.6, y, s * u * 4.6); uv.push((u + 1) / 2, v); nor.push(c * u * 0.7, 0.55, s * u * 0.7); }
    ind.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4, k + 3, k + 5, k + 4); }
    const g = geo(poz, ind, {uv}); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; };
  const YON_NORMAL = 'normal = normalize((viewMatrix * vec4(normalize(vNd), 0.0)).xyz);';
  const resimMalz = kose => golgeli(std({map: agacD, alphaTest: 0.4, side: THREE.DoubleSide, envMapIntensity: 0.6}), {kose, normal: YON_NORMAL, isik: ISIK_DAL});
  const bolumler = (liste, boy) => { const k = new Map(); for (const t of liste) { const a = Math.floor(t.z / boy); if (!k.has(a)) k.set(a, []); k.get(a).push(t); } return [...k.values()]; };
  const dik = (g, malz, liste, ayir = true) => { const m = new THREE.InstancedMesh(g, malz, liste.length);
    liste.forEach((t, i) => { m.setMatrixAt(i, m4.compose(p3.set(t.x, t.y || 0, t.z), q.setFromEuler(e.set(0, t.a, 0)), s3.set(t.b, t.by, t.b))); m.setColorAt(i, renk.setRGB(t.ton, t.ton, t.ton * 0.92)); });
    m.frustumCulled = ayir; m.receiveShadow = true; grup.add(m); return m; };
  {
    const govde = new THREE.CylinderGeometry(0.05, 0.47, 30, 12, 18, true).translate(0, 15, 0), t = govde.attributes.position;
    for (let i = 0; i < t.count; i++) { const X = t.getX(i), y = t.getY(i), Z = t.getZ(i), a = Math.atan2(Z, X), k = 1 + 0.25 * Math.exp(-y * 1.8) * Math.sin(a * 5) + (fbm(Math.cos(a) * 1.5 + 7, y * 0.4) - 0.5) * 0.12; t.setXYZ(i, X * k, y - 0.3, Z * k); }
    govde.computeVertexNormals();
    const pr = [[govde, 0xffffff]];
    for (let i = 0; i < 26; i++) { const u = 0.35 + r() * 0.8, h = 2.6 + i * 0.27 + r() * 0.4; pr.push([new THREE.CylinderGeometry(0.008, 0.026, u, 4, 1, true).translate(0, u / 2, 0).rotateZ(-1.75 - r() * 0.35).translate(0.3, 0, 0).rotateY(i * 2.4 + r()).translate(0, h, 0), 0x8a8078]); }     // alttaki kuru dallar
    const gG = birlestir(pr), mG = golgeli(std({vertexColors: true}), {
      kose: `${UZAKLIK} transformed *= step(lodU, ${A.lod.toFixed(1)});`,
      parcaBas: 'float kabukY(vec3 p){ float u = atan(vNd.z, vNd.x) * 0.45; return texture2D(uGurultu, vec2(u * 0.9 + p.x * 0.3, p.y * 0.28)).b * 0.6 + texture2D(uGurultu, vec2(u * 2.7 + p.z * 0.3, p.y * 0.9)).b * 0.4; }',
      renk: `
        float ky = kabukY(vDunya), ys = texture2D(uGurultu, vec2(vDunya.x + vDunya.z, vDunya.y) * 0.23).g; vec3 kn = normalize(vNd);
        diffuseColor.rgb *= mix(vec3(0.035, 0.026, 0.020), vec3(0.215, 0.165, 0.125), smoothstep(0.30, 0.68, ky));
        float yos = smoothstep(0.42, 0.78, ys + 0.45 * smoothstep(3.5, 0.0, vDunya.y) + 0.25 * dot(kn, vec3(-0.7, 0.0, -0.6)));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.030, 0.065, 0.012), vec3(0.115, 0.180, 0.035), ky), yos * 0.9);
        diffuseColor.rgb *= 0.5 + 0.5 * smoothstep(-0.2, 1.0, vDunya.y);`,
      normal: 'normal = kabart(normal, -vViewPosition, ky * 0.03 * (1.0 - smoothstep(6.0, 24.0, length(vDunya - cameraPosition))));',
    });
    const poz = [], uv = [], nor = [], ind = [];
    for (let y = 9.4, k = 0; y < 29.5; y += A.kat * (1.15 - (y - 9.4) / 60), k++) {
      const o = (y - 9.4) / 20.6, L0 = 4.3 * (1 - o) ** 0.8 * Math.min(1, 0.72 + k * 0.1) + 0.35;
      for (let i = 0; i < A.dal; i++) {
        const a = i / A.dal * 6.283 + k * 1.13 + r() * 0.5, c = Math.cos(a), s = Math.sin(a), L = L0 * (0.75 + r() * 0.4), w = L * 0.36 + 0.10, b = poz.length / 3, eg = (r() - 0.5) * 0.5, y0 = y + r() * 0.5;
        [[0.02, 0], [0.55, -0.05], [1, -0.36 - r() * 0.12]].forEach(([d, dy]) => { for (const v of [-1, 1]) { poz.push(c * d * L - s * v * w, y0 + dy * L + v * eg * w - 0.10 * L * d, s * d * L + c * v * w); uv.push(d, (v + 1) / 2); nor.push(c * 0.55, 0.75, s * 0.55); } });
        ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4);
      }
    }
    const gD = geo(poz, ind, {uv}); gD.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const mD = golgeli(std({map: dalD, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.8}), {
      kose: `${UZAKLIK} float slt = length(position.xz) * 0.022; transformed += vec3(sin(uT * 1.1 + instanceMatrix[3].x + position.y * 0.6), sin(uT * 1.7 + position.x * 2.0) * 0.6, cos(uT * 0.9 + instanceMatrix[3].z + position.y * 0.5)) * slt; transformed *= step(lodU, ${A.lod.toFixed(1)});`,
      renk: 'diffuseColor.rgb *= vec3(1.10, 0.98, 0.72) * (0.75 + 0.6 * smoothstep(9.0, 26.0, vDunya.y));', normal: YON_NORMAL, isik: ISIK_DAL});
    const gR = caprazlar(), mR = resimMalz(`${UZAKLIK} transformed *= step(${A.lod.toFixed(1)}, lodU);`);
    // Yamaçlardaki ve tepelerdeki orman
    const uzak = [], yamacta = [];
    for (let d = 0; d < A.uzakAgac * 6 && uzak.length + yamacta.length < A.uzakAgac; d++) {
      const c = nokta(r() * cevreS), fu = selaleyeUzak(c.s), yamac = r() < 0.42, ton = 0.6 + r() * 0.6, b = 0.55 + r() * 0.5, by = b * (0.75 + r() * 0.35);
      if (fu < 1.5) continue;
      if (yamac) { if (c.tepe > 33) continue; const h = 1 + r() * (c.tepe - 2), g = kayaGeri(c.s, h, c.tepe, fu) - 0.3; yamacta.push({x: c.x + c.ox * g, y: h - 1.2, z: c.z + c.oz * g, b: b * 0.62, by: by * 0.62, a: r() * 3, ton}); }
      else { const u = 0.5 + r() ** 1.7 * 190, g = kayaGeri(c.s, c.tepe, c.tepe, fu) + u; uzak.push({x: c.x + c.ox * g, y: ustY(c.s, c.tepe, u) - 1.5, z: c.z + c.oz * g, b, by, a: r() * 3, ton}); }
    }
    for (const l of [...bolumler(agac, 48), ...bolumler(yamacta, 48)]) { dik(gG, mG, l); dik(gD, mD, l); dik(gR, mR, l); }
    const mU = resimMalz(''), gU = caprazlar(kalite === 'yuksek' ? 3 : 2);
    for (const l of bolumler(uzak, 90)) dik(gU, mU, l);
  }

  // --- Kayalar, devrik kütükler, geyikler: her biri ucus.js'te bir çarpışma kutusu ---
  const kutuyaKoy = (g, malz, liste, gol = true) => { if (!liste.length) return; const m = new THREE.InstancedMesh(g, malz, liste.length);
    liste.forEach(([k, a = 0, yan = 1], i) => m.setMatrixAt(i, m4.compose(p3.set(k.x, k.y, k.z), q.setFromEuler(e.set(0, a, 0)), s3.set(yan ? k.en : k.derin, k.boy, yan ? k.derin : k.en))));
    m.castShadow = gol; m.receiveShadow = true; m.frustumCulled = false; grup.add(m); };
  {
    const g = new THREE.IcosahedronGeometry(0.5, kalite === 'yuksek' ? 9 : 4), t = g.attributes.position;
    for (let i = 0; i < t.count; i++) { p3.fromBufferAttribute(t, i); const n = fbm(p3.x * 2.4 + 11, p3.z * 2.4 + p3.y * 2 + 5), k = Math.max(Math.abs(p3.x), Math.abs(p3.y), Math.abs(p3.z)); p3.multiplyScalar((0.62 + 0.30 * 0.5 / k) * (0.86 + 0.32 * n)); t.setXYZ(i, p3.x, p3.y + 0.44, p3.z); }
    g.computeVertexNormals();
    // Sivri çokgen köşesi kalmasın: aynı yerdeki köşelerin normallerini ortala
    const top = new Map(), n = g.attributes.normal, ad = i => [t.getX(i), t.getY(i), t.getZ(i)].map(v => v.toFixed(3)).join();
    for (let i = 0; i < t.count; i++) { const a = ad(i); if (!top.has(a)) top.set(a, new THREE.Vector3()); top.get(a).add(s3.fromBufferAttribute(n, i)); }
    for (let i = 0; i < t.count; i++) { s3.copy(top.get(ad(i))).normalize(); n.setXYZ(i, s3.x, s3.y, s3.z); }
    kutuyaKoy(g, golgeli(std(), KAYA), tur('tas').map(k => [V.suUzaklik(k.x, k.z) < 0.8 ? {...k, y: k.y - 0.8, boy: k.boy + 0.8} : k]));       // sudaki kaya dibe otursun
    // Kıyıdaki küçük taşlar: 40 cm'den alçak, çarpışması yok
    const ufak = [], gu = new THREE.IcosahedronGeometry(0.5, 1), tu = gu.attributes.position;
    for (let i = 0; i < tu.count; i++) { p3.fromBufferAttribute(tu, i); p3.multiplyScalar(0.7 + 0.6 * fbm(p3.x * 3 + 4, p3.z * 3 + p3.y * 2.2)); tu.setXYZ(i, p3.x, p3.y + 0.18, p3.z); }
    gu.computeVertexNormals();
    for (let d = 0; d < A.tas * 9 && ufak.length < A.tas; d++) { const z = 25 - r() * 560, X = V.nehir(z) + (r() < 0.5 ? -1 : 1) * (V.nehirEn(z) + (r() - 0.45) * 3.2), su = V.suUzaklik(X, z); if (su < -1.6 || su > 1.3) continue; const b = 0.25 + r() * r() * 0.95; ufak.push([{x: X, y: -1.6 * yumusak(0.9, -2.6, su) - 0.06, z, en: b, boy: b * 0.6, derin: b * (0.6 + r() * 0.5)}, r() * 6.28]); }
    kutuyaKoy(gu, golgeli(std(), KAYA), ufak, false);

    const kt = new THREE.CylinderGeometry(0.36, 0.5, 1, 16, 24).rotateZ(Math.PI / 2).translate(0, 0.5, 0), kp = kt.attributes.position;
    for (let i = 0; i < kp.count; i++) { const X = kp.getX(i), y = kp.getY(i) - 0.5, Z = kp.getZ(i), b = 0.86 + 0.28 * fbm(X * 14, Math.atan2(y, Z) * 1.2 + 9); kp.setXYZ(i, X, y * b + 0.5, Z * b); }
    kt.computeVertexNormals();
    kutuyaKoy(kt, golgeli(std(), {
      parcaBas: 'float kY(vec3 p){ return texture2D(uGurultu, vec2((p.x + p.z) * 0.22, p.y * 0.5 + (p.x - p.z) * 0.3)).b; }',
      renk: `float ky = kY(vDunya), ki = texture2D(uGurultu, vDunya.xz * 0.6 + vDunya.y * 0.4).b; diffuseColor.rgb = mix(vec3(0.040, 0.029, 0.021), vec3(0.200, 0.145, 0.100), smoothstep(0.3, 0.7, ky));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.022, 0.055, 0.010), vec3(0.120, 0.190, 0.030), ki), smoothstep(-0.05, 0.5, normalize(vNd).y + (ki - 0.5) * 0.9));`,
      normal: 'normal = kabart(normal, -vViewPosition, ky * 0.035 * (1.0 - smoothstep(8.0, 30.0, length(vDunya - cameraPosition))));',
    }), tur('kutuk').map(k => [k, k.en > k.derin ? 0 : Math.PI / 2, k.en > k.derin ? 1 : 0]));
  }
  {
    // Kızıl geyik. Gövde z boyunca, baş -z'ye; ölçü kutuya göre: 0,8 x 1,7 x 1,8 m.
    const C = 0x7a4a2a, K = 0x4a2f1f, pr = [], uzuv = (ax, ay, az, bx, by, bz, r0, r1, c = C) => { p3.set(bx - ax, by - ay, bz - az); const u = p3.length(); q.setFromUnitVectors(s3.set(0, 1, 0), p3.normalize());
      pr.push([new THREE.CylinderGeometry(r1, r0, u, 8, 1).translate(0, u / 2, 0).applyQuaternion(q).translate(ax, ay, az), c]); };
    pr.push([new THREE.SphereGeometry(1, 16, 12).scale(0.19, 0.225, 0.52).translate(0, 0.98, 0.10), C], [new THREE.SphereGeometry(1, 12, 10).scale(0.175, 0.24, 0.25).translate(0, 1.0, -0.26), C], [new THREE.SphereGeometry(1, 12, 10).scale(0.18, 0.23, 0.24).translate(0, 1.0, 0.44), C], [new THREE.SphereGeometry(0.1, 8, 8).scale(0.9, 1.1, 0.7).translate(0, 1.02, 0.67), 0xd8c4a0]);
    uzuv(0, 1.08, -0.38, 0, 1.42, -0.60, 0.13, 0.075); uzuv(0, 1.44, -0.56, 0, 1.33, -0.86, 0.085, 0.045); pr.push([new THREE.SphereGeometry(0.045, 8, 6).translate(0, 1.325, -0.87), 0x1c1410]);
    for (const s of [-1, 1]) {
      uzuv(s * 0.10, 0.92, -0.30, s * 0.10, 0.48, -0.27, 0.075, 0.036); uzuv(s * 0.10, 0.48, -0.27, s * 0.10, 0, -0.30, 0.033, 0.026, K);
      uzuv(s * 0.10, 0.95, 0.46, s * 0.10, 0.52, 0.56, 0.10, 0.04); uzuv(s * 0.10, 0.52, 0.56, s * 0.10, 0, 0.50, 0.036, 0.026, K);
      uzuv(s * 0.06, 1.47, -0.56, s * 0.19, 1.53, -0.52, 0.035, 0.01);                                        // kulak
      uzuv(s * 0.04, 1.49, -0.60, s * 0.17, 1.76, -0.48, 0.018, 0.014, 0xb09a78); uzuv(s * 0.17, 1.76, -0.48, s * 0.15, 2.06, -0.56, 0.014, 0.005, 0xb09a78); uzuv(s * 0.10, 1.62, -0.54, s * 0.14, 1.72, -0.74, 0.012, 0.004, 0xb09a78); uzuv(s * 0.17, 1.80, -0.49, s * 0.24, 1.98, -0.62, 0.012, 0.004, 0xb09a78);
    }
    const g = birlestir(pr); g.scale(1 / 0.8, 1 / 1.7, 1 / 1.8);
    kutuyaKoy(g, golgeli(std({vertexColors: true, roughness: 0.8}), {renk: 'diffuseColor.rgb *= 0.75 + 0.5 * texture2D(uGurultu, vDunya.zy * 1.7).b;'}), tur('geyik').map((k, i) => [k, i % 2 ? Math.PI + 0.35 : 0.5]));
  }

  // --- Eğrelti ve ot: kameranın önünde dolaşan yama. Kamera ilerledikçe arkada kalan öne sarılır. ---
  const gezen = (g, sayi, B, kose, renkGlsl) => {
    const t = new THREE.InstancedBufferGeometry(), yer = new Float32Array(sayi * 4); t.index = g.index; for (const k in g.attributes) t.setAttribute(k, g.attributes[k]);
    for (let i = 0; i < yer.length; i++) yer[i] = r();
    t.setAttribute('yer', new THREE.InstancedBufferAttribute(yer, 4)); t.instanceCount = sayi;
    const m = new THREE.Mesh(t, golgeli(std({side: THREE.DoubleSide, vertexColors: !!g.attributes.color, roughness: 0.75}), {
      koseBas: 'attribute vec4 yer; varying float vTon; varying float vBoy; uniform sampler2D uGol; uniform sampler2D uGurultu;', parcaBas: 'varying float vTon; varying float vBoy;',
      kose: `
        const float B = ${B.toFixed(1)}; vec2 on = -vec2(viewMatrix[0][2], viewMatrix[2][2]); on /= max(length(on), 1e-3);
        vec2 mrk = cameraPosition.xz + on * B * 0.40, xz = mrk + mod(yer.xy * B - mrk + B * 0.5, B) - B * 0.5;
        float ort = texture2D(uGol, (xz - vec2(${GX.toFixed(1)}, ${GZ.toFixed(1)})) / vec2(${GEN.toFixed(1)}, ${GBOY.toFixed(1)})).g, a = yer.z * 6.283;
        float boy = (1.0 - smoothstep(0.36, 0.5, distance(xz, mrk) / B)) * step(0.6, ort); vTon = fract(yer.w * 7.31); vBoy = position.y;
        ${kose}
        transformed = vec3(xz.x + yrl.x * cos(a) - yrl.z * sin(a), yrl.y, xz.y + yrl.x * sin(a) + yrl.z * cos(a));
        transformed.xz += vec2(0.8, 0.4) * sin(uT * 1.5 + xz.x * 0.7 + xz.y) * 0.05 * yrl.y;`,
      renk: renkGlsl, normal: 'normal = normalize((viewMatrix * vec4(normalize(vec3(vNd.x * 0.5, 1.0, vNd.z * 0.5)), 0.0)).xyz);', isik: ISIK_DAL,
    }));
    m.frustumCulled = false; m.receiveShadow = true; grup.add(m);
  };
  gezen(egreltiGeo(r), A.egrelti, 46, 'vec3 yrl = position * boy * (0.55 + yer.w * 0.95) * step(0.42, texture2D(uGurultu, xz * 0.03).r);', 'diffuseColor.rgb *= mix(vec3(0.045, 0.135, 0.030), vec3(0.120, 0.235, 0.040), vTon);');
  gezen(geo([-0.5, 0, 0, 0.5, 0, 0, -0.3, 0.55, 0, 0.3, 0.55, 0, 0, 1, 0], [0, 1, 2, 1, 3, 2, 2, 3, 4]), A.ot, 30,
    'float uz = (0.07 + yer.w * yer.w * 0.26) * boy; vec3 yrl = vec3(position.x * 0.022, position.y * uz, position.y * position.y * uz * 0.5);', 'diffuseColor.rgb = mix(vec3(0.014, 0.036, 0.008), mix(vec3(0.075, 0.150, 0.024), vec3(0.165, 0.185, 0.050), vTon), vBoy);');

  // --- Su yüzeyi: ana dere, gölcükler, yan dereler ---
  {
    const poz = [], uv = [], kop = [], ind = [], kaya = tur('tas').filter(k => V.suUzaklik(k.x, k.z) < 1.5), nu = kalite === 'yuksek' ? 14 : 8;
    const kopuk = (x, z) => { let k = 0; for (const f of selale) k = Math.max(k, 1.1 * Math.exp(-Math.max(0, Math.hypot(Math.max(0, Math.abs((x - f.x) * f.nz - (z - f.z) * f.nx) - f.en / 2), (x - f.x) * f.nx + (z - f.z) * f.nz - 1.5)) / (3 + f.en * 0.22)));
      for (const t of kaya) k = Math.max(k, 0.85 * Math.exp(-Math.max(0, Math.hypot(x - t.x, z - t.z) - t.en * 0.45) / 0.8)); return k; };
    const serit = (hat, y, yan = false) => { let s = 0; const b = poz.length / 3;
      hat.forEach(([x, z, g], j) => { const a = hat[Math.max(0, j - 1)], c = hat[Math.min(hat.length - 1, j + 1)], u = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, tx = (c[0] - a[0]) / u, tz = (c[1] - a[1]) / u; if (j) s += Math.hypot(x - a[0], z - a[1]) * (j > 1 && j < hat.length - 1 ? 1 : 1);
        for (let i = 0; i <= nu; i++) { const k = i / nu * 2 - 1, X = x - tz * k * g, Z = z + tx * k * g; poz.push(X, y, Z); uv.push(k * g, s); kop.push(kopuk(X, Z), (1 - Math.abs(k)) * (yan ? yumusak(-0.8, 1.2, Math.abs(X - V.nehir(Z)) - V.nehirEn(Z)) : 1)); } });
      for (const i of izgara(nu, hat.length - 1)) ind.push(i + b); };
    const ana = []; for (let z = V.SON + 1; z < V.BAS + 3; z += kalite === 'yuksek' ? 1.1 : 2) ana.push([V.nehir(z), z, V.nehirEn(z) + 2.6]);            // akış: şelaleden başa doğru
    serit(ana, SU_Y);
    for (const {n, en} of V.dereler) { const h = []; for (let i = 1; i < n.length; i++) for (let t = 0; t < 8; t++) h.push([n[i - 1][0] + (n[i][0] - n[i - 1][0]) * t / 8, n[i - 1][1] + (n[i][1] - n[i - 1][1]) * t / 8, en + 1.5]); serit(h, SU_Y + 0.03, true); }
    const g = geo(poz, ind, {uv, kop});
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 kop; varying vec2 k; varying vec2 vK; varying vec3 vDunya; void main(){ k = uv; vK = kop; vDunya = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 k; varying vec2 vK; varying vec3 vDunya;\n${GLSL}
        float dalga(vec2 a){ return texture2D(uGurultu, vec2(a.x * 0.13, a.y * 0.050 - uT * 0.09)).g * 0.6 + texture2D(uGurultu, vec2(a.x * 0.16 + 0.4, a.y * 0.075 - uT * 0.15)).b * 0.4; }
        void main(){
          float u = length(vDunya - cameraPosition), h = dalga(k), guc = (0.9 + vK.x * 1.6) * (1.0 - smoothstep(20.0, 160.0, u) * 0.75);
          float hx = dalga(k + vec2(0.16, 0.0)) - h, hy = dalga(k + vec2(0.0, 0.16)) - h;
          vec3 n = normalize(vec3(-hx * guc, 0.34, -hy * guc)), v = normalize(vDunya - cameraPosition), y = reflect(v, n); y.y = abs(y.y);
          float su = texture2D(uGol, yerUV(vDunya.xz)).b, derin = 1.0 - su * 4.0, gv = gunesVar(vDunya, vec3(0.0, 1.0, 0.0));
          float fr = 0.03 + 0.97 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
          // Yansıma: ufka yakın bakınca karanlık orman, yukarı bakınca gök
          vec3 orman = mix(vec3(0.018, 0.034, 0.024), vec3(0.075, 0.110, 0.070), texture2D(uGurultu, vec2(atan(y.x, y.z) * 1.4, y.y * 0.5)).b);
          vec3 yns = mix(orman, gokRenk(y), smoothstep(0.30, 0.95, y.y + (h - 0.5) * 0.3));
          float yatak = texture2D(uGurultu, vDunya.xz * 0.5 + n.xz * 0.12).b;
          vec3 c = mix(mix(vec3(0.050, 0.058, 0.036), vec3(0.150, 0.150, 0.095), yatak), vec3(0.010, 0.052, 0.046), 0.75 * smoothstep(0.0, 0.6, vK.y)) * (0.35 + 1.3 * gv);
          c = mix(c, yns, clamp(fr * 1.15, 0.0, 1.0)) + vec3(1.0, 0.86, 0.6) * pow(max(dot(y, uGunes), 0.0), 70.0) * 1.6 * gv;
          float iz = texture2D(uGurultu, vec2(k.x * 0.55, k.y * 0.14 - uT * 0.30)).b * 0.6 + texture2D(uGurultu, vec2(k.x * 1.3, k.y * 0.5 - uT * 0.55)).a * 0.4;
          float kp = smoothstep(0.78, 0.38, iz + 0.62 - vK.x * 0.85) * smoothstep(0.02, 0.25, vK.x) + 0.50 * smoothstep(0.50, 0.70, iz) * smoothstep(0.36, 0.60, texture2D(uGurultu, k * vec2(0.02, 0.012)).g);
          c = mix(c, vec3(0.62, 0.70, 0.70) * (0.30 + 1.15 * gv), clamp(kp, 0.0, 0.95));
          gl_FragColor = vec4(sisle(c, vDunya), smoothstep(0.0, 0.06, vK.y) * mix(0.55 + 0.42 * smoothstep(0.20, -0.0, su), 1.0, kp));${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 5; grup.add(m);
  }

  // --- Şelaleler. Desen düşme süresine göre kayar: su aşağıda hızlanır ve lif lif uzar. ---
  {
    const poz = [], ind = [], sel = [], tip = [], kat = kalite === 'yuksek' ? 3 : 2;
    const perde = (f, n, konum) => { for (let l = 0; l < n; l++) { const nu = Math.max(4, Math.min(26, Math.ceil(f.en * 1.1))), nv = 30, b = poz.length / 3;
      for (let j = 0; j <= nv; j++) { const v = j / nv, d = f.boy * v; for (let i = 0; i <= nu; i++) { const u = i / nu * 2 - 1, [x, y, z] = konum(u, v, d, l);
        poz.push(x, y, z); sel.push(u * f.en / 2, d, f.boy, u); tip.push(l + f.boy * 0.137, f.en); } }
      for (const i of izgara(nu, nv)) ind.push(i + b); } };
    for (const f of selale) perde(f, kat, (u, v, d, l) => {
      const c = nokta(f.s + u * f.en * 0.5 * (1 + v * 0.10)), h = c.tepe - 0.4 - d * (c.tepe - 0.4 - SU_Y) / f.boy, o = Math.sqrt(v), dis = l * 0.45 + (fbm(u * f.en * 0.25 + l * 9, v * 1.5) - 0.4) * 1.6 * o;
      // Kayadan en az 0,6 m önde: hiçbir yerde kayanın içine girmez
      const ger = Math.min(kayaGeri(c.s, Math.max(h, 0), c.tepe) - 0.6, kayaGeri(c.s, c.tepe, c.tepe) * (1 - o) - 2.4 * o) - dis;
      return [c.x + c.ox * ger, Math.max(h, SU_Y), c.z + c.oz * ger];
    });
    // Kemerden sızan iki ince tül; rota ortalarından geçer
    for (const k of tur('kemer')) for (const [x, en] of [[-4.5, 4.5], [13, 6]]) perde({en, boy: k.y + 1.2}, 1, (u, v, d) => [x + u * en / 2, k.y + 1.2 - d + SU_Y * v, k.z + k.derin * 0.42 + Math.sqrt(v) * 0.7]);
    const g = geo(poz, ind, {sel, tip});
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 sel; attribute vec2 tip; varying vec4 k; varying vec2 vT; varying vec3 vDunya; varying vec3 vN;
        void main(){ k = sel; vT = tip; vDunya = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec4 k; varying vec2 vT; varying vec3 vDunya; varying vec3 vN;\n${GLSL}
        void main(){
          float t = sqrt(max(k.y, 0.0) * 0.204 + 0.02), v = k.y / k.z, b = vT.x * 3.7;                       // t: suyun dudaktan beri düştüğü süre (sn)
          float g1 = texture2D(uGurultu, vec2(k.x * 0.085 + b, (t - uT) * 0.16)).b, g2 = texture2D(uGurultu, vec2(k.x * 0.23 + b * 1.7, (t - uT) * 0.31 + 0.3)).b, g3 = texture2D(uGurultu, vec2(k.x * 0.75 + b, (t - uT) * 0.55)).a;
          float lif = g1 * 0.45 + g2 * 0.35 + g3 * 0.20, sutun = texture2D(uGurultu, vec2(k.x * 0.045 + b, v * 0.05 + uT * 0.004)).g;       // sutun: suyun kayada ayrıldığı yerler
          float kenar = smoothstep(1.0, 0.72, abs(k.w) + (g2 - 0.5) * 0.45 + (texture2D(uGurultu, vec2(v * 0.35 + b, step(0.0, k.w) * 0.37 + b)).b - 0.35) * 0.55);
          float a = smoothstep(0.30, 0.56, lif + (sutun - 0.48) * 0.9 + 0.05) * kenar;
          a = max(a, kenar * 0.75 * smoothstep(0.80, 1.0, v)) * smoothstep(0.0, 0.015, v);
          float gv = gunesVar(vDunya + vec3(0.0, 1.0, 0.0), vec3(0.0)), arka = pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 3.0);
          vec3 c = mix(vec3(0.21, 0.30, 0.32), vec3(0.66, 0.75, 0.77), smoothstep(0.30, 0.66, lif)) * (0.62 + 0.25 * smoothstep(0.0, 30.0, vDunya.y));
          c += vec3(1.25, 1.10, 0.86) * gv * smoothstep(0.32, 0.72, lif) * (0.95 + arka * 1.4);
          gl_FragColor = vec4(sisle(c, vDunya), clamp(a, 0.0, 1.0) * 0.94);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 6; grup.add(m);
  }

  // --- Su buharı (şelale dibinden yükselir, güneşi arkana alınca içinde gökkuşağı çıkar) ve vadide süzülen sis ---
  {
    const g = levha(), t = [], y = [], toplam = selale.reduce((a, f) => a + f.en ** 0.8, 0);
    for (const f of selale) for (let i = 0; i < Math.round(A.buhar * f.en ** 0.8 / toplam); i++) { const u = (r() - 0.5) * f.en * 1.15, o = 1.5 + r() * (2.5 + f.en * 0.4); y.push(f.x - f.nz * u + f.nx * o, 0.2, f.z + f.nx * u + f.nz * o); t.push(2 + f.en * 0.20 + r() * 2, r(), 5 + f.boy * 0.22 + f.en * 0.25, 0); }
    for (let i = 0; i < A.sis; i++) { const z = 10 - (i + r()) / A.sis * 540, X = r() < 0.6 ? V.nehir(z) + (r() - 0.5) * 12 : V.sol(z) + r() * (V.sag(z) - V.sol(z)); y.push(X, 1.2 + r() * 1.5, z); t.push(9 + r() * 9, r(), 1.5 + r() * 1.5, 1); }
    g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(t), 4)); g.setAttribute('yer', new THREE.InstancedBufferAttribute(new Float32Array(y), 3)); g.instanceCount = t.length / 4;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 t; attribute vec3 yer; uniform float uT; varying vec2 k; varying float vA; varying float vR; varying float vS; varying vec3 vDunya;
        void main(){ k = position.xy; vR = t.y; vS = t.w; float o = fract(uT * 0.11 + t.y * 7.0); vec3 c = yer;
          if (t.w < 0.5) c.y += t.z * o * (0.5 + t.y); else c.xz += vec2(sin(uT * 0.05 + t.y * 6.3), cos(uT * 0.04 + t.y * 9.0)) * 4.0;
          vec3 bak = cameraPosition - c; float u = length(bak); bak /= u; vec3 sag = normalize(vec3(bak.z, 0.0, -bak.x)), yk = t.w < 0.5 ? cross(bak, sag) : vec3(0.0, 1.0, 0.0);
          float b = t.w < 0.5 ? t.x * (0.5 + 1.1 * o) : t.x; vDunya = c + sag * k.x * b + yk * k.y * (t.w < 0.5 ? b : t.z);
          vA = smoothstep(2.0, 9.0, u) * (t.w < 0.5 ? smoothstep(0.0, 0.15, o) * smoothstep(1.0, 0.35, o) * 0.46 : 0.13 * smoothstep(160.0, 60.0, u)); gl_Position = projectionMatrix * viewMatrix * vec4(vDunya, 1.0); }`,
      fragmentShader: `varying vec2 k; varying float vA; varying float vR; varying float vS; varying vec3 vDunya;\n${GLSL}
        void main(){ float n = texture2D(uGurultu, k * (vS < 0.5 ? vec2(0.12) : vec2(0.16, 0.05)) + vR * 5.0 + uT * 0.006).g * 0.6 + texture2D(uGurultu, k * (vS < 0.5 ? vec2(0.10) : vec2(0.14, 0.05)) + vR * 3.0 - uT * 0.004).b * 0.4;
          float a = smoothstep(1.0, 0.1, length(k)) * smoothstep(0.25, 0.7, n) * vA, gv = gunesVar(vDunya, vec3(0.0)); vec3 v = normalize(vDunya - cameraPosition);
          vec3 c = mix(vec3(0.30, 0.37, 0.37), vec3(1.15, 1.06, 0.88), gv * 0.75);
          float ac = degrees(acos(clamp(dot(v, -uGunes), -1.0, 1.0)));                                         // gökkuşağı hep güneşin tam tersinden 42° açıda görünür
          c += (vec3(1.0, 0.12, 0.05) * smoothstep(1.3, 0.0, abs(ac - 42.2)) + vec3(0.2, 0.9, 0.15) * smoothstep(1.3, 0.0, abs(ac - 41.2)) + vec3(0.15, 0.25, 1.0) * smoothstep(1.3, 0.0, abs(ac - 40.1))) * gv * 1.1 * (1.0 - vS);
          gl_FragColor = vec4(c, a);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 7; grup.add(m);
  }

  // --- Işık huzmeleri: açıklıklardan güneşe doğru uzanır. Orta kalitede doğrudan ekrana (ton eşlemesinden
  // sonra) eklenir, aynı sayı çok daha parlak görünür: o yüzden orada güç düşük. ---
  {
    const g = levha(); g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(isiklar.flat()), 4)); g.instanceCount = isiklar.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 t; uniform vec3 uGunes; varying vec2 k; varying float vA; varying float vT;
        void main(){ k = position.xy; vT = t.w; float u = (position.y * 0.5 + 0.5) * 34.0; vec3 y = vec3(t.x, 0.0, t.y) + uGunes * u, bak = normalize(cameraPosition - y), yan = normalize(cross(uGunes, bak));
          y += yan * position.x * t.z * (1.0 + u * 0.012); float d = distance(cameraPosition, vec3(t.x, 0.0, t.y) + uGunes * 12.0); vA = smoothstep(3.0, 13.0, d) * smoothstep(115.0, 45.0, d); gl_Position = projectionMatrix * viewMatrix * vec4(y, 1.0); }`,
      fragmentShader: `varying vec2 k; varying float vA; varying float vT; uniform float uT; uniform sampler2D uGurultu;
        void main(){ float s = texture2D(uGurultu, vec2(k.x * 0.13 + vT * 7.0 + uT * 0.005, vT)).b, y = k.y * 0.5 + 0.5;
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.54) * smoothstep(1.0, 0.15, abs(k.x)) * smoothstep(0.2, 0.7, s) * smoothstep(0.0, 0.10, y) * smoothstep(1.0, 0.5, y) * vA * ${kalite === 'yuksek' ? '0.19' : '0.055'}, 1.0);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 8;
    grup.add(m, zerre(ortak, A.zerre, {renk: 'vec3(1.0, 0.92, 0.68)', guc: 0.5, r}));
  }
  // Kartallar boğazın ve şelalenin üstünde, küçük sürü girişte
  grup.add(kuslar(ortak, GLSL, {sayi: 3, merkez: [2, 30, -285], R: 17, boy: 0.95, r}), kuslar(ortak, GLSL, {sayi: 4, merkez: [0, 33, -500], R: 24, boy: 1.0, r}), kuslar(ortak, GLSL, {sayi: 12, merkez: [8, 24, -140], R: 26, boy: 0.32, r}));

  // Çevre ışığı: bütün sahneyi çizmek yerine sade bir gök (altı karanlık orman). Bütün malzemeleri
  // gölgesiz halleriyle bir kez daha derletmez, harita açılışı kısalır.
  const cevreG = new THREE.Group();
  cevreG.add(gokYap(ortak, GLSL, 'c = mix(vec3(0.050, 0.075, 0.048), c, smoothstep(0.10, 0.65, d.y));'));
  const cevre = cevreYap(cizici, cevreG, {yon: GUNES, renk: 0xffffff, guc: 1, uzak: 50});
  cevreG.children[0].geometry.dispose(); cevreG.children[0].material.dispose();
  return {
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: 0xffe6b8, gunesGuc: 6, gokGuc: 0.75, golge: A.golge, pozlama: 1.12,
    parlama: {esik: [1.7, 6], guc: 0.035, isin: 0.25},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m, {isik: 'outgoingLight = min(outgoingLight, vec3(1.5));'}); }, kapi: kapiParla(0.6), bosalt: bosaltYap(grup, dokular, cevre),
  };
}
