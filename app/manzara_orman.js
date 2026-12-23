// Orman: yüksek kayınların altında sabah. Gövdeler ucus.js'teki çarpışma kutuları; taçlar 9 m'nin üstünde
// (kutu orada biter, yapraklar çarpmaz). Eğreltiler yumuşak bitkidir, çarpışması yoktur.
// Yaprakların gölgesi bir kez çizilen ışık haritasından okunur: nokta güneş yönünde yere izdüşürülür.
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';
import {GOLGELE, SON, bosaltYap, cevreYap, fbm, gokYap, kapiParla, kuslar, levha, serp, tac, yaprakKumesi, yaprakMalz, yumusak, zerre} from './manzara_arac.js';

const AYAR = {
  orta:   {uzak: 150, kart: 60,  egrelti: 260, ot: 3000,  tas: 70,  huzme: 12, zerre: 120, arazi: 60,  golge: 1024},
  yuksek: {uzak: 420, kart: 130, egrelti: 900, ot: 14000, tas: 200, huzme: 30, zerre: 420, arazi: 110, golge: 2048},
};
const GUNES = new THREE.Vector3(0.42, 0.70, -0.58).normalize(), BOY = 240;
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform sampler2D uIsik; uniform float uT;
vec3 gokRenk(vec3 d){
  float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0);
  vec3 c = mix(vec3(0.60, 0.70, 0.52), vec3(0.30, 0.50, 0.66), smoothstep(0.05, 0.7, h));
  return c + vec3(1.0, 0.86, 0.50) * (pow(g, 6.0) * 0.30 + pow(g, 60.0) * 0.8);
}
vec3 sisle(vec3 renk, vec3 p){
  vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  float f = 1.0 - exp(-max(u - 6.0, 0.0) * 0.0105), g = max(dot(v, uGunes), 0.0);
  return mix(renk, mix(vec3(0.20, 0.285, 0.175), vec3(0.62, 0.62, 0.34), pow(g, 3.0)) + vec3(0.05, 0.07, 0.05) * smoothstep(0.0, 0.5, v.y), clamp(f, 0.0, 1.0));
}
float gunesVar(vec3 p, vec3 n){
  vec2 q = p.xz - uGunes.xz / uGunes.y * max(p.y, 0.0);
  float s = texture2D(uIsik, (q + sin(uT * 0.7 + p.zx * 0.2) * 0.10) / ${BOY.toFixed(1)} + 0.5).r;
  return mix(s, 1.0, smoothstep(9.0, 15.0, p.y));
}`;

export function ormanKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), r = tohumlu(321), gur = gurultuDokusu(), yap = yaprakKumesi();
  const yakin = H.engeller.filter(e => e.gorsel === 'agac'), yuk = (x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)) - 64; return d <= 0 ? 0 : yumusak(0, 70, d) * (5 + 20 * fbm(x * 0.018 + 4, z * 0.018)); };

  // --- Ağaçların yeri: içeride çarpışma kutuları, dışarıda yalnızca süs ---
  const agac = yakin.map(e => [e.x, 0, e.z, r() * 6.28, 1]);
  for (let d = 0; d < 9000 && agac.length < yakin.length + A.uzak; d++) {
    const a = r() * 6.283, u = 62 + r() ** 1.3 * 95, x = Math.cos(a) * u * 1.1, z = Math.sin(a) * u * 1.1;
    if (Math.max(Math.abs(x), Math.abs(z)) < 63 || agac.some(k => Math.hypot(k[0] - x, k[2] - z) < 3.2)) continue;
    agac.push([x, yuk(x, z) - 0.1, z, r() * 6.28, 0.95 + r() * 0.35]);
  }

  // --- Işık haritası: taçların yere düşen gölgesi, aralarında güneş lekeleri ---
  const N = 768, tuval = document.createElement('canvas'), x = tuval.getContext('2d', {willReadFrequently: true}), px = v => (v / BOY + 0.5) * N;
  tuval.width = tuval.height = N;
  x.fillStyle = '#fff'; x.fillRect(0, 0, N, N);
  for (const [ax, ay, az] of agac) for (let i = 0; i < 46; i++) {
    const h = 9.5 + r() * 6 + ay, a = r() * 6.283, u = Math.sqrt(r()) * 4.4, b = (0.35 + r() * 0.75) / BOY * N;
    x.fillStyle = `rgba(0,0,0,${0.35 + r() * 0.4})`;
    x.beginPath(); x.ellipse(px(ax - GUNES.x / GUNES.y * h + Math.cos(a) * u), px(az - GUNES.z / GUNES.y * h + Math.sin(a) * u), b * 1.2, b, a, 0, 6.283); x.fill();
  }
  x.lineCap = 'round';
  for (const [ax, , az] of agac) { x.strokeStyle = 'rgba(0,0,0,0.85)'; x.lineWidth = 0.6 / BOY * N; x.beginPath(); x.moveTo(px(ax), px(az)); x.lineTo(px(ax - GUNES.x / GUNES.y * 10), px(az - GUNES.z / GUNES.y * 10)); x.stroke(); }
  const isikVeri = x.getImageData(0, 0, N, N).data, isikOku = (a, b) => isikVeri[(Math.min(N - 1, Math.max(0, Math.round(px(b)))) * N + Math.min(N - 1, Math.max(0, Math.round(px(a))))) * 4] / 255;
  const isikH = new THREE.CanvasTexture(tuval); isikH.flipY = false; isikH.anisotropy = 4;
  const dokular = [gur, yap, isikH], ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uIsik: {value: isikH}, uT: {value: 0}};
  const yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL}), golgeli = (m, o = {}) => yama(m, {...o, isik: GOLGELE + (o.isik || '')});

  grup.add(gokYap(ortak, GLSL, 'c = mix(c, vec3(0.20, 0.285, 0.175), smoothstep(0.30, 0.0, d.y));'));

  // --- Zemin: yosun, kuru yaprak, toprak ---
  {
    const n = A.arazi, poz = [], ind = [], yay = u => Math.sign(u) * (Math.abs(u) * 90 + Math.abs(u) ** 3 * 110);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const X = yay(i / n * 2 - 1), Z = yay(j / n * 2 - 1); poz.push(X, yuk(X, Z), Z);
      if (i < n && j < n) { const a = j * (n + 1) + i; ind.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setIndex(ind); g.computeVertexNormals();
    const m = new THREE.Mesh(g, golgeli(new THREE.MeshStandardMaterial({roughness: 0.95, envMapIntensity: 0.7}), {
      parcaBas: 'float yerY(vec2 w){ return texture2D(uGurultu, w * 0.9).b * 0.05 + texture2D(uGurultu, w * 0.21).b * 0.09; }',
      renk: `
        vec2 w = vDunya.xz; float uzak = length(vDunya - cameraPosition), yk = 1.0 - smoothstep(10.0, 34.0, uzak);
        float n1 = texture2D(uGurultu, w * 0.025).r, n2 = texture2D(uGurultu, w * 0.13).g, n3 = texture2D(uGurultu, w * 0.8).b;
        // Dökülmüş yapraklar: küçük hücrelerde rastgele yönlü lekeler
        vec2 yh = w * 5.5, yi = floor(yh), yf = fract(yh) - 0.5; float rs = fract(sin(dot(yi, vec2(12.9, 78.2))) * 4375.5), ac = rs * 6.283; yf = mat2(cos(ac), sin(ac), -sin(ac), cos(ac)) * yf;
        float yp = smoothstep(0.42, 0.34, length(yf * vec2(1.0, 2.0))) * step(0.35, rs);
        vec3 toprak = mix(vec3(0.075, 0.048, 0.028), vec3(0.135, 0.085, 0.045), n3);
        toprak = mix(toprak, mix(vec3(0.24, 0.12, 0.04), vec3(0.34, 0.21, 0.08), fract(rs * 7.0)), yp * yk * 0.8 + (1.0 - yk) * 0.3);
        vec3 yosun = mix(vec3(0.040, 0.085, 0.016), vec3(0.125, 0.185, 0.030), n3 * 0.6 + n2 * 0.4);
        diffuseColor.rgb = mix(toprak, yosun, smoothstep(0.42, 0.58, n1 * 0.55 + n2 * 0.45 + (n3 - 0.5) * 0.15));`,
      normal: `float h0 = yerY(w), ince = 1.0 - smoothstep(10.0, 45.0, uzak);
        normal = normalize(normal - (viewMatrix * vec4(yerY(w + vec2(0.04, 0.0)) - h0, 0.0, yerY(w + vec2(0.0, 0.04)) - h0, 0.0)).xyz / 0.04 * ince);`,
    }));
    m.receiveShadow = true; m.renderOrder = 2;
    grup.add(m);
  }

  // --- Ağaçlar ---
  {
    const g = new THREE.CylinderGeometry(0.17, 0.36, 15, 14, 14, true).translate(0, 7.5, 0), t = g.attributes.position;
    for (let i = 0; i < t.count; i++) {                                                  // kök yayılması, hafif boğumlar (yarıçap 0,4 m kutuyu aşmaz)
      const X = t.getX(i), y = t.getY(i), Z = t.getZ(i), a = Math.atan2(Z, X), k = 1 + 0.35 * Math.exp(-y * 3) * (0.6 + 0.4 * Math.sin(a * 5)) + (fbm(Math.cos(a) * 1.5 + 7, y * 0.5) - 0.5) * 0.18;
      t.setXYZ(i, X * k, y, Z * k);
    }
    g.computeVertexNormals();
    const dal = [[g, 0xffffff]];
    for (let i = 0; i < 7; i++) { const a = i * 2.4, e = 0.7 + r() * 0.3, h = 8.8 + i * 0.75, u = 2.6 + r(); dal.push([new THREE.CylinderGeometry(0.03, 0.09, u, 5).translate(0, u / 2, 0).rotateZ(-e).rotateY(a).translate(0, h, 0), 0xffffff]); }
    serp(grup, birlestir(dal), golgeli(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.95}), {
      parcaBas: 'float kabukY(vec3 p){ float u = atan(vNd.z, vNd.x) * 0.38; return texture2D(uGurultu, vec2(u * 1.6 + p.x * 0.3, p.y * 0.16)).b * 0.6 + texture2D(uGurultu, vec2(u * 3.7 + p.z * 0.3, p.y * 0.5)).b * 0.4; }',
      renk: `
        float ky = kabukY(vDunya), ys = texture2D(uGurultu, vec2(vDunya.x + vDunya.z, vDunya.y) * 0.23).g; vec3 kn = normalize(vNd);
        diffuseColor.rgb *= mix(vec3(0.085, 0.066, 0.048), vec3(0.30, 0.255, 0.20), smoothstep(0.30, 0.68, ky));
        float yos = smoothstep(0.35, 0.75, ys + 0.45 * smoothstep(3.0, 0.0, vDunya.y) + 0.22 * dot(kn, vec3(-0.6, 0.0, 0.8)) - 0.05);              // kuzey yüzünde yosun
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.085, 0.016), vec3(0.13, 0.19, 0.035), ky), yos * 0.85);
        diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(-0.1, 0.9, vDunya.y);`,
      normal: 'normal = kabart(normal, -vViewPosition, ky * 0.05 * (1.0 - smoothstep(6.0, 22.0, length(vDunya - cameraPosition))));',
    }), agac.map(a => [...a, 0xffffff]));
    const ton = () => { const k = 0.8 + r() * 0.45; return r() < 0.14 ? [1.45 * k, 1.1 * k, 0.4 * k] : [0.85 * k, k, 0.6 * k]; };
    serp(grup, tac(A.kart, 3.9, 3.0, 2.0, r).translate(0, 12.6, 0), yaprakMalz(golgeli, yap, {arka: 1.1, renk: 'diffuseColor.rgb *= 0.55 + 0.55 * smoothstep(9.0, 15.0, vDunya.y);'}), agac.map(a => [...a, ton()]));
  }

  // --- Alt bitki örtüsü ---
  const bos = (X, Z, d) => Math.hypot(X, Z) > d && !yakin.some(e => Math.abs(e.x - X) < 0.5 && Math.abs(e.z - Z) < 0.5);
  const sac = (n, kume, yap2) => { const l = []; for (let d = 0; d < n * 12 && l.length < n; d++) { const X = (r() * 2 - 1) * 78, Z = (r() * 2 - 1) * 78; if (bos(X, Z, 2.4) && fbm(X * 0.09 + kume, Z * 0.09) > 0.5) l.push(yap2(X, yuk(X, Z), Z)); } return l; };
  {
    // Eğrelti: kavisli dallar, iki yanda küçülen yaprakçıklar
    const poz = [], nor = [], ren = [], v = (a, u, w, y, k) => { const c = Math.cos(a), s = Math.sin(a); poz.push(c * u - s * w, y, s * u + c * w); nor.push(-c * 0.35, 0.9, -s * 0.35); ren.push(k, k, k); };
    for (let d = 0; d < 8; d++) {
      const a = d / 8 * 6.283 + r() * 0.4, L = 0.75 + r() * 0.35, yk = t => 0.72 * L * Math.sin(t * 2.3) * 0.9 + 0.02, n = 11;
      for (let i = 1; i <= n; i++) for (const s of [-1, 1]) {
        const t = i / (n + 0.6), u = t * L, w = 0.24 * L * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) * s, y = yk(t), k = 0.55 + 0.5 * t;
        v(a, u - 0.028, 0, y, k * 0.8); v(a, u + 0.035, 0, y, k * 0.8); v(a, u + 0.05, w, y - 0.05, k * 1.15);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(ren, 3));
    const YUMUSAK = {kose: 'transformed.x += sin(uT * 1.6 + instanceMatrix[3].x * 2.0 + instanceMatrix[3].z) * 0.05 * position.y;', normal: 'normal = normalize((viewMatrix * vec4(normalize(vNd), 0.0)).xyz);'};
    const GECIR = 'outgoingLight += diffuseColor.rgb * vec3(1.5, 1.3, 0.4) * gunesVar(vDunya, vNd) * (0.35 + 1.4 * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 2.0));';
    serp(grup, g, golgeli(new THREE.MeshStandardMaterial({vertexColors: true, side: THREE.DoubleSide, roughness: 0.7}), {...YUMUSAK, isik: GECIR}),
      sac(A.egrelti, 3, (X, y, Z) => [X, y, Z, r() * 6.28, 0.6 + r() * 0.65, [0.085 + r() * 0.05, 0.20 + r() * 0.09, 0.035]]), {egik: 0.2, r});
    const og = new THREE.BufferGeometry(), op = [], on = [];
    for (let i = 0; i < 5; i++) { const a = i * 1.3, X = Math.cos(a), Z = Math.sin(a), h = 0.14 + r() * 0.16; op.push(-Z * 0.012 + X * 0.03, 0, X * 0.012 + Z * 0.03, Z * 0.012 + X * 0.03, 0, -X * 0.012 + Z * 0.03, X * h * 0.7, h, Z * h * 0.7); for (let k = 0; k < 3; k++) on.push(0, 1, 0); }
    og.setAttribute('position', new THREE.Float32BufferAttribute(op, 3)); og.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3));
    serp(grup, og, golgeli(new THREE.MeshStandardMaterial({side: THREE.DoubleSide, roughness: 0.8}), {...YUMUSAK, isik: GECIR}),
      sac(A.ot, 40, (X, y, Z) => [X, y, Z, r() * 6.28, 0.7 + r() * 0.9, [0.10 + r() * 0.07, 0.17 + r() * 0.08, 0.03]]));
    // Yosunlu taşlar ve kırmızı mantarlar: ağaç diplerinde
    const tas = new THREE.IcosahedronGeometry(0.3, 2), t = tas.attributes.position;
    for (let i = 0; i < t.count; i++) { const X = t.getX(i), y = t.getY(i), Z = t.getZ(i), k = 0.65 + 0.7 * fbm(X * 3 + 11, Z * 3 + y * 4 + 5); t.setXYZ(i, X * k * 1.3, y * k * 0.7, Z * k); }
    tas.computeVertexNormals();
    const dip = (u0, u1) => { const e = yakin[Math.floor(r() * yakin.length)], a = r() * 6.283, u = u0 + r() * u1; return [e.x + Math.cos(a) * u, 0, e.z + Math.sin(a) * u]; };
    serp(grup, tas, golgeli(new THREE.MeshStandardMaterial({roughness: 0.95}), {renk: `float tn = texture2D(uGurultu, vDunya.xz * 0.9 + vDunya.y).b;
      diffuseColor.rgb *= mix(vec3(0.17, 0.165, 0.15) * (0.6 + tn), mix(vec3(0.05, 0.095, 0.016), vec3(0.14, 0.21, 0.035), tn), smoothstep(0.15, 0.6, normalize(vNd).y + (tn - 0.5) * 0.6));`}),
      Array.from({length: A.tas}, () => [...dip(0.45, 0.8), r() * 6.28, 0.5 + r() * 1.0, 0xffffff]), {egik: 0.3, r});
    const mantar = [[new THREE.CylinderGeometry(0.022, 0.032, 0.13, 8).translate(0, 0.065, 0), 0xe8dfca], [new THREE.SphereGeometry(0.085, 14, 6, 0, 6.3, 0, 1.6).scale(1, 0.75, 1).translate(0, 0.11, 0), 0xb51f12]];
    for (let i = 0; i < 7; i++) { const a = i * 2.1, u = i ? 0.055 : 0; mantar.push([new THREE.SphereGeometry(0.011, 6, 4).translate(Math.cos(a) * u, 0.11 + 0.064 * Math.sqrt(1 - (u / 0.085) ** 2), Math.sin(a) * u), 0xf4eee0]); }
    serp(grup, birlestir(mantar), golgeli(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.5})), Array.from({length: A.tas * 0.7 | 0}, () => [...dip(0.5, 0.5), r() * 6, 0.7 + r() * 0.9, 0xffffff]), {egik: 0.3, r});
  }

  // --- Işık huzmeleri: haritadaki aydınlık lekelerden güneşe doğru uzanır ---
  {
    const g = levha(), t = [];
    for (let d = 0; d < 4000 && t.length < A.huzme * 4; d++) {
      const X = (r() * 2 - 1) * 56, Z = (r() * 2 - 1) * 56;
      if ([[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([a, b]) => isikOku(X + a, Z + b) > 0.75)) t.push(X, Z, 0.5 + r() * 0.9, r());
    }
    g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(t), 4)); g.instanceCount = t.length / 4;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 t; uniform vec3 uGunes; varying vec2 k; varying float vA; varying float vT;
        void main(){ k = position.xy; vT = t.w; float u = (position.y * 0.5 + 0.5) * 21.0; vec3 y = vec3(t.x, 0.0, t.y) + uGunes * u, bak = normalize(cameraPosition - y), yan = normalize(cross(uGunes, bak));
          y += yan * position.x * t.z * (1.0 + u * 0.02); vA = smoothstep(2.5, 9.0, distance(cameraPosition.xz, t.xy)) * smoothstep(65.0, 25.0, distance(cameraPosition.xz, t.xy)); gl_Position = projectionMatrix * viewMatrix * vec4(y, 1.0); }`,
      fragmentShader: `varying vec2 k; varying float vA; varying float vT; uniform float uT; uniform sampler2D uGurultu;
        void main(){ float s = texture2D(uGurultu, vec2(k.x * 0.12 + vT * 7.0 + uT * 0.006, vT)).b, y = k.y * 0.5 + 0.5;
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.52) * smoothstep(1.0, 0.2, abs(k.x)) * smoothstep(0.25, 0.7, s) * smoothstep(0.0, 0.15, y) * smoothstep(1.0, 0.55, y) * vA * 0.20, 1.0);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 6;
    grup.add(m, zerre(ortak, A.zerre, {renk: 'vec3(1.0, 0.92, 0.60)', guc: 0.6, r}), kuslar(ortak, GLSL, {sayi: 5, merkez: [0, 19, -20], R: 24, boy: 0.35, r}));
  }

  const cevre = cevreYap(cizici, grup, {yon: GUNES, renk: 0xfff0cc, guc: 3, hemi: [0xbcd6b0, 0x40502c, 1.2], goz: [0, 3, 0], uzak: 400});
  return {
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: 0xffeec4, gunesGuc: 5.5, gokGuc: 0.9, golge: A.golge, pozlama: 1.05,
    parlama: {esik: [1.8, 6], guc: 0.03, isin: 0.25},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m, {isik: 'outgoingLight = min(outgoingLight, vec3(1.5));'}); }, kapi: kapiParla(0.6), bosalt: bosaltYap(grup, dokular, cevre),
  };
}
