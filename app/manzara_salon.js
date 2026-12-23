// Kapalı salon: depo. Raflar uçuş alanının hemen dışında durur: ön yüzleri çarpılan duvardır.
// Makasların altı çarpılan tavandır (5 m), çatı daha yukarıda. Yer cilalı beton: lambaların yansıması
// yansıyan ışının tavanla kesiştiği yerden hesaplanır, sahne ikinci kez çizilmez.
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';
import {SON, bosaltYap, cevreYap, kapiParla, kutu, serp, zerre} from './manzara_arac.js';

const AYAR = {orta: {zerre: 70, golge: 1024}, yuksek: {zerre: 220, golge: 2048}};
const YON = new THREE.Vector3(0.16, 0.96, 0.10).normalize(), LY = 5.75, CATI = 6.6, RAF = 1.5;
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
vec3 gokRenk(vec3 d){ return vec3(0.10, 0.105, 0.11); }
vec3 sisle(vec3 renk, vec3 p){ return mix(renk, vec3(0.20, 0.20, 0.195), 1.0 - exp(-max(length(p - cameraPosition) - 4.0, 0.0) * 0.006)); }
// Lambalar: 6 m arayla iki sıra, 0,35 x 2,4 m
float lamba(vec2 p, float b){ vec2 q = vec2(abs(p.x) - 4.5, mod(p.y + 2.0 + 3.0, 6.0) - 3.0); q = abs(q) - vec2(0.17, 1.2); return smoothstep(b, -b, max(q.x, q.y)); }
float havuz(vec3 p){ vec2 q = vec2(abs(p.x) - 4.5, mod(p.z + 5.0, 6.0) - 3.0); float h = ${LY.toFixed(2)} - p.y; return h * h / (h * h + q.x * q.x * 0.8 + q.y * q.y * 0.35); }`;
const SERIT = 'float seritDes(vec2 q){ float w = fwidth(q.x + q.y) * 1.5 + 0.01, f = abs(fract((q.x + q.y) * 1.6) - 0.5); return smoothstep(0.25 - w, 0.25 + w, f); }';

export function salonKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), r = tohumlu(88), gur = gurultuDokusu(), a = H.alan;
  const ortak = {uGunes: {value: YON}, uGurultu: {value: gur}, uT: {value: 0}}, yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL});
  const X = a.xMax, z0 = a.zMin, z1 = a.zMax, L = z1 - z0, oz = (z0 + z1) / 2, D = X + RAF;
  const isikli = 'outgoingLight *= 0.55 + 0.65 * havuz(vDunya);';

  // --- Yer ---
  const n = H.engeller.length;
  const kutuU = {uK: {value: H.engeller.map(e => new THREE.Vector4(e.x, e.z, e.en / 2, e.derin / 2))}, uKY: {value: H.engeller.map(e => e.y)}};
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(2 * D, L).rotateX(-Math.PI / 2).translate(0, 0, oz), yama(new THREE.MeshStandardMaterial({roughness: 0.4, envMapIntensity: 0.6}), {
    ek: kutuU, parcaBas: `uniform vec4 uK[${n}]; uniform float uKY[${n}]; ${SERIT}`,
    renk: `
      vec2 w = vDunya.xz; float n1 = texture2D(uGurultu, w * 0.05).r, n2 = texture2D(uGurultu, w * 0.3).g, n3 = texture2D(uGurultu, w * 1.7).a, px = fwidth(w.x) + fwidth(w.y) + 1e-3;
      vec3 bt = vec3(0.225, 0.225, 0.215) * (0.62 + 0.45 * n1 + 0.25 * n2 + 0.14 * n3);
      vec2 dz = abs(fract(w / 6.0 + 0.5) - 0.5) * 6.0; bt *= 0.45 + 0.55 * smoothstep(0.012, 0.03 + px, min(dz.x, dz.y));              // beton derzleri
      float lek = smoothstep(0.62, 0.75, texture2D(uGurultu, w * 0.11 + 0.4).g); bt *= 1.0 - 0.35 * lek;                            // yağ lekesi
      float d = 9.0; for (int i = 0; i < ${n}; i++) if (uKY[i] < 0.5) d = min(d, length(max(abs(w - uK[i].xy) - uK[i].zw, 0.0)));
      float kn = min(${X.toFixed(1)} - abs(w.x), min(w.y - (${z0.toFixed(1)}), ${z1.toFixed(1)} - w.y));
      float boya = max(step(0.45, kn) * step(kn, 0.57), step(0.35, d) * step(d, 0.45));                                             // sarı güvenlik çizgileri
      bt = mix(bt, vec3(0.62, 0.40, 0.03) * (0.6 + 0.5 * n2), boya * smoothstep(0.25, 0.42, n2 + 0.12));
      bt = mix(bt, mix(vec3(0.03), vec3(0.62, 0.42, 0.03), seritDes(w)), step(d, 0.35) * 0.85);
      float ao = smoothstep(0.0, 1.1, d) * 0.45 + 0.55; ao *= 0.5 + 0.5 * smoothstep(-0.9, 0.8, kn);
      diffuseColor.rgb = bt * ao;`,
    puruz: 'roughnessFactor = 0.28 + 0.35 * n2 + 0.2 * lek;',
    normal: 'normal = normalize(normal + (viewMatrix * vec4(texture2D(uGurultu, w * 0.35).b - 0.5, 0.0, texture2D(uGurultu, w * 0.35 + 0.5).b - 0.5, 0.0)).xyz * 0.02);',
    isik: `${isikli}
      { vec3 bak = normalize(vDunya - cameraPosition), R = reflect(bak, normalize(vec3((texture2D(uGurultu, w * 0.35).b - 0.5) * 0.03, 1.0, (texture2D(uGurultu, w * 0.35 + 0.5).b - 0.5) * 0.03)));
        float t = ${LY.toFixed(2)} / max(R.y, 0.02), fr = 0.05 + 0.95 * pow(1.0 - max(-bak.y, 0.0), 5.0); vec2 h = w + R.xz * t; bool ort = w.x * h.x < 0.0 && h.y < -6.0 && h.y > -28.0;
        if (!ort && abs(h.x) < ${D.toFixed(1)} && h.y > ${z0.toFixed(1)} && h.y < ${z1.toFixed(1)}) outgoingLight += vec3(1.0, 0.96, 0.88) * lamba(h, 0.10 + t * 0.035 * (0.6 + n2)) * fr * 2.6 * (1.0 - 0.5 * lek); }`,
  }));
  yer.receiveShadow = true;
  grup.add(yer);

  // --- Duvarlar ve çatı: içeri bakan tek yüzlü kutu (dışarıdaki kamerayı kapatmaz) ---
  const kabuk = new THREE.Mesh(new THREE.BoxGeometry(2 * D, CATI, L).translate(0, CATI / 2, oz), yama(new THREE.MeshStandardMaterial({side: THREE.BackSide, roughness: 0.7}), {
    parcaBas: 'float camD;',
    renk: `
      vec3 wn = -normalize(vNd); bool yanX = abs(wn.x) > 0.5; vec2 q = vec2(yanX ? vDunya.z : vDunya.x, vDunya.y); float n2 = texture2D(uGurultu, q * 0.2).g, n3 = texture2D(uGurultu, q * vec2(1.2, 0.15)).b, px = fwidth(q.x) + 1e-3;
      float dalga = mix(0.5 + 0.5 * sin(q.x * 20.0), 0.6, smoothstep(0.05, 0.2, px)); camD = 0.0;
      if (wn.y < -0.5) diffuseColor.rgb = vec3(0.16, 0.165, 0.17) * (0.6 + 0.5 * mix(0.5 + 0.5 * sin(vDunya.z * 14.0), 0.6, smoothstep(0.05, 0.25, fwidth(vDunya.z))));
      else if (wn.y > 0.5) discard;
      else {
        vec3 sac = vec3(0.30, 0.34, 0.36) * (0.55 + 0.5 * dalga) * (0.75 + 0.45 * n3), briket = vec3(0.34, 0.33, 0.31) * (0.65 + 0.5 * n2);
        vec2 bk = vec2(q.x / 0.8 + 0.5 * mod(floor(q.y / 0.4), 2.0), q.y / 0.4); briket *= 0.7 + 0.3 * smoothstep(0.0, 0.05 + px * 2.0, min(fract(bk.x), fract(bk.y) * 0.5));
        diffuseColor.rgb = mix(briket, sac, step(2.4, q.y));
        if (!yanX) {                                              // kısa duvarlar: kepenkli kapılar
          float kx = abs(abs(q.x) - 4.5), ic = step(kx, 1.9) * step(q.y, 3.7), pr = step(kx, 2.08) * step(q.y, 3.88) - ic;
          vec3 kp = vec3(0.12, 0.27, 0.36) * (0.55 + 0.55 * smoothstep(0.0, 0.35, fract(q.y / 0.28))) * (0.75 + 0.4 * n3);
          diffuseColor.rgb = mix(diffuseColor.rgb, kp, ic); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.36, 0.05), pr);
        }
        float cx = abs(fract(q.x / 3.0) - 0.5) * 3.0, sx = abs(fract(q.x / 0.6) - 0.5) * 0.6;
        camD = step(4.7, q.y) * step(q.y, 6.1) * step(cx, 1.3) * smoothstep(0.0, 0.02 + px, 0.28 - sx) * step(0.03, abs(q.y - 5.4));     // tepe pencereleri
      }
      diffuseColor.rgb *= 0.65 + 0.35 * smoothstep(0.0, 1.5, vDunya.y);`,
    isik: `${isikli} outgoingLight = mix(outgoingLight, mix(vec3(0.75, 0.95, 1.20), vec3(1.25, 1.2, 1.1), smoothstep(4.7, 6.1, vDunya.y)) * 1.3, camD);`,
  }));
  kabuk.receiveShadow = true;
  grup.add(kabuk);

  // --- Çatı makasları ve lambalar ---
  {
    const c = 0x9aa0a4, pr = [], TB = 5.06;
    for (let z = z0 + 2; z < z1; z += 4) {
      pr.push([kutu(2 * D, 0.1, 0.12, 0, TB, z), c], [kutu(2 * D, 0.1, 0.12, 0, 6.2, z), c]);
      for (let k = -7; k < 7; k++) { const g = kutu(0.05, 1.55, 0.05).rotateZ(k % 2 ? 0.72 : -0.72).translate((k + 0.5) * 1.5, 5.63, z); pr.push([g, c]); }
    }
    for (const x of [-4.5, 4.5]) pr.push([kutu(0.09, 0.09, L, x, 6.0, oz), c]);
    pr.push([new THREE.CylinderGeometry(0.28, 0.28, L, 16, 1, true).rotateX(Math.PI / 2).translate(-7.6, 5.75, oz), 0xc2c6c8], [new THREE.CylinderGeometry(0.05, 0.05, L, 8, 1, true).rotateX(Math.PI / 2).translate(1.2, 5.3, oz), 0xa8231a]);
    grup.add(new THREE.Mesh(birlestir(pr), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.55, metalness: 0.2}))));
    const l = [];
    for (let z = Math.ceil((z0 + 2) / 6) * 6 - 2; z < z1; z += 6) for (const x of [-4.5, 4.5]) l.push([x, LY, z]);
    serp(grup, birlestir([[kutu(0.44, 0.12, 2.5, 0, 0.07, 0), 0x3a3d40], [kutu(0.34, 0.04, 2.4), 0xffffff]]), yama(new THREE.MeshStandardMaterial({vertexColors: true}), {isik: 'if (vColor.g > 0.9) outgoingLight = vec3(3.0, 2.85, 2.6);'}), l, {al: false});
    const h = new THREE.PlaneGeometry(1, 1);
    serp(grup, h, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 k; void main(){ k = position.xy * 2.0; vec4 v = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0); v.xy += position.xy * vec2(3.4, 2.2); gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec2 k; void main(){ float d = max(1.0 - length(k), 0.0); gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * d * d * 0.09, 1.0);${SON}}`}), l, {al: false}).renderOrder = 6;
  }

  // --- Engeller: ayırıcı duvar, direkler, kiriş (çarpışma kutularıyla aynı ölçü) ---
  for (const e of H.engeller) {
    const tur = e.y > 0 ? 2 : e.derin > 5 ? 0 : 1;
    const m = new THREE.Mesh(new THREE.BoxGeometry(e.en, e.boy, e.derin).translate(e.x, e.y + e.boy / 2, e.z), yama(new THREE.MeshStandardMaterial({roughness: 0.75}), {
      parcaBas: SERIT + 'float yaziDes(vec2 q){ return 0.0; }',
      renk: `
        vec3 wn = normalize(vNd); vec2 q = abs(wn.x) > 0.5 ? vDunya.zy : abs(wn.y) > 0.5 ? vDunya.xz : vDunya.xy; float n2 = texture2D(uGurultu, q * 0.23).g, n3 = texture2D(uGurultu, q * 1.4).b, px = fwidth(q.x) + fwidth(q.y) + 1e-3;
        vec3 bt = vec3(0.36, 0.355, 0.34) * (0.55 + 0.5 * n2 + 0.2 * n3), sr = mix(vec3(0.025), vec3(0.66, 0.44, 0.03), seritDes(q)) * (0.7 + 0.4 * n2);
        ${tur === 2 ? 'diffuseColor.rgb = sr;' : tur === 1 ? 'diffuseColor.rgb = mix(bt, sr, step(0.25, q.y) * step(q.y, 1.7));' : `
        vec2 pn = vec2(fract(q.x / 2.75) * 2.75, q.y); float dz = min(min(pn.x, 2.75 - pn.x), abs(q.y - 2.5)); bt *= 0.5 + 0.5 * smoothstep(0.01, 0.03 + px, dz);        // kalıp izleri
        vec2 dl = vec2(abs(pn.x - 1.375) - 0.8, abs(abs(q.y - 2.5) - 1.25) - 0.7); bt *= 0.55 + 0.45 * smoothstep(0.03, 0.05 + px, length(dl));
        vec3 bant = vec3(0.05, 0.25, 0.36) * (0.75 + 0.4 * n2); bt = mix(bt, bant, step(1.0, q.y) * step(q.y, 1.9)); bt = mix(bt, vec3(0.75), step(1.9, q.y) * step(q.y, 1.97));
        float yn = vDunya.x > 0.0 ? 1.0 : -1.0, cx = fract(q.x / 2.75) * 2.75 - 1.375, cy = abs(q.y - 1.45); bt = mix(bt, vec3(0.80), step(cy, 0.28) * step(abs(cx - yn * cy) , 0.13));       // tur yönünde oklar
        diffuseColor.rgb = mix(bt, sr, step(q.y, 0.28));`}
        diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.0, 1.2, vDunya.y);`,
      normal: 'normal = kabart(normal, -vViewPosition, n3 * 0.006);', isik: isikli,
    }));
    m.castShadow = m.receiveShadow = true;
    grup.add(m);
  }

  // --- Raflar ve üstündeki koliler: |x| 9 ile 10,5 arası ---
  {
    const kat = [0.12, 1.75, 3.35], mavi = 0x1d4f86, tur = 0xd0581a, pr = [], koli = [], palet = [], varil = [];
    for (const s of [-1, 1]) {
      for (let z = z0 + 0.5; z <= z1 - 0.3; z += 2.75) {
        for (const x of [X + 0.06, D - 0.12]) pr.push([kutu(0.09, 4.9, 0.09, s * x, 2.45, z), mavi]);
        for (let k = 0; k < 5; k++) pr.push([kutu(1.45, 0.04, 0.04).rotateZ(k % 2 ? 0.55 : -0.55).translate(s * (X + 0.72), 0.6 + k * 0.95, z), mavi]);
      }
      for (const y of kat) { for (const x of [X + 0.06, D - 0.12]) pr.push([kutu(0.06, 0.13, L - 0.8, s * x, y, oz - 0.1), tur]); pr.push([kutu(1.3, 0.03, L - 0.8, s * (X + 0.72), y + 0.07, oz - 0.1), 0x6d7276]); }
      for (const y of kat) for (let z = z0 + 1.2; z < z1 - 1; z += 1.375) {
        const t = r(), sx = s * (X + 0.74), yy = y + 0.09;
        if (t < 0.12) continue;
        palet.push([sx, yy, z]);
        if (t < 0.26) { varil.push([sx, yy + 0.13, z - 0.3, 0, 1, [0x1f5f8a, 0xb0301c, 0x3c6b3a][Math.floor(r() * 3)]], [sx, yy + 0.13, z + 0.3, 0, 1, 0x1f5f8a]); continue; }
        const kc = r() < 0.5 ? 1 : 2, h = 0.45 + r() * 0.2, ton = 0.75 + r() * 0.35;
        for (let i = 0; i < kc; i++) for (const dz of [-0.29, 0.29]) if (r() < 0.92) koli.push([sx + (r() - 0.5) * 0.1, yy + 0.13 + i * h, z + dz, (r() - 0.5) * 0.12, 1, r() < 0.12 ? [0.75, 0.75, 0.72] : [0.46 * ton, 0.29 * ton, 0.15 * ton], h]);
      }
    }
    const raf = new THREE.Mesh(birlestir(pr), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.45, metalness: 0.1}), {isik: isikli})); raf.castShadow = raf.receiveShadow = true; grup.add(raf);
    const derin = 'diffuseColor.rgb *= 0.35 + 0.65 * smoothstep(' + D.toFixed(1) + ', ' + X.toFixed(1) + ', abs(vDunya.x));';               // rafın dibi karanlık
    serp(grup, kutu(1.0, 1, 0.54, 0, 0.5, 0), yama(new THREE.MeshStandardMaterial({roughness: 0.9}), {koseBas: 'varying vec3 vK;', kose: 'vK = position;', parcaBas: 'varying vec3 vK;',
      renk: `float kn3 = texture2D(uGurultu, vDunya.zy * 0.9).b; diffuseColor.rgb *= 0.75 + 0.45 * kn3; float bnt = step(abs(vK.z), 0.035); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.05, bnt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72), step(abs(vK.z - 0.13), 0.075) * step(abs(vK.y - 0.35), 0.13)); ${derin}`, isik: isikli}), koli);
    const pp = []; for (let i = 0; i < 4; i++) pp.push([kutu(1.1, 0.03, 0.2, 0, 0.11, -0.42 + i * 0.28), 0x9a7448]); for (const z of [-0.45, 0, 0.45]) pp.push([kutu(1.1, 0.09, 0.08, 0, 0.05, z), 0x7d5c37]);
    serp(grup, birlestir(pp), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.95}), {renk: derin, isik: isikli}), palet);
    const vr = [[new THREE.CylinderGeometry(0.27, 0.27, 0.82, 20).translate(0, 0.41, 0), 0xffffff]]; for (const y of [0.02, 0.28, 0.55, 0.81]) vr.push([new THREE.CylinderGeometry(0.285, 0.285, 0.035, 20).translate(0, y, 0), 0xcccccc]);
    serp(grup, birlestir(vr), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.4}), {renk: derin, isik: isikli}), varil);
  }
  grup.add(zerre(ortak, A.zerre, {renk: 'vec3(1.0, 0.97, 0.90)', guc: 0.35, tavan: 5, r}));

  const cevre = cevreYap(cizici, grup, {yon: YON, renk: 0xffffff, guc: 2, hemi: [0xffffff, 0x77736a, 1.4], goz: [4.5, 2.2, -14], uzak: 120});
  return {
    grup, cevre: cevre.texture, gunesYon: YON, gunesRenk: 0xfff4e2, gunesGuc: 2.4, gokGuc: 1.5, golge: A.golge, pozlama: 1.05,
    parlama: {esik: [1.7, 5], guc: 0.014, isin: 0},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m, {isik: 'outgoingLight = min(outgoingLight, vec3(1.5));'}); }, kapi: kapiParla(0.4), bosalt: bosaltYap(grup, [gur], cevre),
  };
}
