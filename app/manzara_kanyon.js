// Kanyon: kızıl kaya katmanları, dipte nehir, rüzgârda uçuşan toz. Her şey hesaplanır (manzara.js gibi).
// Kaya yüzeyi ucus.js'teki çarpışma kutularının dış çizgisinden çıkarılır: girinti kayanın İÇİNE doğrudur,
// yani görünen kaya kutudan dışarı taşmaz. 14 m tavanın üstünde kaya basamak basamak geri çekilir.
// Vadinin gölgesi önceden hesaplanır (ışık sabit): gölge haritası bu kadar geniş alanı kaplayamaz.
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';

const AYAR = {
  orta:   {adim: 1.4, yuz: 11, ust: 22, ot: 260, tas: 160, toz: 260,  bulut: 5,  tepe: 9,  golge: 1024},
  yuksek: {adim: 0.7, yuz: 20, ust: 40, ot: 800, tas: 420, toz: 900, bulut: 10, tepe: 16, golge: 2048},
};
const GUNES = new THREE.Vector3(0.38, 0.66, -0.65).normalize();
const yumusak = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const kafes = (() => { const r = tohumlu(17), d = new Float32Array(65536); for (let i = 0; i < 65536; i++) d[i] = r(); return d; })();
function gurultu(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const k = (a, b) => kafes[((b & 255) << 8) | (a & 255)];
  return (k(xi, zi) * (1 - u) + k(xi + 1, zi) * u) * (1 - v) + (k(xi, zi + 1) * (1 - u) + k(xi + 1, zi + 1) * u) * v;
}
const fbm = (x, z) => gurultu(x, z) * 0.55 + gurultu(x * 2.1 + 9, z * 2.1 + 4) * 0.28 + gurultu(x * 4.3 + 2, z * 4.3 + 7) * 0.17;

const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
vec3 gokRenk(vec3 d){
  float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0);
  vec3 c = mix(vec3(0.95, 0.68, 0.45), vec3(0.32, 0.50, 0.76), smoothstep(0.0, 0.22, h));
  c = mix(c, vec3(0.055, 0.17, 0.46), 1.0 - exp(-max(h - 0.08, 0.0) * 2.6));
  return c + vec3(1.0, 0.72, 0.42) * (pow(g, 10.0) * 0.14 + pow(g, 160.0) * 0.8);
}
vec3 sisle(vec3 renk, vec3 p){
  vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  float f = 1.0 - exp(-max(u - 8.0, 0.0) * 0.0026 * exp(-max(p.y, 0.0) * 0.008));
  return mix(renk, mix(vec3(0.80, 0.52, 0.33), gokRenk(normalize(vec3(v.x, max(v.y, 0.05), v.z))), 0.45), clamp(f, 0.0, 1.0));
}
// Kaya katmanları: rengi yükseklik belirler, çizgiler hafifçe dalgalanır.
float katY(vec3 p){ return p.y + (texture2D(uGurultu, p.xz * 0.011).r - 0.5) * 7.0 + (texture2D(uGurultu, (p.xz + p.y) * 0.05).g - 0.5) * 0.9; }
vec3 kayaRenk(vec3 p){
  float y = katY(p), a = texture2D(uGurultu, vec2(y * 0.021, 0.37)).g, b = texture2D(uGurultu, vec2(y * 0.045, 0.71)).b, c = texture2D(uGurultu, vec2(y * 0.17, 0.13)).b;
  vec3 r = mix(vec3(0.290, 0.078, 0.032), vec3(0.520, 0.200, 0.072), smoothstep(0.32, 0.62, a));
  r = mix(r, vec3(0.640, 0.400, 0.235), smoothstep(0.60, 0.70, b) * 0.85);
  r = mix(r, vec3(0.150, 0.046, 0.026), smoothstep(0.40, 0.31, b) * 0.8);
  return r * (0.74 + 0.52 * c);
}`;

export function kanyonKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), r = tohumlu(606);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  const gur = gurultuDokusu(), dokular = [gur];
  const ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uT: {value: 0}, uToz: {value: new THREE.Vector3()}, uEs: {value: 1}};
  const yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL});
  const SON = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const kayalar = H.engeller.filter(k => k.gorsel === 'kaya');

  // --- Vadinin iki kıyısının çizgisi (çarpışma kutularından). yan: -1 sol, +1 sağ ---
  function kiyi(yan) {
    const duvar = kayalar.find(k => k.derin > 100 && Math.sign(k.x) === yan), ic = duvar.x - yan * duvar.en / 2;
    const cikinti = kayalar.filter(k => k !== duvar && Math.sign(k.x) === yan).sort((a, b) => b.z - a.z);
    const kose = [[ic + 46, 78], [ic + 18, 52], [ic + 4, 32], [ic, 18]];                  // kalkışın arkasında vadi kıvrılır
    for (const k of cikinti) { const uc = k.x - yan * k.en / 2; kose.push([ic, k.z + k.derin / 2], [uc, k.z + k.derin / 2], [uc, k.z - k.derin / 2], [ic, k.z - k.derin / 2]); }
    kose.push([ic, -158], [ic + yan * 8, -182], [ic + yan * 34, -212], [ic + yan * 85, -240]);   // sonda çöle açılır
    let n = [];
    for (let i = 0; i + 1 < kose.length; i++) {
      const [ax, az] = kose[i], [bx, bz] = kose[i + 1], ad = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / A.adim));
      for (let k = 0; k < ad; k++) n.push([ax + (bx - ax) * k / ad, az + (bz - az) * k / ad]);
    }
    for (let tur = 0; tur < Math.round(1.4 / A.adim) + 1; tur++)                           // köşeleri biraz yuvarla
      n = n.map((v, i) => i && i < n.length - 1 ? [(n[i - 1][0] + v[0] * 2 + n[i + 1][0]) / 4, (n[i - 1][1] + v[1] * 2 + n[i + 1][1]) / 4] : v);
    return n.map((v, i) => {                                                               // dik: kayanın içine bakan yön
      const a = n[Math.max(0, i - 2)], b = n[Math.min(n.length - 1, i + 2)], tx = b[0] - a[0], tz = b[1] - a[1], u = Math.hypot(tx, tz);
      return {x: v[0], z: v[1], nx: -yan * tz / u, nz: yan * tx / u};
    });
  }
  const kiyilar = [-1, 1].map(yan => ({yan, n: kiyi(yan)}));
  // Kıyı çizgisine uzaklık; kayanın içindeyse +, vadideyse -.
  function derinlik({n}, x, z, atla = 1) {
    let en = Infinity, y = null;
    for (let i = 0; i < n.length; i += atla) { const d = (n[i].x - x) ** 2 + (n[i].z - z) ** 2; if (d < en) { en = d; y = n[i]; } }
    return Math.sqrt(en) * ((x - y.x) * y.nx + (z - y.z) * y.nz >= 0 ? 1 : -1);
  }
  // Tavanın üstü: kıyıdan uzaklaştıkça basamaklarla yükselir.
  function ustYuk(d, x, z) {
    d += (fbm(x * 0.07, z * 0.07) - 0.5) * 7 * yumusak(1.5, 7, d);
    return 13.4 + 0.12 * d + 7 * yumusak(2.6, 3.6, d) + 9 * yumusak(7, 8.6, d) + 10 * yumusak(14, 16.5, d) + 13 * yumusak(25, 28.5, d) + (fbm(x * 0.2, z * 0.2) - 0.5) * 1.6;
  }

  // --- Yükseklik ızgarası ve güneşin görünürlüğü (yumuşak gölge) ---
  const G = {x0: -90, z0: -270, dx: 2, nx: 91, nz: 181}, yuk = new Float32Array(G.nx * G.nz);
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    const x = G.x0 + i * G.dx, z = G.z0 + j * G.dx, d = Math.max(...kiyilar.map(k => derinlik(k, x, z, 2)));
    yuk[j * G.nx + i] = d < 0 ? 0 : d < 1 ? 13 * d : ustYuk(d, x, z);
  }
  const yukOku = (x, z) => {
    const fx = (x - G.x0) / G.dx, fz = (z - G.z0) / G.dx, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= G.nx - 1 || j >= G.nz - 1) return 0;
    const u = fx - i, v = fz - j, k = j * G.nx + i;
    return (yuk[k] * (1 - u) + yuk[k + 1] * u) * (1 - v) + (yuk[k + G.nx] * (1 - u) + yuk[k + G.nx + 1] * u) * v;
  };
  const gunesGor = (x, y, z) => {
    let g = 1;
    for (let t = 2.2; t < 100; t += 1 + t * 0.06) {
      const ey = y + GUNES.y * t;
      if (ey > 62) break;
      g = Math.min(g, 0.5 + (ey - yukOku(x + GUNES.x * t, z + GUNES.z * t)) / (t * 0.09 + 0.6));
      if (g <= 0) return 0;
    }
    return g * g * (3 - 2 * g);
  };

  // --- Gökyüzü ---
  const gok = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, uniforms: ortak,
    vertexShader: 'varying vec3 yon; void main(){ yon = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 yon;\n${GLSL}
      void main(){ vec3 d = normalize(yon), c = gokRenk(d);
        if (d.y > 0.0) { vec2 k = d.xz / (d.y + 0.14) * vec2(0.05, 0.13) + uT * 0.0006;
          float n = texture2D(uGurultu, k).r * 0.6 + texture2D(uGurultu, k * 3.1).g * 0.28 + texture2D(uGurultu, k * 8.0).b * 0.12;
          c = mix(c, vec3(1.15, 1.02, 0.92), smoothstep(0.52, 0.78, n) * 0.75 * smoothstep(0.02, 0.2, d.y)); }
        gl_FragColor = vec4(c, 1.0);${SON}}`}));
  gok.frustumCulled = false; gok.renderOrder = 4;
  grup.add(gok);

  // --- Kaya malzemesi: aGolge = önceden hesaplanan güneş görünürlüğü ---
  const golgele = 'outgoingLight -= (1.0 - vG) * (reflectedLight.directDiffuse + reflectedLight.directSpecular);';
  const kayaMalz = () => yama(new THREE.MeshStandardMaterial({roughness: 0.92, envMapIntensity: 1.0, shadowSide: THREE.DoubleSide}), {
    koseBas: 'attribute float aGolge; varying float vG;', kose: 'vG = aGolge;',
    parcaBas: `varying float vG;
      float kayaH(vec3 p){                                  // yüzey pürüzü: yatay katman olukları, dik çatlaklar
        float k = texture2D(uGurultu, vec2(katY(p) * 0.16, 0.13)).b, u = p.x + p.z;
        return k * 0.16 + texture2D(uGurultu, vec2(u * 0.09, p.y * 0.025)).b * 0.16 + texture2D(uGurultu, vec2(u, p.y) * 0.33 + p.x * 0.07).b * 0.05; }`,
    renk: `
      vec3 wN = normalize(vNd); float uzak = length(vDunya - cameraPosition), kh = kayaH(vDunya);
      float pas = texture2D(uGurultu, vec2((vDunya.x + vDunya.z) * 0.06, vDunya.y * 0.006)).g;
      diffuseColor.rgb = kayaRenk(vDunya) * (0.45 + 2.9 * kh);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.040, 0.030), smoothstep(0.56, 0.72, pas) * 0.55 * (1.0 - wN.y));                  // çöl cilası: dik koyu akıntılar
      float kum = smoothstep(0.62, 0.86, wN.y + (texture2D(uGurultu, vDunya.xz * 0.2).b - 0.5) * 0.3);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.26, 0.125) * (0.8 + 0.4 * texture2D(uGurultu, vDunya.xz * 0.6).b), kum * 0.85);    // düz yerlerde kum
      diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(-0.2, 2.2, vDunya.y);`,
    normal: `{ float ince = (1.0 - kum) * (1.0 - smoothstep(35.0, 130.0, uzak)), E = 0.05;
      vec3 gr = vec3(kayaH(vDunya + vec3(E, 0.0, 0.0)), kayaH(vDunya + vec3(0.0, E, 0.0)), kayaH(vDunya + vec3(0.0, 0.0, E))) - kh; gr /= E; gr -= wN * dot(gr, wN);
      normal = normalize(normal - (viewMatrix * vec4(gr, 0.0)).xyz * ince * 1.5); }`,
    isik: golgele + ' outgoingLight += diffuseColor.rgb * vec3(0.30, 0.13, 0.06) * (1.0 - wN.y) * smoothstep(30.0, 0.0, vDunya.y) * 0.55;',      // karşı duvardan seken kızıl ışık
  });
  const golgeEkle = (g, is = null) => {
    const a = g.attributes.position, d = new Float32Array(a.count);
    for (let i = 0; i < a.count; i++) d[i] = is ? is(a.getX(i), a.getY(i), a.getZ(i), i) : 1;
    g.setAttribute('aGolge', new THREE.BufferAttribute(d, 1));
    return g;
  };

  // --- İki yamaç ---
  for (const k of kiyilar) {
    const {n, yan} = k, poz = [], ind = [], sutun = A.yuz + A.ust + 1;
    n.forEach((v, i) => {
      for (let j = 0; j < sutun; j++) {
        if (j < A.yuz) {
          const y = -0.5 + 13.9 * j / (A.yuz - 1), kat = gurultu(3.7, y * 0.8 + gurultu(v.x * 0.05, v.z * 0.05) * 3), ic = 0.04 + yumusak(0.35, 0.65, kat) * 0.6 + fbm((v.x + v.z) * 0.22, y * 0.12 + yan * 30) * 0.9 * yumusak(0, 3, y);
          poz.push(v.x + v.nx * ic, y, v.z + v.nz * ic);
        } else if (j === sutun - 1) poz.push(v.x + v.nx * 74, -1, v.z + v.nz * 74);           // arka etek
        else {
          const o = 1.2 + 66 * ((j - A.yuz + 1) / (A.ust - 1)) ** 1.7, x = v.x + v.nx * o, z = v.z + v.nz * o;
          poz.push(x, ustYuk(o > 3 ? Math.max(0.8, derinlik(k, x, z, 2)) : o, x, z), z);        // çıkıntıda iki yüz ortada buluşur
        }
        if (i < n.length - 1 && j < sutun - 1) { const a = i * sutun + j, b = a + sutun; yan < 0 ? ind.push(a, b, a + 1, b, b + 1, a + 1) : ind.push(a, a + 1, b, b, a + 1, b + 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setIndex(ind); g.computeVertexNormals();
    const nr = g.attributes.normal;
    golgeEkle(g, (x, y, z, i) => gunesGor(x + nr.getX(i) * 1.6, y + nr.getY(i) * 1.6 + 0.3, z + nr.getZ(i) * 1.6));
    const m = new THREE.Mesh(g, kayaMalz());
    m.castShadow = true; m.frustumCulled = false;
    grup.add(m);
  }

  // --- Uzaktaki masa dağlar ---
  for (let i = 0; i < A.tepe; i++) {
    const a = (i / A.tepe - 0.5) * 2.3 + (r() - 0.5) * 0.1, u = 420 + r() * 620, R = 34 + r() * 70, h = 55 + r() * 85;
    const g = new THREE.CylinderGeometry(1, 1, 1, 40, 14, true), t = g.attributes.position, tohum = r() * 90;
    for (let k = 0; k < t.count; k++) {
      const y = t.getY(k) + 0.5, ac = Math.atan2(t.getZ(k), t.getX(k)), b = 1.75 - 0.75 * yumusak(0, 0.42, y) - 0.16 * yumusak(0.5, 0.58, y) - 0.12 * yumusak(0.78, 0.84, y);
      const boz = 0.72 + 0.56 * fbm(Math.cos(ac) * 2 + tohum, Math.sin(ac) * 2 + tohum);
      t.setXYZ(k, Math.cos(ac) * R * b * boz, y * h, Math.sin(ac) * R * b * boz * 0.8);
    }
    const ust = new THREE.CircleGeometry(R * 0.62, 24).rotateX(-Math.PI / 2).translate(0, h - 0.5, 0);
    g.computeVertexNormals();
    for (const x of [g, ust]) { const m = new THREE.Mesh(golgeEkle(x), kayaMalz()); m.position.set(Math.sin(a) * u, -2, -170 - Math.cos(a) * u); grup.add(m); }
  }

  // --- Vadi tabanı: kum, çakıl, nehir. Işık haritası r: güneş görünürlüğü, g: duvara uzaklık ---
  const LX = 192, LZ = 512, veri = new Uint8Array(LX * LZ * 4), bol = {x0: -48, z0: -265, en: 96, boy: 345};
  for (let j = 0; j < LZ; j++) for (let i = 0; i < LX; i++) {
    const x = bol.x0 + (i + 0.5) / LX * bol.en, z = bol.z0 + (j + 0.5) / LZ * bol.boy, k = (j * LX + i) * 4;
    veri[k] = 255 * gunesGor(x, 0.1, z); veri[k + 1] = Math.min(255, Math.max(0, 6 - yukOku(x, z)) * 42); veri[k + 3] = 255;
  }
  const isikH = new THREE.DataTexture(veri, LX, LZ, THREE.RGBAFormat);
  isikH.magFilter = isikH.minFilter = THREE.LinearFilter; isikH.needsUpdate = true; dokular.push(isikH);
  const NEHIR = `float nehirX(float z){ float t = 0.0;
    ${kayalar.filter(k => k.derin < 100).map(k => `t += ${(-Math.sign(k.x) * 5.6).toFixed(2)} * exp(-pow((z - ${k.z.toFixed(1)}) / 13.5, 2.0));`).join('\n    ')}
    return t + sin(z * 0.21) * 0.7 * smoothstep(-20.0, 6.0, z) + (z < -165.0 ? sin((z + 165.0) * 0.03) * 14.0 : 0.0) + (z > 25.0 ? (z - 25.0) * (z - 25.0) * 0.017 : 0.0) - 3.4 * smoothstep(-26.0, -4.0, z) * smoothstep(20.0, 4.0, z); }`;
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), yama(new THREE.MeshStandardMaterial({roughness: 0.95}), {
    ek: {uIsik: {value: isikH}},
    parcaBas: `uniform sampler2D uIsik; float su; ${NEHIR}
      float yerY(vec2 w){ float y = w.y * 0.9 + (texture2D(uGurultu, w * 0.05).g - 0.5) * 5.0;
        return sin(y * 6.0) * 0.012 + texture2D(uGurultu, w * 0.9).b * 0.035 + texture2D(uGurultu, w * 0.23).b * 0.05; }
      float suY(vec2 w){ return texture2D(uGurultu, w * vec2(0.55, 0.22) + vec2(0.0, uT * 0.16)).b * 0.016 + texture2D(uGurultu, w * vec2(1.1, 0.5) + vec2(0.03, uT * 0.27)).b * 0.006; }`,
    renk: `
      vec2 w = vDunya.xz, lu = (w - vec2(${bol.x0}.0, ${bol.z0}.0)) / vec2(${bol.en}.0, ${bol.boy}.0); float uzak = length(vDunya - cameraPosition);
      float ici = step(abs(lu.x - 0.5), 0.498) * step(abs(lu.y - 0.5), 0.498); vec4 im = mix(vec4(1.0), texture2D(uIsik, lu), ici); float vG = im.r;
      float n1 = texture2D(uGurultu, w * 0.03).g, n2 = texture2D(uGurultu, w * 0.31).b, n3 = texture2D(uGurultu, w * 1.3).a;
      float nd2 = abs(w.x - nehirX(w.y)) + (n1 - 0.5) * 1.5 + (n2 - 0.5) * 0.5;
      su = smoothstep(1.62, 1.50, nd2); float islak = smoothstep(3.0, 1.6, nd2), cakil = smoothstep(0.55, 0.72, n3) * (0.25 + 0.75 * smoothstep(4.2, 1.8, nd2)) * (1.0 - smoothstep(12.0, 40.0, uzak));
      diffuseColor.rgb = mix(vec3(0.430, 0.205, 0.098), vec3(0.580, 0.320, 0.165), n1) * (0.72 + 0.55 * n2);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.20, 0.13, 0.10), vec3(0.46, 0.36, 0.29), fract(n3 * 9.0)), cakil * 0.7);
      diffuseColor.rgb *= 1.0 - islak * 0.55;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.115, 0.095, 0.050), vec3(0.020, 0.070, 0.062), smoothstep(1.4, 0.3, nd2)), su);       // sığ kenar, koyu orta
      float kopuk = su * smoothstep(0.60, 0.80, texture2D(uGurultu, w * vec2(0.30, 0.09) + vec2(0.0, uT * 0.06)).b + smoothstep(1.25, 1.55, nd2) * 0.16) * (1.0 - smoothstep(20.0, 60.0, uzak));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.68, 0.62), kopuk * 0.4);
      diffuseColor.rgb *= 0.55 + 0.45 * mix(1.0, smoothstep(0.0, 0.9, im.g), ici);`,
    puruz: 'roughnessFactor = mix(mix(0.95, 0.5, islak), 0.06 + kopuk * 0.4, su);',
    normal: `{ float ince = 1.0 - smoothstep(10.0, 70.0, uzak), E = 0.04, k0 = mix(yerY(w), suY(w), su);
      vec2 gr = vec2(mix(yerY(w + vec2(E, 0.0)), suY(w + vec2(E, 0.0)), su), mix(yerY(w + vec2(0.0, E)), suY(w + vec2(0.0, E)), su)) - k0;
      normal = normalize((viewMatrix * vec4(normalize(vec3(-gr.x / E * ince, 1.0, -gr.y / E * ince)), 0.0)).xyz); }`,
    isik: golgele,
  }));
  yer.receiveShadow = true; yer.renderOrder = 2;
  grup.add(yer);

  // --- Kıyı boyunca bitki ve taş. Vadide olanlar duvara 0,8 m'den yakın: drone oraya giremez ---
  const kiyiNokta = ust => {                                // ust: kaya basamağının üstü
    const k = kiyilar[r() < 0.5 ? 0 : 1], v = k.n[Math.floor(r() * k.n.length)], o = ust ? 1.6 + r() * 0.7 : -(0.1 + r() * 0.55), x = v.x + v.nx * o, z = v.z + v.nz * o;
    return [x, ust ? ustYuk(o, x, z) - 0.1 : 0, z];
  };
  const dik = (geo, malz, liste, golge = true) => {
    const m = new THREE.InstancedMesh(geo, malz, liste.length);
    liste.forEach(([x, y, z, b, ton = 1], i) => {
      m.setMatrixAt(i, m4.compose(p.set(x, y, z), q.setFromEuler(e.set((r() - 0.5) * 0.12, r() * 6.283, (r() - 0.5) * 0.12)), s.set(b, b * (0.85 + r() * 0.3), b)));
      m.setColorAt(i, c.setRGB(ton, ton, ton));
    });
    m.castShadow = golge; m.receiveShadow = true; m.frustumCulled = false;
    grup.add(m);
  };
  {
    const kol = (x, y0, y1) => [new THREE.CapsuleGeometry(0.13, y1 - y0, 4, 10).translate(x, (y0 + y1) / 2, 0), 0x4d6b35];
    const kaktus = birlestir([[new THREE.CapsuleGeometry(0.2, 2.5, 5, 12).translate(0, 1.3, 0), 0x55743a],
      [new THREE.CapsuleGeometry(0.12, 0.4, 4, 8).rotateZ(Math.PI / 2).translate(0.36, 1.35, 0), 0x4d6b35], kol(0.58, 1.4, 2.15),
      [new THREE.CapsuleGeometry(0.11, 0.34, 4, 8).rotateZ(Math.PI / 2).translate(-0.33, 1.0, 0), 0x4d6b35], kol(-0.52, 1.05, 1.6)]);
    const kl = [];
    for (let i = 0; i < 70; i++) kl.push([...kiyiNokta(i > 16), 0.65 + r() * 0.5, 0.8 + r() * 0.4]);
    dik(kaktus, yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.8}), {renk: 'diffuseColor.rgb *= 0.65 + 0.5 * smoothstep(-0.3, 0.6, sin(atan(vNd.z, vNd.x) * 11.0));'}), kl);
    // Kuru ot ve çalı: ince yaprak demeti, rüzgârda titrer
    const py = [], ot = new THREE.BufferGeometry(), nr = [];
    for (let i = 0; i < 16; i++) { const a = r() * 6.283, eg = 0.25 + r() * 0.75, h = 0.4 + r() * 0.5, X = Math.cos(a), Z = Math.sin(a);
      py.push(-Z * 0.02, 0, X * 0.02, Z * 0.02, 0, -X * 0.02, X * eg * h, h, Z * eg * h); for (let k = 0; k < 3; k++) nr.push(X * 0.3, 0.95, Z * 0.3); }
    ot.setAttribute('position', new THREE.Float32BufferAttribute(py, 3)); ot.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3));
    const ol = [];
    for (let i = 0; i < A.ot; i++) ol.push([...kiyiNokta(r() < 0.35), 0.6 + r() * 0.9, 0.6 + r() * 0.6]);
    dik(ot, yama(new THREE.MeshStandardMaterial({color: 0xb0985a, roughness: 0.9, side: THREE.DoubleSide}), {koseBas: 'uniform float uEs;',
      kose: 'transformed.x += (0.10 * uEs + 0.05 * sin(uT * 7.0 + instanceMatrix[3].x * 3.0 + instanceMatrix[3].z)) * position.y * uEs;',
      renk: 'diffuseColor.rgb *= 0.5 + 0.7 * smoothstep(0.0, 0.6, vDunya.y - floor(vDunya.y));'}), ol, false);
    // Taşlar
    const tas = new THREE.IcosahedronGeometry(0.42, 2), t = tas.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < t.count; i++) { v.fromBufferAttribute(t, i); const k = 0.62 + 0.75 * fbm(v.x * 2.6 + 11, v.z * 2.6 + v.y * 3.1 + 5); t.setXYZ(i, v.x * k * 1.15, v.y * k * 0.72, v.z * k); }
    tas.computeVertexNormals();
    const tl = [];
    for (let i = 0; i < A.tas; i++) { const [x, y, z] = kiyiNokta(false); tl.push([x, y + 0.05, z, 0.25 + r() ** 2 * 1.1, 0.7 + r() * 0.5]); }
    dik(tas, yama(new THREE.MeshStandardMaterial({roughness: 0.95}), {renk: 'diffuseColor.rgb *= kayaRenk(vDunya * 1.7) * 1.15;'}), tl);
  }

  // --- Toz: kameranın çevresinde dolaşan taneler, yönü ve hızı fizikteki rüzgârla aynı ---
  {
    const g = new THREE.InstancedBufferGeometry(), t = new Float32Array(A.toz * 4);
    for (let i = 0; i < t.length; i++) t[i] = r();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('t', new THREE.InstancedBufferAttribute(t, 4)); g.instanceCount = A.toz;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false,
      vertexShader: `attribute vec4 t; uniform float uT; uniform float uEs; uniform vec3 uToz; varying vec2 k; varying float vA;
        void main(){ k = position.xy; const vec3 B = vec3(24.0, 9.0, 24.0);
          vec3 on = -vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) * 9.0, mrk = cameraPosition + on; mrk.y = 4.6;
          vec3 y = t.xyz * B + uToz * (0.7 + 0.6 * t.w) + vec3(0.0, sin(uT * 1.3 + t.w * 40.0) * 0.35, sin(uT * 0.9 + t.x * 30.0) * 0.4);
          y = mrk + mod(y - mrk + B * 0.5, B) - B * 0.5;
          vec4 v = viewMatrix * vec4(y, 1.0); vec3 yon = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz; vec2 e2 = normalize(yon.xy + vec2(1e-4, 0.0));
          float b = 0.004 + 0.009 * t.w * t.w; v.xy += e2 * position.x * b * (1.0 + 5.0 * uEs * length(yon.xy)) + vec2(-e2.y, e2.x) * position.y * b;
          vA = smoothstep(0.8, 2.5, -v.z) * smoothstep(12.0, 7.0, distance(y, mrk)); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 k; varying float vA; void main(){ gl_FragColor = vec4(0.95, 0.62, 0.36, vA * 0.55 * smoothstep(1.0, 0.2, length(k)));${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 6;
    grup.add(m);
    // Yerde sürüklenen toz bulutları
    const bg = new THREE.InstancedBufferGeometry(), bt = [];
    for (let i = 0; i < A.bulut; i++) bt.push(r(), -10 - i / A.bulut * 135, r());
    bg.setAttribute('position', g.attributes.position.clone()); bg.setIndex([0, 1, 2, 0, 2, 3]);
    bg.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(bt), 3)); bg.instanceCount = A.bulut;
    const b = new THREE.Mesh(bg, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false,
      vertexShader: `attribute vec3 t; uniform vec3 uToz; uniform float uEs; varying vec2 k; varying float vA; varying float vT;
        void main(){ k = position.xy; vT = t.z; float a = fract(t.x + uToz.x * 0.018); vec4 v = viewMatrix * vec4((a - 0.5) * 22.0, 0.9, t.y, 1.0);
          vA = sin(a * 3.1416) * smoothstep(3.0, 10.0, -v.z) * uEs; v.xy += position.xy * vec2(5.0, 1.5); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 k; varying float vA; varying float vT; uniform sampler2D uGurultu; uniform vec3 uToz;
        void main(){ float n = texture2D(uGurultu, k * vec2(0.30, 0.12) + vec2(vT * 5.0 - uToz.x * 0.01, vT)).r; gl_FragColor = vec4(0.72, 0.44, 0.26, vA * 0.34 * smoothstep(1.0, 0.0, length(k)) * smoothstep(0.3, 0.7, n));${SON}}`}));
    b.frustumCulled = false; b.renderOrder = 5;
    grup.add(b);
  }

  // --- Kartallar: geniş kanat, süzülerek döner ---
  {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.55, 0, 0, 0.35, -1.0, 0.12, -0.12, 0, 0, 0.35, -1.0, 0.12, 0.28, -1.0, 0.12, -0.12, -1.0, 0.12, -0.12, -1.0, 0.12, 0.28, -2.1, 0.30, 0.20,
      0, 0, -0.55, 1.0, 0.12, -0.12, 0, 0, 0.35, 0, 0, 0.35, 1.0, 0.12, -0.12, 1.0, 0.12, 0.28, 1.0, 0.12, -0.12, 2.1, 0.30, 0.20, 1.0, 0.12, 0.28, 0, 0, 0.3, -0.28, 0, 0.85, 0.28, 0, 0.85], 3));
    g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array([0.1, 0.3, 0.6, 0.55, 0.8, 0.2, 0.8, 0.5, 0.9]), 3)); g.instanceCount = 3;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, side: THREE.DoubleSide, fog: false,
      vertexShader: `attribute vec3 t; uniform float uT; varying vec3 vDunya;
        void main(){ float a = uT * 0.22 + t.x * 6.283, R = 13.0 + t.y * 14.0; vec3 p = position; p.y += abs(p.x) * 0.22 * sin(uT * 5.0) * smoothstep(0.75, 1.0, sin(uT * 0.35 + t.z * 6.0)); p.y += p.x * 0.35;
          vec2 sag = vec2(cos(a), sin(a)), il = vec2(-sin(a), cos(a));
          vDunya = vec3(2.0, 33.0 + t.z * 14.0, -70.0 - t.y * 50.0) + vec3(sag.x * (R + p.x) - il.x * p.z, p.y, sag.y * (R + p.x) - il.y * p.z); gl_Position = projectionMatrix * viewMatrix * vec4(vDunya, 1.0); }`,
      fragmentShader: `varying vec3 vDunya;\n${GLSL}\nvoid main(){ gl_FragColor = vec4(sisle(vec3(0.045, 0.028, 0.02), vDunya), 1.0);${SON}}`}));
    m.frustumCulled = false;
    grup.add(m);
  }

  // Yansıma: gölgedeki kaya ve su, karşı duvarların kızıl ışığını ve göğü alır.
  const yakala = new THREE.Scene(), isik = new THREE.DirectionalLight(0xffe2bd, 3.6), pmrem = new THREE.PMREMGenerator(cizici);
  isik.position.copy(GUNES); yakala.add(grup, isik, new THREE.HemisphereLight(0x9dbbe0, 0x9a5a38, 1.2));
  grup.position.set(0, -4, 57);
  const cevre = pmrem.fromScene(yakala, 0.02, 0.5, 1500);
  pmrem.dispose(); yakala.remove(grup); grup.position.set(0, 0, 0);

  let es = 1;
  const yon = (H.ruzgarYon ?? 90) * Math.PI / 180;
  return {
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: 0xffe2bd, gunesGuc: 4.4, gokGuc: 0.35, golge: A.golge, pozlama: 0.82,
    parlama: {esik: [1.8, 5], guc: 0.05, isin: 0.25},
    guncelle(gecen) {
      ortak.uT.value += gecen; ortak.uEs.value = es;
      ortak.uToz.value.x += Math.sin(yon) * es * 4.5 * gecen; ortak.uToz.value.z -= Math.cos(yon) * es * 4.5 * gecen;
    },
    sisle(m) { return yama(m); },
    // Sonraki kapılar gölgede kaya renginde kaybolmasın: kendi renginde hafifçe parlasın.
    kapi(i, m, siradaki) { if (!siradaki) { m.emissive.copy(m.color); m.emissiveIntensity = 0.75; } },
    // Esinti ucus.js'teki formülle aynı: tozun hızı drone'u iten rüzgârdır. Rüzgâr kapalıysa toz durur.
    bakan(drone, u) { if (u) es = (H.ruzgar || 0) * u.ruzgarKat * (1 + 0.5 * Math.sin(u.t * 0.7) + 0.3 * Math.sin(u.t * 1.9 + 1)); },
    bosalt() {
      grup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
      for (const d of dokular) d.dispose();
      cevre.dispose();
    },
  };
}
