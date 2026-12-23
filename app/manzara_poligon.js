// Tank avı: terk edilmiş atış alanı. Kapalı gökyüzünün altından sızan akşam ışığı, kuru ot, çamur, palet izleri,
// yıkık binalar, konteynerler. Duvar, blok ve gövdeler ucus.js'teki çarpışma kutularıdır; ot ve çukur yalnız süstür.
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';
import {bosaltYap, cevreYap, fbm, gokYap, kapiParla, kuslar, kutu, serp, sirt, yumusak, zerre} from './manzara_arac.js';

const AYAR = {orta: {ot: 5000, tas: 160, agac: 90, golge: 1024, zerre: 60}, yuksek: {ot: 22000, tas: 500, agac: 240, golge: 2048, zerre: 200}};
const GUNES = new THREE.Vector3(-0.55, 0.36, -0.75).normalize();
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
vec3 gokRenk(vec3 d){ float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0);
  return mix(vec3(0.64, 0.58, 0.47), vec3(0.20, 0.255, 0.31), 1.0 - exp(-h * 4.0)) + vec3(1.0, 0.68, 0.36) * (pow(g, 5.0) * 0.20 + pow(g, 40.0) * 0.45); }
vec3 sisle(vec3 renk, vec3 p){ vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  return mix(renk, gokRenk(normalize(vec3(v.x, max(v.y, 0.03), v.z))), clamp(1.0 - exp(-max(u - 10.0, 0.0) * 0.0052 * exp(-max(p.y, 0.0) * 0.012)), 0.0, 1.0)); }`;

export function poligonKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), r = tohumlu(4041), gur = gurultuDokusu();
  const ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uT: {value: 0}}, yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL});
  const tur = ad => H.engeller.filter(e => e.gorsel === ad);

  grup.add(gokYap(ortak, GLSL, `
    if (d.y > 0.0) { vec2 k = d.xz / (d.y + 0.12) * 0.09 + uT * 0.0012; float n = texture2D(uGurultu, k).r * 0.6 + texture2D(uGurultu, k * 2.7).g * 0.27 + texture2D(uGurultu, k * 7.0).b * 0.13, t = clamp(0.5 + (n - texture2D(uGurultu, k + uGunes.xz * 0.03).r) * 4.5, 0.0, 1.0);
      c = mix(c, mix(vec3(0.17, 0.185, 0.21), vec3(0.78, 0.66, 0.50), t), smoothstep(0.34, 0.58, n) * 0.92 * smoothstep(0.0, 0.12, d.y)); }`));

  // --- Zemin: ot, çamur, hedefler arasında palet izleri, patlama çukurları ---
  const yol = [{x: 0, z: 0}, ...[0, 1, 3, 5, 4, 2].map(i => H.kapilar[i])], cukur = [];
  for (let d = 0; d < 400 && cukur.length < 14; d++) {
    const x = (r() * 2 - 1) * 70, z = 8 - r() * 160, R = 1.6 + r() * 2.2;
    if (Math.hypot(x, z) > 9 && !H.engeller.some(e => Math.abs(e.x - x) < e.en / 2 + R + 0.5 && Math.abs(e.z - z) < e.derin / 2 + R + 0.5)) cukur.push([x, z, R]);
  }
  const v2 = p => `vec2(${p.x.toFixed(1)}, ${p.z.toFixed(1)})`;
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), yama(new THREE.MeshStandardMaterial({roughness: 0.96, envMapIntensity: 0.7}), {
    parcaBas: `float yerY(vec2 w){ return texture2D(uGurultu, w * 0.9).b * 0.05 + texture2D(uGurultu, w * 0.17).b * 0.12; }
      float parca(vec2 w, vec2 a, vec2 b){ vec2 k = b - a; return length(w - a - k * clamp(dot(w - a, k) / dot(k, k), 0.0, 1.0)); }
      float yolU(vec2 w){ w += (texture2D(uGurultu, w * 0.012).rg - 0.5) * 9.0; float d = 99.0; ${yol.slice(1).map((p, i) => `d = min(d, parca(w, ${v2(yol[i])}, ${v2(p)}));`).join(' ')} return d; }
      float cukurU(vec2 w){ float d = 9.0; ${cukur.map(([x, z, R]) => `d = min(d, length(w - vec2(${x.toFixed(1)}, ${z.toFixed(1)})) / ${R.toFixed(1)});`).join(' ')} return d; }`,
    renk: `
      vec2 w = vDunya.xz; float uzak = length(vDunya - cameraPosition), px = max(fwidth(w.x), fwidth(w.y)) + 1e-3;
      float n1 = texture2D(uGurultu, w * 0.013).r, n2 = texture2D(uGurultu, w * 0.09).g, n3 = texture2D(uGurultu, w * 0.8).b, yd = yolU(w), ck = cukurU(w) + (n3 - 0.5) * 0.35;
      vec3 ot = mix(vec3(0.105, 0.098, 0.042), vec3(0.235, 0.195, 0.095), n2 * 0.6 + n3 * 0.5); ot = mix(ot, vec3(0.070, 0.090, 0.034), smoothstep(0.48, 0.66, n1) * 0.7);
      vec3 camur = mix(vec3(0.070, 0.052, 0.036), vec3(0.150, 0.115, 0.080), n3);
      float iz = smoothstep(0.42 + px, 0.24, abs(yd - 1.35)), kir = max(smoothstep(4.2, 1.8, yd + (n2 - 0.5) * 4.0), smoothstep(0.60, 0.74, n1 * 0.5 + n2 * 0.5));
      diffuseColor.rgb = mix(ot, camur, kir); diffuseColor.rgb = mix(diffuseColor.rgb, camur * 0.50, iz * 0.85);
      float ic = smoothstep(1.0, 0.55, ck), agiz = smoothstep(1.55, 1.05, ck) * (1.0 - ic);
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, camur * 1.25, agiz * 0.8), camur * 0.32, ic);
      float su = smoothstep(0.62, 0.70, n2) * iz + smoothstep(0.45, 0.30, ck);`,
    puruz: 'roughnessFactor = mix(0.96, 0.24, clamp(su, 0.0, 1.0));',
    normal: `{ float h0 = yerY(w), ince = (1.0 - smoothstep(8.0, 60.0, uzak)) * (1.0 - clamp(su, 0.0, 1.0)); normal = normalize((viewMatrix * vec4(normalize(vec3((h0 - yerY(w + vec2(0.04, 0.0))) / 0.04 * ince, 1.0, (h0 - yerY(w + vec2(0.0, 0.04))) / 0.04 * ince)), 0.0)).xyz); }`,
    isik: 'outgoingLight = min(outgoingLight, vec3(1.1));',      // su birikintisindeki güneş parlaması ekranı yakmasın
  }));
  yer.receiveShadow = true; yer.renderOrder = 2;
  grup.add(yer);

  const bos = (x, z, pay = 0.4) => Math.hypot(x, z) > 1.8 && !H.engeller.some(e => Math.abs(e.x - x) < e.en / 2 + pay && Math.abs(e.z - z) < e.derin / 2 + pay) && !cukur.some(([a, b, R]) => Math.hypot(a - x, b - z) < R);
  {
    // Kuru ot öbekleri
    const g = new THREE.BufferGeometry(), p = [], n = [];
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + r(), X = Math.cos(a), Z = Math.sin(a), h = 0.22 + r() * 0.34; p.push(-Z * 0.014 + X * 0.05, 0, X * 0.014 + Z * 0.05, Z * 0.014 + X * 0.05, 0, -X * 0.014 + Z * 0.05, X * h * 0.7, h, Z * h * 0.7); for (let k = 0; k < 3; k++) n.push(0, 1, 0); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    const l = [];
    for (let d = 0; d < A.ot * 3 && l.length < A.ot; d++) { const x = (r() * 2 - 1) * 88, z = 22 - r() * 195; if (fbm(x * 0.07 + 2, z * 0.07) > 0.44 && bos(x, z)) { const t = 0.7 + r() * 0.5; l.push([x, 0, z, r() * 6.28, 0.7 + r() * 0.9, [0.30 * t, 0.25 * t, 0.12 * t]]); } }
    serp(grup, g, yama(new THREE.MeshStandardMaterial({side: THREE.DoubleSide, roughness: 0.9}), {kose: 'transformed.xz += vec2(sin(uT * 2.1 + instanceMatrix[3].x * 0.4 + instanceMatrix[3].z * 0.3) * 0.12 + 0.08, 0.04) * position.y;',
      normal: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);', isik: 'outgoingLight += diffuseColor.rgb * vec3(1.2, 0.8, 0.4) * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 3.0);'}), l);
    // Moloz: yıkık duvarların dibinde ve dağınık
    const m = new THREE.DodecahedronGeometry(0.22, 0), y = tur('yikik'), t = [];
    for (let i = 0; i < A.tas; i++) { const e = y[Math.floor(r() * y.length)], u = r() * 2 - 1, s = r() < 0.5 ? -1 : 1, yatik = e.en > e.derin; const x = e.x + (yatik ? u * e.en / 2 : s * (0.4 + r() * 1.6)), z = e.z + (yatik ? s * (0.4 + r() * 1.6) : u * e.derin / 2), k = 0.75 + r() * 0.5; t.push([x, 0.02, z, r() * 6, 0.4 + r() * 1.5, [0.42 * k, 0.39 * k, 0.35 * k], 0.3 + r() * 0.9]); }
    serp(grup, m, yama(new THREE.MeshStandardMaterial({roughness: 0.95, flatShading: true})), t, {egik: 1, r, gol: true});
  }

  // --- Duvarlar, beton bloklar, konteynerler: çarpışma kutularının kendisi ---
  const parcalar = (l, renk, ek = () => []) => birlestir(l.flatMap(e => [[kutu(e.en, e.boy, e.derin, e.x, e.y + e.boy / 2, e.z), renk(e)], ...ek(e)]));
  const ekle = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; grup.add(o); };
  const BETON = {
    parcaBas: 'float bY(vec3 p){ return texture2D(uGurultu, vec2(p.x + p.z, p.y) * 0.55).b * 0.6 + texture2D(uGurultu, vec2(p.x + p.z, p.y) * 0.16).b * 0.4; }',
    renk: `vec2 bk = vec2(vDunya.x + vDunya.z, vDunya.y); float bn = bY(vDunya), bl = texture2D(uGurultu, bk * vec2(0.30, 0.05)).b, sv = texture2D(uGurultu, bk * 0.10).g;
      vec2 tg = bk / vec2(0.52, 0.26); tg.x += 0.5 * mod(floor(tg.y), 2.0); vec2 tf = abs(fract(tg) - 0.5); float derz = max(smoothstep(0.44, 0.48, tf.x), smoothstep(0.40, 0.46, tf.y)), tugla = smoothstep(0.50, 0.56, sv) * step(0.5, vColor.b * 1.25);
      diffuseColor.rgb *= 0.55 + 0.75 * bn; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.24, 0.095, 0.055) * (0.6 + bn), vec3(0.22, 0.20, 0.18), derz), tugla);     // sıva dökülmüş, altından tuğla
      diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.45, 0.75, bl) * smoothstep(0.0, 3.0, vDunya.y); diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 0.7, vDunya.y);`,
    normal: 'normal = kabart(normal, -vViewPosition, bn * 0.05 * (1.0 - smoothstep(8.0, 30.0, length(vDunya - cameraPosition))));',
  };
  ekle(parcalar([...tur('yikik'), ...tur('beton')], e => e.gorsel === 'beton' ? 0x8d8a80 : 0xb0a896), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.95}), BETON));
  const KR = [0x7a3322, 0x2f5468, 0x6b6f4a];
  ekle(parcalar(tur('konteyner'), e => KR[Math.abs(Math.round(e.x + e.z)) % 3]), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.6, metalness: 0.25}), {
    renk: `vec3 kn = abs(normalize(vNd)); float ku = kn.x > 0.5 ? vDunya.z : vDunya.x, oluk = kn.y > 0.5 ? 0.0 : sin(ku * 21.0), ps = texture2D(uGurultu, vec2(ku, vDunya.y) * 0.22).g * 0.6 + texture2D(uGurultu, vec2(ku * 2.0, vDunya.y * 0.3)).b * 0.4;
      diffuseColor.rgb *= 0.78 + 0.22 * oluk; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.062, 0.026), smoothstep(0.48, 0.62, ps) * 0.85);`,
    puruz: 'roughnessFactor = mix(0.55, 0.95, smoothstep(0.48, 0.62, ps));',
  }));

  // --- Kurumuş ağaçlar: içeride çarpışma kutuları, dışarıda süs ---
  {
    const dal = [[new THREE.CylinderGeometry(0.10, 0.34, 6.4, 9, 6).translate(0, 3.2, 0), 0xffffff]], q = new THREE.Vector3();
    const uzat = (bas, yon, boy, kal, n) => {
      const g = new THREE.CylinderGeometry(kal * 0.45, kal, boy, 5).translate(0, boy / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), yon)).translate(bas.x, bas.y, bas.z); dal.push([g, 0xffffff]);
      if (n) for (let i = 0; i < 3; i++) uzat(bas.clone().addScaledVector(yon, boy * (0.5 + i * 0.22)), q.set(yon.x + (r() - 0.5) * 1.5, yon.y + (r() - 0.2) * 0.9, yon.z + (r() - 0.5) * 1.5).normalize().clone(), boy * 0.58, kal * 0.5, n - 1);
    };
    for (let i = 0; i < 7; i++) { const a = i * 2.4, e = 0.5 + r() * 0.5; uzat(new THREE.Vector3(0, 3.6 + i * 0.42, 0), new THREE.Vector3(Math.cos(a) * e, 0.8, Math.sin(a) * e).normalize(), 2.4 + r(), 0.10, 2); }
    const l = tur('agac').map(e => [e.x, 0, e.z, r() * 6.28, 1]), a = H.alan;
    for (let d = 0; d < 4000 && l.length < tur('agac').length + A.agac; d++) { const k = r() * 6.283, u = 100 + r() ** 1.4 * 200, x = Math.cos(k) * u, z = -75 + Math.sin(k) * u; if ((x < a.xMin - 4 || x > a.xMax + 4 || z < a.zMin - 4 || z > a.zMax + 4) && fbm(x * 0.02, z * 0.02 + 8) > 0.42) l.push([x, 0, z, r() * 6.28, 0.8 + r() * 0.6]); }
    serp(grup, birlestir(dal), yama(new THREE.MeshStandardMaterial({roughness: 0.95}), {renk: 'float ka = texture2D(uGurultu, vec2(vDunya.x * 2.0 + vDunya.z * 2.0, vDunya.y * 0.4)).b; diffuseColor.rgb = mix(vec3(0.045, 0.038, 0.030), vec3(0.17, 0.145, 0.115), ka);'}), l, {gol: true});
  }
  // --- Ufuk: tepeler, kargalar, uçuşan kül ---
  const tepe = (k, b, f, o) => b * (0.3 + yumusak(0, 1, fbm(Math.sin(k) * f + o, Math.cos(k) * f + o)));
  grup.add(sirt(ortak, GLSL, {R: 420, z: -75, renk: 'vec3(0.085, 0.080, 0.050)', boy: k => tepe(k, 34, 3, 5)}), sirt(ortak, GLSL, {R: 950, z: -75, renk: 'vec3(0.09, 0.095, 0.095)', boy: k => tepe(k, 150, 5, 11)}),
           kuslar(ortak, GLSL, {sayi: 8, merkez: [10, 26, -90], R: 40, boy: 0.7, r}), zerre(ortak, A.zerre, {renk: 'vec3(0.75, 0.68, 0.55)', guc: 0.45, r}));

  const cevre = cevreYap(cizici, grup, {yon: GUNES, renk: 0xffd9a8, guc: 2, hemi: [0xa8b0b8, 0x5a5038, 1.0], goz: [0, 4, 6]});
  return {
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: 0xffd2a0, gunesGuc: 3.4, gokGuc: 0.5, golge: A.golge, pozlama: 0.95,
    parlama: {esik: [1.6, 5], guc: 0.035, isin: 0.2},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m, {isik: 'outgoingLight = min(outgoingLight, vec3(1.5));'}); }, kapi: kapiParla(0.4), bosalt: bosaltYap(grup, [gur], cevre),
  };
}
