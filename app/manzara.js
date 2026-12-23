// Ayrıntılı manzaraların ortak çekirdeği: gürültü dokusu, malzeme yaması, geometri birleştirme, son işlemler.
// Hazır model ya da resim yok, her şey hesaplanır: indirme büyümez, lisans derdi olmaz.
// Kural: çarpışma ucus.js'teki kutulardır, manzaralar yalnızca görüntü. Gördüğün şey çarptığın şeydir.
import * as THREE from './three.module.min.js';

// Tohumlu rastgele sayı: her cihazda aynı manzara.
export function tohumlu(a) {
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const yumusak = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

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
// Three.js'in hazır (ışık ve gölgeyi bilen) malzemesine kendi rengimizi, rüzgârı ve sisi ekler.
// glsl: gokRenk() ve sisle() işlevleri (her manzaranın havası farklı).
export function yamala(m, ortak, {kose = '', koseBas = '', renk = '', puruz = '', normal = '', isik = '', parcaBas = '', ek = {}, glsl} = {}) {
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
