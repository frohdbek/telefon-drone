// Ayrıntılı manzaralar (orta ve yüksek kalite). Şimdilik yalnızca çay tarlası: Rize'de sisli sabah.
// Hazır model ya da resim yok, her şey burada hesaplanır: indirme büyümez, lisans derdi olmaz.
// Kural: çarpışma ucus.js'teki kutulardır, burası yalnızca görüntü. Uçuş alanının içi düz kalır
// ve çay sıraları kutularının dışına belirgin taşmaz: gördüğün şey çarptığın şeydir.
import * as THREE from './three.module.min.js';

const AYAR = {
  orta:   {arazi: 110, siraBoy: 30, siraEn: 7,  yaprak: 9000,  cim: 7000,  agac: 450,  sis: 7,  golge: 1024},
  yuksek: {arazi: 190, siraBoy: 64, siraEn: 11, yaprak: 48000, cim: 34000, agac: 1500, sis: 14, golge: 2048},
};
const GUNES = new THREE.Vector3(0.62, 0.30, -0.76).normalize();   // kalkışta sağ önde, denizin üstünde
const DENIZ_Y = -9;

// --- Tohumlu gürültü: her cihazda aynı dağlar ---
export function tohumlu(a) {
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const kafes = (() => { const r = tohumlu(53), d = new Float32Array(65536); for (let i = 0; i < 65536; i++) d[i] = r(); return d; })();
function gurultu(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), k = (a, b) => kafes[((b & 255) << 8) | (a & 255)];
  return (k(xi, zi) * (1 - u) + k(xi + 1, zi) * u) * (1 - v) + (k(xi, zi + 1) * (1 - u) + k(xi + 1, zi + 1) * u) * v;
}
function fbm(x, z, kat = 5) {
  let t = 0, g = 0.5;
  for (let i = 0; i < kat; i++) { t += gurultu(x, z) * g; x = x * 2.03 + 17; z = z * 2.03 + 31; g *= 0.5; }
  return t;
}
const yumusak = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Arazi yüksekliği. Uçuş alanında 0; dışında dağlar, sağda (+x) denize iniş.
function yukseklikYap(a) {
  const oz = (a.zMin + a.zMax) / 2;
  return (x, z) => {
    const dx = Math.max(a.xMin - 2 - x, x - a.xMax - 2, 0), dz = Math.max(a.zMin - 4 - z, z - a.zMax - 4, 0);
    const d = Math.hypot(dx, dz);
    if (d === 0) return 0;
    const r = Math.hypot(x, z - oz), deniz = yumusak(0.32, 0.62, x / r);
    const sirt = 1 - Math.abs(2 * fbm(x * 0.0052 + 3, z * 0.0052 + 9, 4) - 1);          // keskin sırtlar
    const kara = yumusak(0, 70, d) * (6 + 16 * fbm(x * 0.02, z * 0.02, 3)) + yumusak(25, 560, d) * 205 * sirt ** 1.5 * (0.75 + 0.25 * sirt)
               + yumusak(10, 80, d) * 7 * (fbm(x * 0.06, z * 0.06, 3) - 0.4);
    return kara * (1 - deniz) + deniz * -17 * yumusak(0, 80, d);
  };
}

// --- Dokular ---
// Döşenebilir gürültü: R kaba, G orta, B ince, A çok ince. Bütün gölgelendiriciler bunu okur.
export function gurultuDokusu() {
  const N = 256, v = new Uint8Array(N * N * 4), r = tohumlu(11);
  const katman = [4, 8, 16, 32, 64, 128].map(n => { const d = new Float32Array(n * n); for (let i = 0; i < d.length; i++) d[i] = r(); return {n, d}; });
  const oku = ({n, d}, x, y) => {
    const fx = x / N * n, fy = y / N * n, xi = Math.floor(fx), yi = Math.floor(fy);
    let u = fx - xi, w = fy - yi; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
    const k = (a, b) => d[(b % n) * n + a % n];
    return (k(xi, yi) * (1 - u) + k(xi + 1, yi) * u) * (1 - w) + (k(xi, yi + 1) * (1 - u) + k(xi + 1, yi + 1) * u) * w;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = katman.map(q => oku(q, x, y)), i = (y * N + x) * 4;
    v[i]     = 255 * (k[0] * 0.5 + k[1] * 0.27 + k[2] * 0.15 + k[3] * 0.08);
    v[i + 1] = 255 * (k[1] * 0.45 + k[2] * 0.3 + k[3] * 0.25);
    v[i + 2] = 255 * (k[3] * 0.5 + k[4] * 0.3 + k[5] * 0.2);
    v[i + 3] = 255 * (k[4] * 0.5 + k[5] * 0.5);
  }
  const t = new THREE.DataTexture(v, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}
// Döşenebilir yaprak dokusu: alttan üste açılan yüzlerce çay yaprağı.
function yaprakDokusu() {
  const N = 512, c = document.createElement('canvas'), r = tohumlu(4);
  c.width = c.height = N;
  const x = c.getContext('2d');
  x.fillStyle = '#0d1f08'; x.fillRect(0, 0, N, N);
  const SAYI = 1500;
  for (let i = 0; i < SAYI; i++) {
    const px = r() * N, py = r() * N, a = r() * 6.283, b = 15 + r() * 15, k = i / SAYI, ton = 88 + r() * 26;
    const isik = 13 + k * 26 + r() * 9;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {      // kenardan taşan öbür kenardan girsin
      if (px + ox < -32 || px + ox > N + 32 || py + oy < -32 || py + oy > N + 32) continue;
      x.save(); x.translate(px + ox, py + oy); x.rotate(a);
      x.beginPath(); x.moveTo(-b, 0); x.quadraticCurveTo(0, -b * 0.62, b, 0); x.quadraticCurveTo(0, b * 0.62, -b, 0);
      x.fillStyle = `hsl(${ton},58%,${isik}%)`; x.fill();
      x.beginPath(); x.moveTo(-b, 0); x.quadraticCurveTo(0, b * 0.62, b, 0); x.closePath();
      x.fillStyle = `hsl(${ton},60%,${isik * 0.74}%)`; x.fill();     // yaprağın gölgeli yarısı
      x.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// --- Ortak GLSL: gökyüzü rengi ve sis. Sis ufkun rengini alır, dağlar gökyüzüne karışır. ---
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
vec3 gokRenk(vec3 d){
  float g = max(dot(d, uGunes), 0.0), h = max(d.y, 0.0);
  float yan = max(dot(normalize(d.xz + 1e-5), normalize(uGunes.xz)), 0.0);
  vec3 ufuk = mix(vec3(0.50, 0.62, 0.74), vec3(0.90, 0.63, 0.42), pow(yan, 2.5));
  vec3 c = mix(ufuk, vec3(0.10, 0.25, 0.54), 1.0 - exp(-h * 3.2));
  return c + vec3(1.0, 0.62, 0.30) * (pow(g, 7.0) * 0.16 + pow(g, 120.0) * 0.8);
}
vec3 sisle(vec3 renk, vec3 p){
  vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  // Alçakta yoğun sis: ışın boyunca exp(-b*y) yoğunluğunun toplamı.
  float b = 0.017, dy = (p.y - cameraPosition.y) * b;
  float ort = exp(-b * max(cameraPosition.y, 0.0)) * (abs(dy) < 1e-3 ? 1.0 : (1.0 - exp(-clamp(dy, -4.0, 40.0))) / clamp(dy, -4.0, 40.0));
  float f = 1.0 - exp(-u * 0.0031 * ort);
  return mix(renk, gokRenk(normalize(vec3(v.x, max(v.y, 0.015), v.z))), clamp(f, 0.0, 1.0));
}`;

// Three.js'in hazır (ışık ve gölgeyi bilen) malzemesine kendi rengimizi, rüzgârı ve sisi ekler.
// glsl: gokRenk() ve sisle() işlevleri (her manzaranın havası farklı).
export function yamala(m, ortak, {kose = '', koseBas = '', renk = '', puruz = '', normal = '', isik = '', parcaBas = '', ek = {}, glsl = GLSL} = {}) {
  m.fog = false;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, ortak, ek);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDunya; varying vec3 vNd; uniform float uT;\n${koseBas}`)
      .replace('#include <project_vertex>', `${kose}
        vec4 dny = vec4(transformed, 1.0); vec3 nd = objectNormal;
        #ifdef USE_INSTANCING
          dny = instanceMatrix * dny; nd = mat3(instanceMatrix) * nd;
        #endif
        vDunya = (modelMatrix * dny).xyz; vNd = mat3(modelMatrix) * nd;
        #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDunya; varying vec3 vNd;\n${glsl}\n
        vec3 kabart(vec3 n, vec3 vp, float h){
          vec3 a = dFdx(vp), b = dFdy(vp), r1 = cross(b, n), r2 = cross(n, a); float d = dot(a, r1);
          if (abs(d) < 1e-12) return n;                 // kenardan görünen yaprak: sıfıra bölme parlak nokta yapıyordu
          vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2);
          return normalize(n - g / abs(d));
        }\n${parcaBas}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${renk}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${puruz}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <opaque_fragment>', `${isik}\n#include <opaque_fragment>`)
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = sisle(clamp(gl_FragColor.rgb, 0.0, 6.0), vDunya);\n#include <tonemapping_fragment>');
  };
  // Three.js aynı kodlu malzemeleri birleştirir; yamalar farklıysa anahtar da farklı olmalı.
  const anahtar = [kose, koseBas, renk, puruz, normal, isik, parcaBas, glsl].join('|');
  m.customProgramCacheKey = () => anahtar;
  m.needsUpdate = true;
  return m;
}

// Parçaları tek geometride birleştirir (tek çizim çağrısı). parca: [geometri, renk, yön bozma]
export function birlestir(parcalar) {
  const poz = [], nor = [], ren = [], c = new THREE.Color();
  for (const [g0, renk] of parcalar) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(renk);
    poz.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) ren.push(c.r, c.g, c.b);
    g0.dispose(); g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(ren, 3));
  return g;
}

export function cayKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), yukseklik = yukseklikYap(H.alan), r = tohumlu(77);
  const dokular = [gurultuDokusu(), yaprakDokusu()], [gur, yap] = dokular;
  const ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uT: {value: 0}};
  const oz = (H.alan.zMin + H.alan.zMax) / 2;
  const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), renk = new THREE.Color();

  // --- Gökyüzü: güneş ve ağır ağır kayan bulutlar ---
  const gokMalz = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: {...ortak, uDisk: {value: 0}},
    vertexShader: 'varying vec3 yon; void main(){ yon = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 yon; uniform float uDisk;\n${GLSL}
      void main(){
        vec3 d = normalize(yon), c = gokRenk(d);
        float g = max(dot(d, uGunes), 0.0);
        if (d.y > 0.0) {
          vec2 k = d.xz / (d.y + 0.16) * 0.11 + uT * 0.0007;
          float n = texture2D(uGurultu, k).r * 0.62 + texture2D(uGurultu, k * 2.7 + 0.3).g * 0.26 + texture2D(uGurultu, k * 7.0).b * 0.12;
          float n2 = texture2D(uGurultu, k + uGunes.xz * 0.035).r;                 // güneşe doğru bak: kenarı aydınlat
          float ort = smoothstep(0.47, 0.70, n) * smoothstep(0.01, 0.16, d.y);
          vec3 b = mix(vec3(0.52, 0.55, 0.64), vec3(1.25, 1.02, 0.82), clamp(0.55 + (n - n2) * 3.5, 0.0, 1.0));
          b += vec3(1.3, 0.75, 0.35) * pow(g, 10.0) * (1.0 - ort * 0.6);
          c = mix(c, b, ort * 0.86);
        }
        c += vec3(1.0, 0.80, 0.52) * smoothstep(0.99930, 0.99965, g) * uDisk;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const gok = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), gokMalz);
  gok.frustumCulled = false; gok.renderOrder = 4;          // çizim sırası önden arkaya: çay, zemin, deniz, gök. Örtülen yer boyanmaz
  // Gökyüzünün yansıması: drone, kapılar ve yapraklar ışığı gerçek gökten alır.
  const gokSahne = new THREE.Scene(); gokSahne.add(gok);
  const pmrem = new THREE.PMREMGenerator(cizici), cevre = pmrem.fromScene(gokSahne, 0.03);
  pmrem.dispose();
  gokMalz.uniforms.uDisk.value = 28;
  grup.add(gok);

  // --- Arazi: ortası sık, uzağı seyrek ızgara ---
  {
    const n = A.arazi, poz = new Float32Array((n + 1) ** 2 * 3), ind = [];
    const yay = u => Math.sign(u) * (Math.abs(u) * 190 + Math.abs(u) ** 4 * 760);
    for (let j = 0, i = 0; j <= n; j++) for (let k = 0; k <= n; k++, i += 3) {
      const x = yay(k / n * 2 - 1), z = oz + yay(j / n * 2 - 1);
      poz[i] = x; poz[i + 1] = yukseklik(x, z); poz[i + 2] = z;
      if (j < n && k < n) { const a = j * (n + 1) + k; ind.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(poz, 3)); g.setIndex(ind); g.computeVertexNormals();
    const m = new THREE.Mesh(g, yamala(new THREE.MeshStandardMaterial({roughness: 0.95, envMapIntensity: 0.8}), ortak, {
      renk: `
        vec2 w = vDunya.xz; float uzak = length(vDunya - cameraPosition);
        float n1 = texture2D(uGurultu, w * 0.006).r, n2 = texture2D(uGurultu, w * 0.05).g, n3 = texture2D(uGurultu, w * 0.41).b;
        float egim = 1.0 - normalize(vNd).y;
        // Düzlük: toprak patika ve çimen lekeleri
        vec3 cim = mix(vec3(0.050, 0.105, 0.018), vec3(0.125, 0.185, 0.035), n2) * (0.65 + 0.7 * n3);
        vec3 toprak = vec3(0.150, 0.092, 0.050) * (0.55 + 0.9 * n3);
        vec3 duz = mix(toprak, cim, smoothstep(0.30, 0.50, n2 * 0.7 + n3 * 0.3));
        // Yamaç: yükselti çizgilerini izleyen çay sekileri, aralarında koyu orman
        float sira = (vDunya.y + (n2 - 0.5) * 0.8) / 1.25, k = fract(sira), kes = 1.0 - smoothstep(0.25, 0.8, fwidth(sira));
        float dolgu = mix(0.72, smoothstep(0.04, 0.28, k) * smoothstep(1.0, 0.78, k), kes);
        vec3 cay = mix(vec3(0.030, 0.050, 0.014), mix(vec3(0.085, 0.190, 0.022), vec3(0.150, 0.265, 0.030), n2), dolgu) * (0.7 + 0.6 * n3);
        vec3 orman = mix(vec3(0.014, 0.038, 0.014), vec3(0.045, 0.085, 0.022), n3 * 0.6 + n2 * 0.4);
        vec3 yamac = mix(cay, orman, smoothstep(0.44, 0.52, n1 + smoothstep(25.0, 95.0, vDunya.y) * 0.35));
        yamac = mix(yamac, vec3(0.13, 0.12, 0.11) * (0.5 + n3), smoothstep(0.42, 0.62, egim + (n2 - 0.5) * 0.2));
        yamac = mix(yamac, vec3(0.62, 0.68, 0.76), smoothstep(118.0, 150.0, vDunya.y + (n2 - 0.5) * 50.0 - egim * 45.0));     // Kaçkar'ın karı
        diffuseColor.rgb = mix(duz, yamac, smoothstep(0.3, 2.2, vDunya.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.15, 0.12) * (0.6 + n3), smoothstep(-3.0, -7.5, vDunya.y));`,
      parcaBas: 'float yerY(vec2 w){ return texture2D(uGurultu, w * 0.41).b * 0.045 + texture2D(uGurultu, w * 1.3).b * 0.02; }',
      normal: `float h0 = yerY(w), ince = 1.0 - smoothstep(10.0, 60.0, uzak);
        normal = normalize(normal - (viewMatrix * vec4(yerY(w + vec2(0.03, 0.0)) - h0, 0.0, yerY(w + vec2(0.0, 0.03)) - h0, 0.0)).xyz / 0.03 * ince);`,
    }));
    m.receiveShadow = true; m.renderOrder = 2;
    grup.add(m);
  }

  // --- Çay sıraları. Her sıra ucus.js'teki bir çarpışma kutusu (24 x 1 x 1,6 m). ---
  const siralar = H.engeller.filter(x => x.gorsel === 'cay');
  const RUZGAR = 'float es = sin(uT * 1.7 + wp.x * 0.35 + wp.z * 0.5) * 0.6 + sin(uT * 3.9 + wp.x * 1.3) * 0.25 + 0.3;';
  const profil = t => {                             // sıranın kesiti: t 0..1, yuvarlak omuzlu
    const a = t * Math.PI, c = Math.cos(a), sn = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** 0.7 * 0.80, sn ** 0.55 * 0.97];
  };
  const yumru = (x, z) => 0.80 + 0.13 * Math.abs(Math.sin(x * 2.6 + Math.sin(x * 0.9) * 1.3)) + 0.16 * (fbm(x * 1.7 + 40, z * 2 + 8, 3) - 0.35);
  if (siralar.length) {
    const {en, derin, boy} = siralar[0], nx = A.siraBoy, nk = A.siraEn, poz = [], ind = [];
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nk; j++) {
      const u = i / nx * 2 - 1, uc = Math.pow(Math.max(0, 1 - Math.abs(u) ** 26), 0.5), [z, y] = profil(j / nk), b = yumru(u * en / 2, z);
      poz.push(u * en / 2, y * b * uc * boy, z / 0.8 * derin / 2 * Math.min(1, b + 0.1) * (0.35 + 0.65 * uc));
      if (i < nx && j < nk) { const a = i * (nk + 1) + j; ind.push(a, a + 1, a + nk + 1, a + 1, a + nk + 2, a + nk + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setIndex(ind); g.computeVertexNormals();
    const isikGecir = `
      vec3 bak = normalize(cameraPosition - vDunya); float arka = pow(max(dot(-bak, uGunes), 0.0), 3.0);
      outgoingLight += diffuseColor.rgb * vec3(1.6, 1.35, 0.5) * arka * `;           // yaprağın içinden geçen güneş
    const m = new THREE.InstancedMesh(g, yamala(new THREE.MeshStandardMaterial({roughness: 0.62, side: THREE.DoubleSide}), ortak, {
      ek: {uYap: {value: yap}}, parcaBas: 'uniform sampler2D uYap;',
      renk: `
        vec3 an = abs(normalize(vNd)); float ust = smoothstep(0.35, 0.75, an.y);
        vec3 y1 = texture2D(uYap, vDunya.xz * 0.62).rgb, y2 = texture2D(uYap, vDunya.xy * 0.62 + 0.37).rgb;
        vec3 yp = mix(y2, y1, ust); float buyuk = texture2D(uGurultu, vDunya.xz * 0.03).g;
        float tepe = smoothstep(0.25, 0.95, vDunya.y);
        diffuseColor.rgb = yp * mix(vec3(0.55, 0.62, 0.5), mix(vec3(1.15, 1.45, 0.8), vec3(1.9, 1.75, 0.75), buyuk), tepe);
        diffuseColor.rgb *= 0.30 + 0.70 * smoothstep(0.0, 0.6, vDunya.y);              // dip karanlık: yer teması`,
      normal: 'normal = kabart(normal, -vViewPosition, yp.g * 0.09 * (1.0 - smoothstep(12.0, 45.0, length(vDunya - cameraPosition))));',
      isik: isikGecir + '1.1 * tepe;',
    }), siralar.length);
    siralar.forEach((x, i) => {
      q.setFromEuler(e.set(0, i % 2 ? Math.PI : 0, 0));                                 // yarısı ters: tekrar göze batmasın
      m.setMatrixAt(i, mat4.compose(p.set(x.x, x.y, x.z), q, s.set(1, 0.94 + r() * 0.1, 1)));
    });
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    grup.add(m);

    // Üstteki taze filizler: rüzgârda titreyen küçük yapraklar
    const yg = new THREE.BufferGeometry();
    yg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.32, 0.5, 0.10, 0, 0.5, -0.02, 0.32, 0.5, 0.10, 0, 1, 0.12], 3));
    yg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.6, 1, -0.5, 0.6, 1, 0, 0.6, 1, 0.5, 0.6, 1, 0, 0.6, 1], 3));
    yg.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]);
    const f = new THREE.InstancedMesh(yg, yamala(new THREE.MeshStandardMaterial({roughness: 0.5, side: THREE.DoubleSide}), ortak, {
      kose: `vec3 wp = instanceMatrix[3].xyz; ${RUZGAR} transformed.x += es * 0.22 * position.y; transformed.z += es * 0.14 * position.y;`,
      isik: isikGecir + '1.8;',
    }), A.yaprak);
    for (let i = 0; i < A.yaprak; i++) {
      const x = siralar[Math.floor(r() * siralar.length)], u = (r() * 2 - 1) * (en / 2 - 0.3), t = 0.16 + r() * 0.68, [z, y] = profil(t), b = yumru(u, z);
      q.setFromEuler(e.set((r() - 0.5) * 1.5 + z * 0.6, r() * 6.283, (r() - 0.5) * 1.2));
      const k = 0.10 + r() * 0.10;
      m.getMatrixAt(siralar.indexOf(x), mat4);
      p.set(u, y * b * boy - 0.04, z / 0.8 * derin / 2 * Math.min(1, b + 0.1)).applyMatrix4(mat4);
      f.setMatrixAt(i, mat4.compose(p, q, s.set(k, k, k)));
      f.setColorAt(i, renk.setHSL(0.235 + r() * 0.055, 0.62 + r() * 0.2, 0.17 + r() * 0.17));
    }
    f.receiveShadow = true; f.frustumCulled = false;
    grup.add(f);
  }

  // --- Çimen: kameranın önünde dolaşan tek yama. Kamera ilerledikçe arkada kalan öne sarılır. ---
  {
    const g = new THREE.InstancedBufferGeometry(), yer = new Float32Array(A.cim * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.55, 0, 0.32, 0.55, 0, 0, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(5).fill([0, 1, 0]).flat(), 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    for (let i = 0; i < yer.length; i++) yer[i] = r();
    g.setAttribute('yer', new THREE.InstancedBufferAttribute(yer, 4)); g.instanceCount = A.cim;
    const m = new THREE.Mesh(g, yamala(new THREE.MeshStandardMaterial({roughness: 0.8, side: THREE.DoubleSide}), ortak, {
      koseBas: 'attribute vec4 yer; varying float vBoy; varying float vTon;',
      kose: `
        const float B = 34.0;
        vec2 on = -vec2(viewMatrix[0][2], viewMatrix[2][2]); on = on / max(length(on), 1e-3);
        vec2 mrk = cameraPosition.xz + on * B * 0.42;
        vec2 xz = mrk + mod(yer.xy * B - mrk + B * 0.5, B) - B * 0.5;
        float sinir = step(abs(xz.x), 89.0) * step(-112.0, xz.y) * step(xz.y, 42.0) * step(1.35, length(xz));
        float kenar = 1.0 - smoothstep(0.32, 0.5, distance(xz, mrk) / B);
        vec3 wp = vec3(xz.x, 0.0, xz.y); ${RUZGAR}
        float boy = (0.10 + yer.w * yer.w * 0.26) * kenar * sinir, a = yer.z * 6.283;
        vec3 yrl = vec3(position.x * 0.028, position.y * boy, 0.0);
        yrl.xz = vec2(yrl.x * cos(a), yrl.x * sin(a)) + vec2(cos(a * 3.0), sin(a * 3.0)) * position.y * position.y * boy * 0.35;
        yrl.xz += vec2(0.55, 0.3) * es * position.y * position.y * boy;
        transformed = wp + yrl; vBoy = position.y; vTon = fract(yer.w * 7.31);`,
      parcaBas: 'varying float vBoy; varying float vTon;',
      renk: 'diffuseColor.rgb = mix(vec3(0.030, 0.062, 0.012), mix(vec3(0.13, 0.24, 0.035), vec3(0.26, 0.27, 0.07), vTon), vBoy);',
      normal: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);',      // iki yüzü de gökten aydınlansın
      isik: 'outgoingLight += diffuseColor.rgb * vec3(1.6, 1.3, 0.5) * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 3.0) * 1.3 * vBoy;',
    }));
    m.receiveShadow = true; m.frustumCulled = false;
    grup.add(m);
  }

  // --- Ağaçlar: yamaçta ladin ve yuvarlak tepeli ağaçlar ---
  {
    const bozuk = (g, m, yuvarlak = false) => {                       // düzgün şekli hafifçe boz: doğal görünsün
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 1 + (fbm(x * 1.7 + y * 2.1 + 20, z * 1.7 - y + 50, 3) - 0.45) * m;
        a.setXYZ(i, x * k, y * (1 + (k - 1) * 0.5), z * k);
      }
      // Köşeli görünmesin: normaller yüzeyden değil merkezden dışarı baksın.
      if (yuvarlak) for (let i = 0; i < a.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(a, i).normalize(); g.attributes.normal.setXYZ(i, v.x, v.y, v.z); }
      else g.computeVertexNormals();
      return g;
    };
    const ladin = [[new THREE.CylinderGeometry(0.16, 0.28, 2, 6).translate(0, 1, 0), 0x4a3524]];
    for (let i = 0; i < 6; i++) ladin.push([bozuk(new THREE.ConeGeometry(2.0 - i * 0.29, 2.5, 11, 2), 0.7).translate(0, 2.1 + i * 1.25, 0), [0x16301a, 0x1a3a1e, 0x1f4222, 0x244b26, 0x2a542a, 0x32602f][i]]);
    const top = [[new THREE.CylinderGeometry(0.18, 0.3, 3, 6).translate(0, 1.5, 0), 0x5b4530]];
    for (const [x, y, z, b, c] of [[0, 4.6, 0, 2.0, 0x3a6426], [1.3, 3.9, 0.5, 1.4, 0x31571f], [-1.2, 4.0, -0.5, 1.5, 0x44702b], [0.2, 5.9, -0.3, 1.3, 0x54822f]])
      top.push([bozuk(new THREE.IcosahedronGeometry(b, 2), 1.1, true).translate(x, y, z), c]);
    const kume = {0: [], 1: []};
    for (let d = 0; d < A.agac * 40 && kume[0].length + kume[1].length < A.agac; d++) {
      const a = r() * 6.283, u = 95 + r() * r() * 420, x = Math.cos(a) * u, z = oz + Math.sin(a) * u, y = yukseklik(x, z);
      if (y < 1.5 || y > 120 || fbm(x * 0.017 + 5, z * 0.017 + 70, 3) < 0.44 - (y > 45 ? 0.1 : 0)) continue;
      kume[r() < 0.45 + y / 110 ? 0 : 1].push([x, y - 0.3, z, 0.75 + r() * 0.9, r() * 6.283]);
    }
    [ladin, top].forEach((pr, t) => {
      const l = kume[t], m = new THREE.InstancedMesh(birlestir(pr), yamala(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.9}), ortak, {
        renk: 'float an2 = texture2D(uGurultu, (vDunya.xz + vDunya.y * vec2(0.8, -0.6)) * 0.55).b; diffuseColor.rgb *= 0.25 + 1.5 * an2 * an2 * 1.6;',
        isik: 'outgoingLight += diffuseColor.rgb * vec3(1.3, 1.0, 0.4) * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 4.0);',
      }), l.length);
      l.forEach(([x, y, z, b, a], i) => {
        m.setMatrixAt(i, mat4.compose(p.set(x, y, z), q.setFromEuler(e.set(0, a, 0)), s.set(b, b * (0.9 + r() * 0.35), b)));
        m.setColorAt(i, renk.setRGB(0.8 + r() * 0.5, 0.85 + r() * 0.35, 0.8 + r() * 0.2));
      });
      m.frustumCulled = false;
      grup.add(m);
    });
  }

  // --- Yamaçtaki köy evleri: taş temel, beyaz duvar, kiremit çatı ---
  {
    const kutu = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), pr = [
      [kutu(8.2, 8, 7.2, 0, -2.4, 0), 0x77726a], [kutu(8, 5, 7, 0, 4, 0), 0xe6dfd0],
      [new THREE.ConeGeometry(6.9, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.9).translate(0, 7.8, 0), 0x9c3f26],
      [kutu(0.8, 2, 0.8, 2, 8.4, 0.6), 0x8a8078], [kutu(5, 0.2, 1.4, 0, 4.1, 4.1), 0x6a4a2e], [kutu(5, 0.1, 0.1, 0, 5, 4.75), 0x6a4a2e]];
    for (const y of [2.7, 5.2]) for (const x of [-2.6, 0, 2.6]) for (const z of [-3.52, 3.52]) pr.push([kutu(1.1, 1.4, 0.1, x, y, z), 0x2c3a44]);
    const yerler = [];
    for (let d = 0; d < 4000 && yerler.length < 13; d++) {
      const a = r() * 6.283, u = 105 + r() * 150, x = Math.cos(a) * u, z = oz + Math.sin(a) * u, y = yukseklik(x, z);
      if (y < 4 || y > 42 || yerler.some(k => Math.hypot(k[0] - x, k[2] - z) < 26)) continue;
      yerler.push([x, y + 0.6, z, Math.atan2(-x, oz - z) + (r() - 0.5) * 0.7]);
    }
    const m = new THREE.InstancedMesh(birlestir(pr), yamala(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.85}), ortak), yerler.length);
    yerler.forEach(([x, y, z, a], i) => m.setMatrixAt(i, mat4.compose(p.set(x, y, z), q.setFromEuler(e.set(0, a, 0)), s.setScalar(0.9 + r() * 0.3))));
    m.frustumCulled = false;
    grup.add(m);
  }

  // --- Karadeniz: dalga normalleri, gökyüzü yansıması ve güneş parıltısı ---
  const deniz = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: ortak, fog: false,
    vertexShader: 'varying vec3 vDunya; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vDunya = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vDunya;\n${GLSL}
      void main(){
        vec2 w = vDunya.xz; float u = length(vDunya - cameraPosition);
        vec2 a = texture2D(uGurultu, w * 0.021 + uT * vec2(0.006, 0.004)).gb - 0.5, b = texture2D(uGurultu, w * 0.067 - uT * vec2(0.008, -0.005)).bg - 0.5;
        vec3 n = normalize(vec3((a + b) * 0.42, 1.0).xzy);
        vec3 v = normalize(vDunya - cameraPosition), y = reflect(v, n); y.y = abs(y.y);
        float fr = 0.03 + 0.97 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
        vec3 c = mix(vec3(0.010, 0.070, 0.085), gokRenk(y), fr);
        c += vec3(1.0, 0.70, 0.38) * pow(max(dot(y, uGunes), 0.0), 220.0) * 9.0;
        gl_FragColor = vec4(sisle(c, vDunya), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  deniz.position.set(0, DENIZ_Y, oz); deniz.renderOrder = 3;
  grup.add(deniz);

  // --- Vadide süzülen sis kümeleri: hep kameraya dönük, yumuşak kenarlı ---
  {
    const g = new THREE.InstancedBufferGeometry(), yer = [], boy = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < A.sis; i++) {
      const a = 2.2 + i / A.sis * 4.0 + r() * 0.2, u = 170 + r() * 190, x = Math.cos(a) * u, z = oz + Math.sin(a) * u;
      yer.push(x, Math.max(yukseklik(x, z), 0) * 0.75 + 14 + r() * 16, z); boy.push(75 + r() * 70, 11 + r() * 11, r());
    }
    g.setAttribute('yer', new THREE.InstancedBufferAttribute(new Float32Array(yer), 3));
    g.setAttribute('boy', new THREE.InstancedBufferAttribute(new Float32Array(boy), 3)); g.instanceCount = A.sis;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: ortak, transparent: true, depthWrite: false, fog: false,
      vertexShader: `attribute vec3 yer; attribute vec3 boy; uniform float uT; varying vec2 vUv2; varying float vR; varying vec3 vDunya;
        void main(){
          vUv2 = position.xy; vR = boy.z;
          vec3 c = yer + vec3(sin(uT * 0.02 + boy.z * 6.28) * 22.0, 0.0, cos(uT * 0.017 + boy.z * 9.0) * 14.0);
          vec3 bak = normalize(vec3(cameraPosition.x - c.x, 0.0, cameraPosition.z - c.z)), sag = vec3(bak.z, 0.0, -bak.x);
          vDunya = c + sag * position.x * boy.x + vec3(0.0, position.y * boy.y, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(vDunya, 1.0);
        }`,
      fragmentShader: `varying vec2 vUv2; varying float vR; varying vec3 vDunya;\n${GLSL}
        void main(){
          float n = texture2D(uGurultu, vUv2 * vec2(0.45, 0.16) + vR * 7.0 + uT * 0.0025).r * 0.6 + texture2D(uGurultu, vUv2 * vec2(1.1, 0.4) + vR - uT * 0.004).g * 0.4;
          float a = smoothstep(1.0, 0.1, length(vUv2)) * smoothstep(0.28, 0.72, n) * 0.72;
          vec3 v = normalize(vDunya - cameraPosition);
          gl_FragColor = vec4(gokRenk(normalize(vec3(v.x, 0.03, v.z))) * 1.08, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = 5;
    grup.add(m);
  }

  // --- Kuşlar: iki üçgen kanat, daire çizerek uçar ---
  {
    const g = new THREE.InstancedBufferGeometry(), t = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.35, 0, 0, 0.35, -1.3, 0, 0.12, 0, 0, -0.35, 1.3, 0, 0.12, 0, 0, 0.35], 3));
    for (let i = 0; i < 11; i++) t.push(r(), r(), r());
    g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(t), 3)); g.instanceCount = 11;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: ortak, side: THREE.DoubleSide, fog: false,
      vertexShader: `attribute vec3 t; uniform float uT; varying vec3 vDunya;
        void main(){
          float a = uT * (0.10 + t.x * 0.04) + t.x * 1.1 + floor(t.y * 2.0) * 2.6, R = 42.0 + t.y * 26.0;
          float kanat = sin(uT * (7.0 + t.z * 2.0) + t.x * 20.0) * smoothstep(-0.3, 0.5, sin(uT * 0.6 + t.z * 6.0));
          vec3 p = position; p.y += abs(p.x) * (0.18 + kanat * 0.5);
          vec2 sag = vec2(cos(a), sin(a)), ileri = vec2(-sin(a), cos(a));
          vDunya = vec3(25.0, 24.0 + t.z * 12.0, -75.0) + vec3(sag.x * (R + p.x) - ileri.x * p.z, p.y, sag.y * (R + p.x) - ileri.y * p.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(vDunya, 1.0);
        }`,
      fragmentShader: `varying vec3 vDunya;\n${GLSL}
        void main(){ gl_FragColor = vec4(sisle(vec3(0.035), vDunya), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false;
    grup.add(m);
  }

  return {
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: 0xffd2a0, gunesGuc: 4.2, golge: A.golge, pozlama: 0.86,
    guncelle(gecen) { ortak.uT.value += gecen; },
    // Kapı, halka gibi oyun nesneleri de aynı sise girsin.
    sisle(m) { return yamala(m, ortak); },
    bosalt() {
      grup.traverse(n => { n.geometry?.dispose(); n.material?.dispose(); if (n.isInstancedMesh) n.dispose(); });
      for (const d of dokular) d.dispose();
      cevre.dispose();
    },
  };
}

// --- Son işlemler (yalnızca yüksek kalite): parlama, güneş ışınları, renk tonu. ---
// Sahne önce ekran dışına geniş ışık aralığıyla çizilir; parlak yerler küçültülüp büyütülerek taşırılır.
export function islemeKur(cizici) {
  const yari = {type: THREE.HalfFloatType, depthBuffer: false};
  const ana = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4});
  const kat = [0, 1, 2, 3, 4].map(() => new THREE.WebGLRenderTarget(1, 1, yari)), isin = new THREE.WebGLRenderTarget(1, 1, yari);
  const kose = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const malz = (parca, uniforms, ek = {}) => new THREE.ShaderMaterial({vertexShader: kose, fragmentShader: 'varying vec2 v; uniform sampler2D a; uniform vec2 p;\n' + parca,
    uniforms: {a: {value: null}, p: {value: new THREE.Vector2()}, ...uniforms}, depthTest: false, depthWrite: false, ...ek});
  const sec = malz(`uniform vec2 esik; void main(){ vec3 c = min(texture2D(a, v).rgb, vec3(24.0)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(esik.x, esik.y, l), 1.0); }`, {esik: {value: new THREE.Vector2()}});
  const kucult = malz(`void main(){ gl_FragColor = 0.25 * (texture2D(a, v + p) + texture2D(a, v - p) + texture2D(a, v + vec2(p.x, -p.y)) + texture2D(a, v + vec2(-p.x, p.y))); }`);
  const buyut = malz(`void main(){ vec4 c = texture2D(a, v) * 4.0;
    c += 2.0 * (texture2D(a, v + vec2(p.x, 0.0)) + texture2D(a, v - vec2(p.x, 0.0)) + texture2D(a, v + vec2(0.0, p.y)) + texture2D(a, v - vec2(0.0, p.y)));
    c += texture2D(a, v + p) + texture2D(a, v - p) + texture2D(a, v + vec2(p.x, -p.y)) + texture2D(a, v + vec2(-p.x, p.y)); gl_FragColor = c / 16.0; }`, {}, {blending: THREE.AdditiveBlending, transparent: true});
  const isinM = malz(`uniform vec2 g; uniform float guc; void main(){ vec2 d = (g - v) / 28.0 * 0.9, k = v; vec3 t = vec3(0.0); float s = 1.0;
    for (int i = 0; i < 28; i++) { t += min(texture2D(a, k).rgb, vec3(5.0)) * s; k += d; s *= 0.94; } gl_FragColor = vec4(t / 28.0 * guc, 1.0); }`, {g: {value: new THREE.Vector2()}, guc: {value: 0}});
  const son = malz(`uniform sampler2D b; uniform sampler2D c; uniform float guc; void main(){
    vec3 r = texture2D(a, v).rgb + texture2D(b, v).rgb * guc + texture2D(c, v).rgb;
    float l = dot(r, vec3(0.2126, 0.7152, 0.0722)); r = mix(vec3(l), r, 1.12);
    r *= mix(vec3(0.95, 0.99, 1.06), vec3(1.03, 1.0, 0.96), smoothstep(0.05, 0.7, l));        // gölge serin, ışık sıcak
    vec2 q = v - 0.5; r *= 1.0 - dot(q, q) * 0.55;
    gl_FragColor = vec4(max(r, 0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;   // gökyüzünde bant olmasın
  }`, {b: {value: null}, c: {value: null}, guc: {value: 0}});
  const sahne = new THREE.Scene(), kam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), levha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sec);
  levha.frustumCulled = false; sahne.add(levha);
  const gecir = (m, kaynak, hedef) => {
    levha.material = m; m.uniforms.a.value = kaynak.texture; m.uniforms.p.value.set(1 / kaynak.width, 1 / kaynak.height);
    cizici.setRenderTarget(hedef); cizici.render(sahne, kam);
  };
  const b = new THREE.Vector2(), g = new THREE.Vector3();
  return {
    // kutular: bölünmüş ekranda [{r, kam, hazirla}], tek görüntüde null. Bölünmüşte de aynı yoldan
    // çizilir: başka yola geçmek bütün malzemeleri yeniden derletir, uçuş ortasında ekran donardı.
    ciz(asil, kamera, {gunesYon, parlama = {}}, kutular = null, olcek = 1) {
      const {esik = [1.7, 5], guc = 0.055, isin: isinGuc = 0.3} = parlama;
      sec.uniforms.esik.value.set(...esik); son.uniforms.guc.value = guc;
      cizici.getDrawingBufferSize(b);
      if (ana.width !== b.x || ana.height !== b.y) {
        ana.setSize(b.x, b.y);
        kat.forEach((k, i) => k.setSize(Math.max(1, b.x >> i + 1), Math.max(1, b.y >> i + 1)));
        isin.setSize(Math.max(1, b.x >> 2), Math.max(1, b.y >> 2));
      }
      ana.scissorTest = false; ana.viewport.set(0, 0, b.x, b.y);
      if (kutular) {
        cizici.setRenderTarget(ana); cizici.clear();
        ana.scissorTest = true;
        for (const {r, hazirla} of kutular) {
          const kam = hazirla(), y = b.y - (r.y + r.boy) * olcek;
          ana.viewport.set(r.x * olcek, y, r.en * olcek, r.boy * olcek); ana.scissor.copy(ana.viewport);
          cizici.setRenderTarget(ana); cizici.render(asil, kam);
        }
        ana.scissorTest = false; ana.viewport.set(0, 0, b.x, b.y);
      } else { cizici.setRenderTarget(ana); cizici.render(asil, kamera); }
      gecir(sec, ana, kat[0]);
      for (let i = 1; i < 5; i++) gecir(kucult, kat[i - 1], kat[i]);
      // Işınlar: güneş ekrandaysa parlak yerleri ona doğru sür.
      if (kutular) isinM.uniforms.guc.value = 0;                  // her bölmede güneş başka yerde: ışın yok
      else {
      g.copy(gunesYon).transformDirection(kamera.matrixWorldInverse);
      const on = -g.z;
      g.copy(gunesYon).multiplyScalar(100).add(kamera.position).project(kamera);
      isinM.uniforms.g.value.set(g.x * 0.5 + 0.5, g.y * 0.5 + 0.5);
      isinM.uniforms.guc.value = on > 0 ? isinGuc * yumusak(1.7, 0.8, Math.max(Math.abs(g.x), Math.abs(g.y))) : 0;
      }
      gecir(isinM, kat[1], isin);
      const oto = cizici.autoClear; cizici.autoClear = false;
      for (let i = 4; i > 0; i--) gecir(buyut, kat[i], kat[i - 1]);
      cizici.autoClear = oto;
      son.uniforms.b.value = kat[0].texture; son.uniforms.c.value = isin.texture;
      gecir(son, ana, null);
    },
    bosalt() { for (const x of [ana, isin, ...kat, sec, kucult, buyut, isinM, son, levha.geometry]) x.dispose(); },
  };
}
