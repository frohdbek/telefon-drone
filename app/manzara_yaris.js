// Yarış alanı: eğitim, kapı yarışı, zamana karşı, hayatta kal ve günlük pist bunu paylaşır. Pist çizgisi
// haritanın kapılarından çıkar, saha haritanın uçuş alanına göre büyür. Üç hava: gündüz, gün batımı, gece.
// Tribün, pano, bayrak ve ağaçlar uçuş alanının dışındadır; içeride yalnızca 35 cm'lik koniler ve çim vardır.
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';
import {SON, bosaltYap, cevreYap, fbm, gokYap, kapiParla, kuslar, kutu, levha, serp, sirt, tac, yaprakKumesi, yaprakMalz} from './manzara_arac.js';

const AYAR = {
  orta:   {cim: 6000,  seyirci: 420,  agac: 110, kart: 40,  golge: 1024},
  yuksek: {cim: 26000, seyirci: 2200, agac: 320, kart: 100, golge: 2048},
};
const HAVA = {
  gun: {gunes: [0.45, 0.62, -0.64], renk: 0xfff0d6, guc: 4.4, gok: 0.35, poz: 0.80, ufuk: 'vec3(0.62, 0.74, 0.86)', tepe: 'vec3(0.075, 0.20, 0.50)', hale: 'vec3(1.0, 0.86, 0.62)', sis: 0.0016, bulut: 'mix(vec3(0.62, 0.68, 0.78), vec3(1.25, 1.22, 1.16), t)', dag: 'vec3(0.10, 0.16, 0.13)', hemi: [0xbfd8f5, 0x5a6b3a, 1.1]},
  gunbatimi: {gunes: [0.40, 0.24, -0.88], renk: 0xffb070, guc: 4.6, gok: 0.45, poz: 0.92, ufuk: 'vec3(0.95, 0.52, 0.28)', tepe: 'vec3(0.10, 0.15, 0.36)', hale: 'vec3(1.0, 0.55, 0.22)', sis: 0.0022, bulut: 'mix(vec3(0.38, 0.26, 0.36), vec3(1.35, 0.68, 0.40), t)', dag: 'vec3(0.10, 0.08, 0.10)', hemi: [0xb09ab8, 0x5a4a30, 1.1]},
  gece: {gunes: [0.30, 0.86, 0.25], renk: 0xdfeaff, guc: 2.6, gok: 0.55, poz: 1.05, ufuk: 'vec3(0.040, 0.055, 0.105)', tepe: 'vec3(0.004, 0.008, 0.026)', hale: 'vec3(0.0)', sis: 0.0020, bulut: 'vec3(0.045, 0.052, 0.085)', dag: 'vec3(0.012, 0.016, 0.022)', hemi: [0x8aa0d0, 0x2a3324, 0.7]},
};
const PANO = [['DRONE GP', '#0d3b66', '#ffffff'], ['TELEFONLA UÇ', '#c8381e', '#fff4d8'], ['3 · 2 · 1 · UÇ', '#e8b21c', '#1a1a1a'], ['HASSAS GEÇİŞ', '#1f6f54', '#ffffff']];
function panoDokusu() {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = 1024; c.height = 512; x.textAlign = 'center'; x.textBaseline = 'middle';
  PANO.forEach(([y, z, r], i) => { x.fillStyle = z; x.fillRect(0, i * 128, 1024, 128); x.fillStyle = r; x.globalAlpha = 0.18; for (let k = -1; k < 9; k++) { x.beginPath(); x.moveTo(k * 130, i * 128 + 128); x.lineTo(k * 130 + 60, i * 128); x.lineTo(k * 130 + 90, i * 128); x.lineTo(k * 130 + 30, i * 128 + 128); x.fill(); }
    x.globalAlpha = 1; x.font = 'bold 84px "Trebuchet MS", Arial, sans-serif'; x.fillText(y, 512, i * 128 + 68, 960); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function yarisKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, havaAd = H.tema && HAVA[H.tema] ? H.tema : H.skor === 'kapi' ? 'gece' : H.zaman ? 'gunbatimi' : 'gun', V = HAVA[havaAd], gece = havaAd === 'gece';
  const GUNES = new THREE.Vector3(...V.gunes).normalize(), grup = new THREE.Group(), r = tohumlu(1907), a = H.alan, ox = (a.xMin + a.xMax) / 2, oz = (a.zMin + a.zMax) / 2, yx = (a.xMax - a.xMin) / 2, yz = (a.zMax - a.zMin) / 2;
  const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
vec3 gokRenk(vec3 d){ float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0);
  return mix(${V.ufuk}, ${V.tepe}, 1.0 - exp(-h * 3.4)) + ${V.hale} * (pow(g, 8.0) * 0.16 + pow(g, 120.0) * 0.7); }
vec3 sisle(vec3 renk, vec3 p){ vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  return mix(renk, gokRenk(normalize(vec3(v.x, max(v.y, 0.02), v.z))), clamp(1.0 - exp(-max(u - 15.0, 0.0) * ${V.sis} * exp(-max(p.y, 0.0) * 0.006)), 0.0, 1.0)); }`;

  // --- Pist: kapılardan geçen yumuşak eğri. Dokuda her noktanın pist ortasına uzaklığı durur (8 m'ye kadar) ---
  const egri = new THREE.CatmullRomCurve3([{x: 0, z: 0}, ...H.kapilar].map(k => new THREE.Vector3(k.x, 0, k.z)), false, 'centripetal'), uzun = egri.getLength(), nok = egri.getSpacedPoints(Math.ceil(uzun / 1.5));
  const BOY = 2 * Math.max(yx, yz) + 24, N = 640, uz = new Float32Array(N * N).fill(8), veri = new Uint8Array(N * N * 4), pk = (v, o) => ((v - o) / BOY + 0.5) * N;
  for (let s = 0; s + 1 < nok.length; s++) {
    const p = nok[s], q = nok[s + 1], dx = q.x - p.x, dz = q.z - p.z, u2 = dx * dx + dz * dz || 1;
    for (let j = Math.max(0, Math.floor(pk(Math.min(p.z, q.z) - 8, oz))); j <= Math.min(N - 1, pk(Math.max(p.z, q.z) + 8, oz)); j++) for (let i = Math.max(0, Math.floor(pk(Math.min(p.x, q.x) - 8, ox))); i <= Math.min(N - 1, pk(Math.max(p.x, q.x) + 8, ox)); i++) {
      const X = ((i + 0.5) / N - 0.5) * BOY + ox, Z = ((j + 0.5) / N - 0.5) * BOY + oz, t = Math.min(1, Math.max(0, ((X - p.x) * dx + (Z - p.z) * dz) / u2)), d = Math.hypot(X - p.x - dx * t, Z - p.z - dz * t);
      if (d < uz[j * N + i]) uz[j * N + i] = d;
    }
  }
  for (let i = 0; i < N * N; i++) { veri[i * 4] = uz[i] / 8 * 255; veri[i * 4 + 3] = 255; }
  const pistD = new THREE.DataTexture(veri, N, N, THREE.RGBAFormat); pistD.magFilter = pistD.minFilter = THREE.LinearFilter; pistD.needsUpdate = true;
  const pistU = (x, z) => { const i = Math.floor(pk(x, ox)), j = Math.floor(pk(z, oz)); return i < 0 || j < 0 || i >= N || j >= N ? 8 : uz[j * N + i]; };

  const gur = gurultuDokusu(), yap = yaprakKumesi(), pano = panoDokusu(), dokular = [gur, yap, pano, pistD];
  const ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uT: {value: 0}, uPist: {value: pistD}}, yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL});
  const PIST = `uniform sampler2D uPist; float pistU(vec2 w){ vec2 u = (w - vec2(${ox.toFixed(1)}, ${oz.toFixed(1)})) / ${BOY.toFixed(1)} + 0.5; return abs(u.x - 0.5) > 0.498 || abs(u.y - 0.5) > 0.498 ? 8.0 : texture2D(uPist, u).r * 8.0; }`;

  grup.add(gokYap(ortak, GLSL, `
    ${gece ? 'vec3 h3 = floor(d * 170.0); float yl = fract(sin(dot(h3, vec3(12.9, 78.2, 37.7))) * 43758.5); c += vec3(0.8, 0.88, 1.0) * step(0.996, yl) * smoothstep(0.55, 0.05, length(fract(d * 170.0) - 0.5)) * smoothstep(0.05, 0.3, d.y);' : ''}
    if (d.y > 0.0) { vec2 k = d.xz / (d.y + 0.15) * 0.10 + uT * 0.0008; float n = texture2D(uGurultu, k).r * 0.58 + texture2D(uGurultu, k * 2.8).g * 0.28 + texture2D(uGurultu, k * 7.5).b * 0.14, t = clamp(0.6 + (n - texture2D(uGurultu, k + uGunes.xz * 0.03).r) * 4.0, 0.0, 1.0);
      c = mix(c, ${V.bulut}, smoothstep(0.50, 0.70, n) * 0.88 * smoothstep(0.01, 0.16, d.y)); }
    ${gece ? '' : 'c += vec3(1.0, 0.85, 0.6) * smoothstep(0.99935, 0.99965, dot(d, uGunes)) * 8.0;'}`));

  // --- Zemin: biçilmiş çim, asfalt pist, kırmızı beyaz kenar taşı ---
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), yama(new THREE.MeshStandardMaterial({roughness: 0.92, envMapIntensity: 0.8}), {
    parcaBas: PIST + 'float yerY(vec2 w){ return texture2D(uGurultu, w * 1.1).b * 0.02 + texture2D(uGurultu, w * 0.37).b * 0.03; }',
    renk: `
      vec2 w = vDunya.xz; float uzak = length(vDunya - cameraPosition), px = max(fwidth(w.x), fwidth(w.y)) + 1e-3, d = pistU(w);
      float n1 = texture2D(uGurultu, w * 0.015).r, n2 = texture2D(uGurultu, w * 0.10).g, n3 = texture2D(uGurultu, w * 0.9).b;
      vec2 ic = abs(w - vec2(${ox.toFixed(1)}, ${oz.toFixed(1)})) - vec2(${yx.toFixed(1)}, ${yz.toFixed(1)}); float saha = 1.0 - smoothstep(1.0, 1.0 + px, max(ic.x, ic.y));
      float bic = smoothstep(-0.2 - px * 0.3, 0.2 + px * 0.3, sin((w.x * 0.8 + w.y * 0.6) * 0.75));                                    // biçme şeritleri
      vec3 cim = mix(vec3(0.060, 0.120, 0.022), vec3(0.105, 0.180, 0.034), mix(n2, bic, 0.55 * saha)) * (0.62 + 0.65 * n3) * (0.85 + 0.3 * n1);
      cim = mix(cim, vec3(0.17, 0.155, 0.055) * (0.6 + 0.6 * n3), smoothstep(0.58, 0.74, n1 * 0.6 + n2 * 0.4) * 0.6);
      float yol = 1.0 - smoothstep(2.5 - px, 2.5 + px, d), tasi = smoothstep(2.5 - px, 2.5 + px, d) * (1.0 - smoothstep(2.95 - px, 2.95 + px, d));
      vec3 asf = vec3(0.078, 0.078, 0.082) * (0.6 + 0.5 * n3 + 0.3 * n2); asf *= 1.0 - 0.30 * smoothstep(0.9, 0.2, abs(d - 0.9)) * smoothstep(0.35, 0.6, n2);           // lastik izi
      asf = mix(asf, vec3(0.62), smoothstep(0.07 + px, 0.07, abs(d - 2.25)) * 0.75);
      vec3 ks = mix(vec3(0.56, 0.045, 0.03), vec3(0.66), smoothstep(-0.1 - px, 0.1 + px, sin((w.x - w.y) * 2.2))) * (0.75 + 0.4 * n3);
      diffuseColor.rgb = mix(mix(cim, asf, yol), ks, tasi);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60), saha * smoothstep(0.10 + px, 0.10, abs(max(ic.x, ic.y) + 0.6)) * 0.6 * (1.0 - yol));                      // saha çizgisi`,
    puruz: 'roughnessFactor = mix(0.95, 0.62, max(yol, tasi));',
    normal: `{ float h0 = yerY(w), ince = (1.0 - smoothstep(8.0, 55.0, uzak)) * (1.0 - 0.7 * yol); normal = normalize((viewMatrix * vec4(normalize(vec3((h0 - yerY(w + vec2(0.03, 0.0))) / 0.03 * ince, 1.0, (h0 - yerY(w + vec2(0.0, 0.03))) / 0.03 * ince)), 0.0)).xyz); }`,
    isik: gece ? 'outgoingLight *= mix(0.16, 1.0, smoothstep(45.0, -10.0, max(ic.x, ic.y)));' : '',
  }));
  yer.receiveShadow = true; yer.renderOrder = 2;
  grup.add(yer);

  // --- Çim: kameranın önünde dolaşan yama (manzara.js'teki gibi), pistte bitmez ---
  {
    const g = new THREE.InstancedBufferGeometry(), t = new Float32Array(A.cim * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.55, 0, 0.32, 0.55, 0, 0, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(5).fill([0, 1, 0]).flat(), 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    for (let i = 0; i < t.length; i++) t[i] = r();
    g.setAttribute('yer', new THREE.InstancedBufferAttribute(t, 4)); g.instanceCount = A.cim;
    const m = new THREE.Mesh(g, yama(new THREE.MeshStandardMaterial({roughness: 0.8, side: THREE.DoubleSide}), {
      koseBas: 'attribute vec4 yer; varying float vB; varying float vS;' + PIST,
      kose: `const float B = 30.0; vec2 on = -vec2(viewMatrix[0][2], viewMatrix[2][2]); on /= max(length(on), 1e-3); vec2 mrk = cameraPosition.xz + on * B * 0.42, xz = mrk + mod(yer.xy * B - mrk + B * 0.5, B) - B * 0.5;
        float boy = (0.06 + yer.w * yer.w * 0.15) * (1.0 - smoothstep(0.32, 0.5, distance(xz, mrk) / B)) * smoothstep(2.95, 3.3, pistU(xz)) * step(1.4, length(xz)), a = yer.z * 6.283, es = sin(uT * 1.8 + xz.x * 0.4 + xz.y * 0.5) * 0.5 + 0.3;
        transformed = vec3(xz.x + position.x * 0.022 * cos(a) + (cos(a * 3.0) * 0.4 + es * 0.5) * position.y * position.y * boy, position.y * boy, xz.y + position.x * 0.022 * sin(a) + sin(a * 3.0) * 0.4 * position.y * position.y * boy); vB = position.y; vS = fract(yer.w * 7.31);`,
      parcaBas: 'varying float vB; varying float vS;', renk: 'diffuseColor.rgb = mix(vec3(0.040, 0.080, 0.014), mix(vec3(0.12, 0.215, 0.035), vec3(0.20, 0.23, 0.06), vS), vB);',
      normal: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);', isik: 'outgoingLight += diffuseColor.rgb * vec3(1.4, 1.2, 0.5) * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 3.0) * vB;',
    }));
    m.receiveShadow = true; m.frustumCulled = false;
    grup.add(m);
  }

  // --- Pist okları ve koniler ---
  {
    const ok = [], koni = [], t = new THREE.Vector3(), p = new THREE.Vector3();
    for (let u = 3; u < uzun - 1; u += 4) {
      egri.getPointAt(u / uzun, p); egri.getTangentAt(u / uzun, t); ok.push([p.x, 0.02, p.z, Math.atan2(-t.x, -t.z)]);
      for (const s of [-1, 1]) { const x = p.x - t.z * 3.35 * s, z = p.z + t.x * 3.35 * s; if (pistU(x, z) > 3.1 && Math.hypot(x, z) > 3) koni.push([x, 0, z, r() * 6]); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.8, 0, 0.5, 0, 0, -0.2, 0, 0, -0.65, -0.8, 0, 0.5, 0, 0, -0.65, -0.8, 0, 0.05, 0.8, 0, 0.5, 0, 0, -0.65, 0, 0, -0.2, 0.8, 0, 0.5, 0.8, 0, 0.05, 0, 0, -0.65], 3)); g.computeVertexNormals();
    serp(grup, g, yama(new THREE.MeshStandardMaterial({color: 0xe9e4d6, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), {normal: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);', isik: gece ? 'outgoingLight += vec3(0.02, 0.35, 0.55) * pow(0.5 + 0.5 * sin(uT * 4.0 + (vDunya.x + vDunya.z) * 0.3), 4.0);' : ''}), ok);
    serp(grup, birlestir([[kutu(0.3, 0.03, 0.3, 0, 0.015, 0), 0xd8480e], [new THREE.CylinderGeometry(0.085, 0.12, 0.13, 14).translate(0, 0.09, 0), 0xe8520f], [new THREE.CylinderGeometry(0.057, 0.085, 0.09, 14).translate(0, 0.2, 0), 0xf4f0e6], [new THREE.CylinderGeometry(0.025, 0.057, 0.1, 14).translate(0, 0.295, 0), 0xe8520f]]), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.6})), koni, {gol: true});
  }

  // --- Çevre: panolar, bayraklar, tribünler, ışık direkleri. Hepsi uçuş alanının en az 2 m dışında ---
  const kenar = (aralik, dis) => {                                     // sahanın çevresini dolaş: [x, z, içeri bakan yön]
    const l = [], X = yx + dis, Z = yz + dis;
    for (let x = -X + aralik / 2; x < X; x += aralik) l.push([ox + x, oz - Z, 0], [ox + x, oz + Z, Math.PI]);
    for (let z = -Z + aralik / 2; z < Z; z += aralik) l.push([ox - X, oz + z, Math.PI / 2], [ox + X, oz + z, -Math.PI / 2]);
    return l;
  };
  {
    const pl = kenar(8.4, 3), pg = new THREE.PlaneGeometry(8, 1.1).translate(0, 0.62, 0);
    pg.setAttribute('no', new THREE.InstancedBufferAttribute(new Float32Array(pl.map((_, i) => (i >> 1) % 4)), 1));
    serp(grup, pg, yama(new THREE.MeshStandardMaterial({roughness: 0.55, side: THREE.DoubleSide}), {ek: {uPano: {value: pano}}, koseBas: 'attribute float no; varying vec2 vK;', kose: 'vK = vec2(uv.x, 1.0 - (no + 1.0 - uv.y) * 0.25);', parcaBas: 'varying vec2 vK; uniform sampler2D uPano;',
      renk: 'diffuseColor.rgb = gl_FrontFacing ? texture2D(uPano, vK).rgb : vec3(0.12);', isik: gece ? 'outgoingLight += diffuseColor.rgb * 0.9;' : ''}), pl.map(([x, z, y]) => [x, 0, z, y]));
    const bl = kenar(14, 4.5), renk = [0xd8331c, 0xf0b51c, 0x1f78b8, 0x2a8f5e, 0xf2efe6];
    const bg = new THREE.PlaneGeometry(1.1, 3.6, 5, 10).translate(0.6, 3.1, 0);
    serp(grup, bg, yama(new THREE.MeshStandardMaterial({roughness: 0.8, side: THREE.DoubleSide}), {
      kose: 'float bx = position.x; transformed.z += sin(uT * 4.0 - bx * 3.5 + position.y * 0.8 + instanceMatrix[3].x) * 0.20 * bx; transformed.x *= 0.72 + 0.28 * smoothstep(5.0, 3.2, position.y);', koseBas: '',
      renk: 'diffuseColor.rgb *= 0.8 + 0.25 * step(0.5, fract(vDunya.y * 0.55));', isik: 'outgoingLight += diffuseColor.rgb * 0.10;'}), bl.map(([x, z, y], i) => [x, 0, z, y, 1, renk[i % 5]]));
    serp(grup, new THREE.CylinderGeometry(0.03, 0.04, 5.1, 6).translate(0, 2.55, 0), yama(new THREE.MeshStandardMaterial({color: 0xb8bcc0, roughness: 0.4})), bl.map(([x, z]) => [x, 0, z]));

    // Tribün: 9 basamak, çatı; seyirciler basamaklarda
    const TL = 34, pr = [], koltuk = [];
    for (let i = 0; i < 9; i++) pr.push([kutu(TL, 0.5 + i * 0.5, 0.95, 0, (0.5 + i * 0.5) / 2 + 0.6, -i * 0.95), i % 2 ? 0x8d9196 : 0x7d8187]);
    pr.push([kutu(TL, 0.9, 0.12, 0, 0.9, 0.6), 0x2b5f8a], [kutu(TL + 2, 0.18, 10.5, 0, 9.2, -4.2).rotateX(0.05), 0xe4e6e8], [kutu(TL + 2, 0.5, 0.15, 0, 9.0, 1.0), 0xc8381e], [kutu(TL, 8, 0.2, 0, 4.6, -8.6), 0x5d646b]);
    for (let x = -TL / 2; x <= TL / 2; x += TL / 4) pr.push([kutu(0.22, 9, 0.22, x, 4.5, -8.3), 0x4a4f55]);
    const yer4 = [[ox, oz - yz - 9, 0], [ox - yx - 9, oz, Math.PI / 2], [ox + yx + 9, oz, -Math.PI / 2], [ox, oz + yz + 9, Math.PI]];
    if (yx > 80) yer4.push(...[-1, 1].flatMap(s => [[ox + s * 48, oz - yz - 9, 0], [ox - yx - 9, oz + s * 48, Math.PI / 2], [ox + yx + 9, oz + s * 48, -Math.PI / 2]]));
    serp(grup, birlestir(pr), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.8}), {renk: 'diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.0, 3.0, vDunya.y);'}), yer4.map(([x, z, y]) => [x, 0, z, y]));
    const giysi = [0xc4371f, 0xe9b93a, 0x2c6da0, 0xf0ece2, 0x2f8f63, 0x23262b, 0x8a4f9a, 0xe07b2a];
    for (let i = 0; i < A.seyirci; i++) {
      const [x, z, y] = yer4[i % yer4.length], s = Math.floor(r() * 9), u = Math.round((r() - 0.5) * (TL - 1) / 0.62) * 0.62, w = -s * 0.95, c = Math.cos(y), sn = Math.sin(y);
      koltuk.push([x + u * c + w * sn, 1.1 + s * 0.5, z - u * sn + w * c, y, 0.9 + r() * 0.2, giysi[Math.floor(r() * 8)]]);
    }
    serp(grup, birlestir([[new THREE.CapsuleGeometry(0.2, 0.42, 3, 7).translate(0, 0.42, 0), 0xffffff], [new THREE.SphereGeometry(0.125, 8, 6).translate(0, 0.98, 0), 0xc99a78], [kutu(0.09, 0.42, 0.09, -0.25, 0.8, 0.05), 0xffffff], [kutu(0.09, 0.42, 0.09, 0.25, 0.8, 0.05), 0xffffff]]),
      yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.9}), {kose: 'float sf = instanceMatrix[3].x * 7.0 + instanceMatrix[3].z * 5.0; transformed.y += max(0.0, sin(uT * (3.0 + fract(sf) * 2.0) + sf)) * 0.14;'}), koltuk);

    // Işık direkleri
    const dl = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [ox + s * (yx + 8), 0, oz + t * (yz + 8), Math.atan2(-s, -t)]), kp = [[kutu(0.45, 24, 0.45, 0, 12, 0), 0x6a7077], [kutu(5.2, 2.8, 0.25, 0, 24.5, 0.1), 0x3a3f45]];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) kp.push([new THREE.CylinderGeometry(0.34, 0.34, 0.12, 14).rotateX(Math.PI / 2).translate(-2.1 + i * 0.84, 23.6 + j * 0.88, 0.3), 0xffffff]);
    serp(grup, birlestir(kp), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.5}), {isik: gece ? 'if (vColor.g > 0.9) outgoingLight = vec3(3.4, 3.8, 4.4);' : ''}), dl);
    if (gece) {
      const g = levha(); g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(dl.flatMap(k => [k[0], 24.5, k[2]])), 3)); g.instanceCount = 4;
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        vertexShader: 'attribute vec3 t; varying vec2 k; void main(){ k = position.xy; vec4 v = viewMatrix * vec4(t, 1.0); v.xy += position.xy * 15.0; v.z += 1.0; gl_Position = projectionMatrix * v; }',
        fragmentShader: `varying vec2 k; void main(){ float d = max(1.0 - length(k), 0.0); gl_FragColor = vec4(vec3(0.75, 0.86, 1.0) * (d * d * d * 0.22 + pow(d, 12.0) * 0.5), 1.0);${SON}}`}));
      m.frustumCulled = false; m.renderOrder = 6; grup.add(m);
    }
  }

  // --- Ağaçlar, tepeler, kuşlar ---
  {
    const l = [], R0 = Math.max(yx, yz) + 34;
    for (let d = 0; d < A.agac * 20 && l.length < A.agac; d++) {
      const k = r() * 6.283, u = R0 + r() ** 1.5 * 170, x = ox + Math.cos(k) * u * 1.15, z = oz + Math.sin(k) * u * 1.15, t = 0.75 + r() * 0.4;
      if (fbm(x * 0.02 + 3, z * 0.02) > 0.44) l.push([x, 0, z, r() * 6.28, 0.8 + r() * 0.8, r() < 0.12 ? [1.4 * t, 1.0 * t, 0.45 * t] : [0.8 * t, t, 0.7 * t]]);
    }
    const kis = gece ? 'outgoingLight *= 0.12;' : '';
    serp(grup, new THREE.CylinderGeometry(0.16, 0.28, 4, 7).translate(0, 2, 0), yama(new THREE.MeshStandardMaterial({color: 0x55402e, roughness: 0.95}), {isik: kis}), l.map(k => k.slice(0, 5)));
    serp(grup, tac(A.kart, 2.7, 2.6, 1.7, r).translate(0, 5.4, 0), yaprakMalz(yama, yap, {arka: gece ? 0 : 0.5, isik: kis, renk: `diffuseColor.rgb *= 0.45 + 0.6 * smoothstep(2.5, 8.0, vDunya.y);`}), l);
    const tepe = (k, b, f, o) => b * (0.35 + 0.95 * fbm(Math.sin(k) * f + o, Math.cos(k) * f + o));
    grup.add(sirt(ortak, GLSL, {R: 520, x: ox, z: oz, renk: V.dag, boy: k => tepe(k, 52, 3.5, 5)}), sirt(ortak, GLSL, {R: 1100, x: ox, z: oz, renk: V.dag, boy: k => tepe(k, 210, 5, 11)}));
    if (!gece) grup.add(kuslar(ortak, GLSL, {sayi: 9, merkez: [ox, 26, oz - 20], R: 44, boy: 0.8, r}));
  }

  const cevre = cevreYap(cizici, grup, {yon: GUNES, renk: V.renk, guc: V.guc * 0.7, hemi: V.hemi, goz: [0, 4, 0]});
  return {
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: V.renk, gunesGuc: V.guc, gokGuc: V.gok, golge: A.golge, pozlama: V.poz,
    parlama: gece ? {esik: [1.6, 5], guc: 0.02, isin: 0} : {esik: [1.8, 5], guc: 0.03, isin: 0.2},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m, {isik: 'outgoingLight = min(outgoingLight, vec3(1.5));'}); }, kapi: kapiParla(gece ? 0.8 : 0.35), bosalt: bosaltYap(grup, dokular, cevre),
  };
}
