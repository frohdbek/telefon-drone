// Gece turu: yağmur sonrası neon şehir. Hazır model/resim yok, hepsi hesaplanır (manzara.js gibi).
// Yakındaki binalar ucus.js'teki çarpışma kutularıdır. Lamba ve tabelalar duvara 0,9 m'den yakın durur:
// drone duvara o kadar yaklaşamadığı için görünen hiçbir şeyin içinden geçilmez.
// Kapıların ıslak yerdeki yansıması ekran ikinci kez çizilmeden bulunur: yansıyan ışının kapı
// çerçevesine uzaklığı gölgelendiricide hesaplanır (telefonda da çalışsın diye).
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';

const AYAR = {
  orta:   {uzak: 150, harita: 320, araba: 60,  isik: 2, golge: 1024},
  yuksek: {uzak: 330, harita: 512, araba: 130, isik: 4, golge: 2048},
};
const AY = new THREE.Vector3(-0.50, 0.42, -0.76).normalize();
const NEON = [0xff2a7a, 0x18c8ff, 0x8a3cff, 0xff7a18, 0x20ffa0, 0xffd040];
const RAD = Math.PI / 180;

// Gökyüzü ve pus: ufukta şehrin ışığı, tepede koyu mavi.
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
float rast(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 gokRenk(vec3 d){
  float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0);
  float yan = 0.5 + 0.5 * sin(atan(d.x, d.z) * 2.0 + 0.8);
  vec3 ufuk = mix(vec3(0.050, 0.040, 0.105), vec3(0.150, 0.050, 0.095), yan);
  return mix(vec3(0.0045, 0.0085, 0.026), ufuk, exp(-h * 4.6)) + vec3(0.10, 0.14, 0.24) * (pow(g, 24.0) * 0.32 + pow(g, 220.0) * 0.9);
}
vec3 sisle(vec3 renk, vec3 p){
  vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  float f = 1.0 - exp(-max(u - 12.0, 0.0) * 0.0040 * exp(-max(p.y, 0.0) * 0.006));
  return mix(renk, gokRenk(normalize(vec3(v.x, max(v.y, 0.02), v.z))), clamp(f, 0.0, 1.0));
}`;

// Kapı ışığı: çerçeveye uzaklık. KAPI_N yerine haritanın kapı sayısı yazılır.
const kapiGlsl = n => `
uniform vec4 uKapi[${n}]; uniform vec4 uKapiB[${n}]; uniform vec3 uKapiR[${n}]; uniform vec3 uFarP; uniform vec3 uFarD;
// q: kapının kendi düzleminde (x sağa, y yerden yukarı). b: yarım en, alt, üst.
float cerceve(vec2 q, vec3 b){
  float x = abs(q.x);
  float ayak = length(vec2(x - b.x, max(max(q.y - b.z, -q.y), 0.0)));
  float cubuk = length(vec2(max(x - b.x, 0.0), min(abs(q.y - b.z), abs(q.y - b.y))));
  return min(ayak, cubuk);
}
vec3 neonYansima(vec3 p, vec3 R, float puruz){
  vec3 t = vec3(0.0);
  for (int i = 0; i < ${n}; i++) {
    vec4 k = uKapi[i], b = uKapiB[i]; vec2 N = vec2(k.w, -b.w), sag = vec2(b.w, k.w), a = p.xz - k.xy;
    float pay = dot(R.xz, N), u = -dot(a, N) / (abs(pay) < 1e-3 ? 1e-3 : pay);
    if (u < 0.0 || u > 90.0) continue;
    float d = cerceve(vec2(dot(a + R.xz * u, sag), p.y + R.y * u), b.xyz), w = 0.13 + u * puruz * 0.20;
    t += uKapiR[i] * exp(-d * d / (w * w)) * (0.13 / w) * exp(-u * 0.02);
  }
  return t;
}
vec3 neonDagilma(vec3 p, vec3 n){
  vec3 t = vec3(0.0);
  for (int i = 0; i < ${n}; i++) {
    vec4 k = uKapi[i]; vec3 a = vec3(k.x, k.z, k.y) - p; float d2 = dot(a, a);
    if (d2 < 900.0) t += uKapiR[i] * max(dot(n, a) / sqrt(d2 + 0.01) * 0.8 + 0.2, 0.0) / (2.0 + d2);
  }
  return t;
}
vec3 far(vec3 p, vec3 n){                                  // drone'un önündeki far
  vec3 a = p - uFarP; float d = length(a); a /= max(d, 1e-3);
  return vec3(0.85, 0.93, 1.0) * smoothstep(0.86, 0.97, dot(a, uFarD)) * (0.25 + 0.75 * max(dot(n, -a), 0.0)) * 26.0 / (6.0 + d * d);
}`;

// Tabelalar: tek dokuda 8 yazı
const YAZI = ['KAHVE', 'OTEL', 'SİNEMA', 'ÇAY EVİ', 'DRONE GP', 'MÜZİK', 'PİDE', 'LUNAPARK'];
function tabelaDokusu() {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = 1024; c.height = 512;
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 512);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  YAZI.forEach((y, i) => {
    const ox = i % 2 * 512, oy = (i >> 1) * 128, r = '#' + NEON[i % NEON.length].toString(16).padStart(6, '0'), r2 = '#' + NEON[(i + 1) % NEON.length].toString(16).padStart(6, '0');
    x.save(); x.beginPath(); x.rect(ox, oy, 512, 128); x.clip();
    x.shadowColor = r2; x.shadowBlur = 14; x.strokeStyle = r2; x.lineWidth = 5; x.strokeRect(ox + 20, oy + 18, 472, 92);
    x.font = 'bold 70px "Trebuchet MS", Arial, sans-serif';
    x.shadowColor = r; x.shadowBlur = 20; x.strokeStyle = r; x.lineWidth = 7; x.strokeText(y, ox + 256, oy + 67, 430);
    x.shadowBlur = 0; x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeText(y, ox + 256, oy + 67, 430);
    x.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function geceKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), r = tohumlu(2024), c = new THREE.Color();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const n = H.kapilar.length, kEn = k => k.en ?? KAPI_EN, kBoy = k => k.boy ?? KAPI_BOY;
  const dokular = [gurultuDokusu(), tabelaDokusu()], [gur, tabela] = dokular;
  const ortak = {uGunes: {value: AY}, uGurultu: {value: gur}, uT: {value: 0},
    // uKapi: x, z, orta yükseklik, sin(yön).  uKapiB: yarım en, alt, üst, cos(yön).
    uKapi: {value: H.kapilar.map(k => new THREE.Vector4(k.x, k.z, k.y, Math.sin(k.yon * RAD)))},
    uKapiB: {value: H.kapilar.map(k => new THREE.Vector4(kEn(k) / 2 + 0.1, k.y - kBoy(k) / 2 - 0.1, k.y + kBoy(k) / 2 + 0.1, Math.cos(k.yon * RAD)))},
    uKapiR: {value: H.kapilar.map(() => new THREE.Vector3())},
    uFarP: {value: new THREE.Vector3(0, -99, 0)}, uFarD: {value: new THREE.Vector3(0, 0, -1)}};
  const KAPI = kapiGlsl(n), yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: GLSL});
  const binalar = H.engeller.filter(e => e.gorsel === 'bina');
  const parca = (...x) => x.join('\n');
  const SON = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

  // --- Gökyüzü: ay, yıldızlar, şehirden aydınlanan ince bulut ---
  const gokMalz = new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, uniforms: ortak,
    vertexShader: 'varying vec3 yon; void main(){ yon = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: parca('varying vec3 yon;', GLSL, `void main(){
      vec3 d = normalize(yon), c = gokRenk(d);
      vec3 h = floor(d * 170.0); float y = rast(h.xy + h.z * 7.13);
      c += vec3(0.75, 0.85, 1.0) * step(0.9965, y) * smoothstep(0.55, 0.05, length(fract(d * 170.0) - 0.5)) * (0.5 + 0.5 * sin(uT * 2.0 + y * 9000.0)) * smoothstep(0.08, 0.35, d.y) * 1.3;
      float a = dot(d, uGunes);
      if (a > 0.9985) { float leke = texture2D(uGurultu, d.xy * 9.0).g; c = mix(c, vec3(1.5, 1.6, 1.75) * (0.55 + 0.6 * leke), smoothstep(0.9988, 0.99905, a)); }
      if (d.y > 0.0) {
        vec2 k = d.xz / (d.y + 0.2) * 0.12 + uT * 0.0012;
        float b = texture2D(uGurultu, k).r * 0.6 + texture2D(uGurultu, k * 3.0).g * 0.4;
        c = mix(c, gokRenk(vec3(d.x, 0.12, d.z)) * 0.85 + vec3(0.10, 0.13, 0.20) * pow(max(a, 0.0), 14.0), smoothstep(0.46, 0.72, b) * 0.75 * smoothstep(0.0, 0.2, d.y));
      }
      gl_FragColor = vec4(c, 1.0);${SON}}`)});
  const gok = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), gokMalz);
  gok.frustumCulled = false; gok.renderOrder = 4;
  grup.add(gok);

  // --- Binalar: yakındakiler çarpışma kutuları, uzaktakiler yalnızca ufuk çizgisi ---
  const oz = (H.alan.zMin + H.alan.zMax) / 2, ox = (H.alan.xMin + H.alan.xMax) / 2, tum = binalar.map(b => [b.x, b.z, b.en, b.boy, b.derin, 1]);
  for (let d = 0; d < 6000 && tum.length < binalar.length + A.uzak; d++) {
    const a = r() * Math.PI * 2, u = 150 + r() ** 1.4 * 330, x = ox + Math.cos(a) * u, z = oz + Math.sin(a) * u;
    if (Math.abs(x - ox) < 142 && Math.abs(z - oz) < 142) continue;
    const merkez = Math.max(0, Math.cos(a + Math.PI / 2 + 0.25)) ** 3;                         // -z yönünde gökdelenler toplanır
    tum.push([x, z, 14 + r() * 16, 24 + r() * 46 + merkez * r() * 130, 14 + r() * 16, 0]);
  }
  const kutu = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), tohum = new Float32Array(tum.length * 2);
  tum.forEach((b, i) => tohum.set([r(), b[5]], i * 2));
  kutu.setAttribute('tohum', new THREE.InstancedBufferAttribute(tohum, 2));
  const bina = new THREE.InstancedMesh(kutu, yama(new THREE.MeshStandardMaterial({roughness: 0.6, metalness: 0}), {
    koseBas: 'attribute vec2 tohum; flat varying vec2 vTohum; varying vec3 vYer; flat varying vec3 vBoy;',
    kose: 'vTohum = tohum; vBoy = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vYer = position * vBoy;',
    parcaBas: 'flat varying vec2 vTohum; varying vec3 vYer; flat varying vec3 vBoy; float cam; vec3 isima;\n' + KAPI,
    renk: `
      vec3 bn = normalize(vNd); bool yanX = abs(bn.x) > 0.5; float su = vTohum.x, yuz = yanX ? sign(bn.x) * 3.0 : sign(bn.z) * 7.0;
      vec2 uv2 = vec2(yanX ? vYer.z : vYer.x, vYer.y); float yarim = (yanX ? vBoy.z : vBoy.x) * 0.5;
      vec2 hc = su < 0.33 ? vec2(1.7, 3.0) : su < 0.7 ? vec2(2.8, 3.3) : vec2(1.25, 3.6);
      vec2 g2 = (uv2 - vec2(0.0, 4.4)) / hc, id = floor(g2), f = fract(g2), fw = fwidth(g2);
      vec2 pay = su < 0.33 ? vec2(0.22, 0.24) : su < 0.7 ? vec2(0.05, 0.27) : vec2(0.05, 0.06);
      vec2 kn = smoothstep(pay - fw, pay + fw, f) * smoothstep(pay - fw, pay + fw, 1.0 - f);
      float yakin = 1.0 - smoothstep(0.25, 0.75, max(fw.x, fw.y)), ustu = step(4.4, uv2.y) * step(uv2.y, vBoy.y - 1.4) * step(abs(bn.y), 0.5);
      cam = kn.x * kn.y * ustu;
      float h1 = rast(id + yuz + su * 91.0), h2 = rast(id * 1.7 + yuz + su * 37.0), kat = rast(vec2(id.y, su * 71.0));
      float yanik = step(h1, 0.24 + 0.55 * step(0.86, kat));
      vec3 sicak = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.80, 0.52), h2), oda = mix(sicak, vec3(0.50, 0.74, 1.0), step(0.80, rast(vec2(su * 13.0, id.y + h2 * 0.01)) * 0.6 + h2 * 0.4));
      // Odanın içi: tavana yakın aydınlık, altta eşya karaltısı, bazen perde
      float ic = (0.35 + 0.85 * f.y) * mix(1.0, 0.35, step(f.y, 0.30 + 0.20 * rast(vec2(floor(f.x * 4.0), h1 * 50.0)))) * mix(1.0, 0.5, step(0.6, h2) * step(f.x, 0.4));
      isima = mix(sicak * 0.085, oda * yanik * ic * (0.35 + 0.9 * h2) * cam, yakin) * ustu * (vTohum.y > 0.5 ? 1.0 : 0.8);
      // Zemin kat vitrinleri
      vec2 vt = vec2(uv2.x / 3.6, uv2.y / 3.6), vf = fract(vt), vfw = fwidth(vt); float dk = rast(vec2(floor(vt.x), yuz + su * 17.0));
      float vit = smoothstep(0.05 - vfw.x, 0.05 + vfw.x, vf.x) * smoothstep(0.05 - vfw.x, 0.05 + vfw.x, 1.0 - vf.x) * step(0.35, uv2.y) * step(uv2.y, 3.1) * vTohum.y * step(abs(bn.y), 0.5);
      vec3 vr = dk < 0.3 ? vec3(1.0, 0.62, 0.30) : dk < 0.5 ? vec3(0.35, 0.80, 1.0) : dk < 0.65 ? vec3(1.0, 0.25, 0.55) : dk < 0.75 ? vec3(0.65, 0.40, 1.0) : vec3(0.03);
      // içeride raflar ve ürünler, üstte ışık şeridi, ortada kapı kasası
      vec2 rf = vec2(vf.x * 9.0, uv2.y * 2.4), ri = floor(rf); float urun = rast(ri + dk * 40.0 + floor(vt.x)), rl = step(0.16, fract(rf.y)) * step(0.12, fract(rf.x)) * step(fract(rf.y), 0.35 + 0.6 * urun);
      rl = mix(0.5, rl, 1.0 - smoothstep(0.3, 0.9, fwidth(rf.x) + fwidth(rf.y)));
      vec3 ur = mix(vr, vec3(urun, fract(urun * 7.0), fract(urun * 13.0)), 0.45);
      float kasa = smoothstep(0.012, 0.02, abs(vf.x - 0.5)) * smoothstep(0.03, 0.05, abs(uv2.y - 2.45));
      isima += (mix(vr * 0.20, ur * 0.75, rl * step(uv2.y, 2.4)) + vr * 1.1 * smoothstep(2.45, 3.1, uv2.y)) * vit * kasa;
      // Bazı binalarda köşe ve çatı neonu
      float ns = rast(vec2(su * 57.0, 3.0)); vec3 nr = ns < 0.35 ? vec3(0.05, 0.65, 1.0) : ns < 0.7 ? vec3(1.0, 0.08, 0.42) : vec3(0.50, 0.16, 1.0);
      float kos = smoothstep(yarim - 0.22, yarim - 0.14, abs(uv2.x)) * step(4.4, uv2.y), cati = smoothstep(vBoy.y - 0.55, vBoy.y - 0.45, uv2.y) * step(uv2.y, vBoy.y - 0.12);
      isima += nr * max(kos * step(0.80, su), cati * step(0.45, su)) * 2.4 * step(abs(bn.y), 0.5);
      cam = max(cam, vit);
      float kir = texture2D(uGurultu, uv2 * 0.09 + su).g;
      diffuseColor.rgb = mix(mix(vec3(0.085, 0.080, 0.088), vec3(0.13, 0.10, 0.085), step(0.5, fract(su * 7.0))) * (0.55 + 0.9 * kir), vec3(0.012, 0.016, 0.024), cam);`,
    puruz: 'roughnessFactor = mix(0.75, 0.12, cam);',
    isik: `outgoingLight += isima;
      if (vTohum.y > 0.5) {
        outgoingLight += diffuseColor.rgb * (vec3(1.0, 0.60, 0.32) * exp(-vDunya.y * 0.28) * 1.1 + neonDagilma(vDunya, bn) * 5.0 + far(vDunya, bn) * 1.5);
        if (abs(bn.y) < 0.5) outgoingLight += cam * 0.35 * neonYansima(vDunya, reflect(normalize(vDunya - cameraPosition), bn), 0.03);
      }`,
  }), tum.length);
  tum.forEach(([x, z, en, boy, derin], i) => bina.setMatrixAt(i, m4.compose(p.set(x, 0, z), q.identity(), s.set(en, boy, derin))));
  bina.castShadow = bina.receiveShadow = true; bina.frustumCulled = false;
  grup.add(bina);

  // --- Sokak lambaları: duvarın 0,55 m önünde ---
  const lamba = [], isiklar = [];                       // isiklar: yere düşen ışık [x, z, renk, yarıçap, güç]
  for (const b of binalar) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = b.x + nx * (b.en / 2 + 0.55), z = b.z + nz * (b.derin / 2 + 0.55), yan = (r() - 0.5) * 6;
    isiklar.push([x + nx * 0.6, z + nz * 0.6, NEON[Math.floor(r() * NEON.length)], 5, 0.28]);
    if (r() < 0.62) { lamba.push([x - nz * yan, z + nx * yan, Math.atan2(nx, nz)]); isiklar.push([x - nz * yan + nx, z + nx * yan + nz, 0xffd2a0, 9, 0.8]); }
  }
  if (lamba.length) {
    const direk = new THREE.InstancedMesh(birlestir([[new THREE.CylinderGeometry(0.05, 0.08, 5.6, 8).translate(0, 2.8, 0), 0x23272d],
      [new THREE.BoxGeometry(0.07, 0.07, 0.4).translate(0, 5.6, 0.15), 0x23272d], [new THREE.BoxGeometry(0.2, 0.05, 0.3).translate(0, 5.6, 0.22), 0xffffff]]),
      yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.5}), {isik: 'outgoingLight += step(0.8, vColor.g) * vec3(6.0, 3.3, 1.35);'}), lamba.length);
    lamba.forEach(([x, z, a], i) => direk.setMatrixAt(i, m4.compose(p.set(x, 0, z), q.setFromAxisAngle(Y, a), s.set(1, 1, 1))));
    direk.frustumCulled = false;
    grup.add(direk);
  }

  // --- Yerin ışık haritası: rgb = lamba/vitrin ışığı, a = en yakın binaya uzaklık (kaldırım için) ---
  const BOY = 280, N = A.harita, veri = new Uint8Array(N * N * 4), top = new Float32Array(N * N * 3), uz = new Float32Array(N * N).fill(8);
  const tara = (x, z, yx, yz, is) => {                   // merkez çevresindeki pikselleri gez
    const kx = v => (v - ox) / BOY * N + N / 2, kz = v => (v - oz) / BOY * N + N / 2;
    for (let j = Math.max(0, Math.floor(kz(z - yz))); j <= Math.min(N - 1, Math.ceil(kz(z + yz))); j++)
      for (let i = Math.max(0, Math.floor(kx(x - yx))); i <= Math.min(N - 1, Math.ceil(kx(x + yx))); i++)
        is(j * N + i, (i + 0.5 - N / 2) / N * BOY + ox - x, (j + 0.5 - N / 2) / N * BOY + oz - z);
  };
  for (const [x, z, renk, R, guc] of isiklar) {
    c.set(renk);
    tara(x, z, R, R, (i, dx, dz) => {
      const f = Math.max(0, 1 - (dx * dx + dz * dz) / (R * R)), k = f * f * guc;
      top[i * 3] += c.r * k; top[i * 3 + 1] += c.g * k; top[i * 3 + 2] += c.b * k;
    });
  }
  for (const b of binalar) tara(b.x, b.z, b.en / 2 + 8, b.derin / 2 + 8, (i, dx, dz) => {
    uz[i] = Math.min(uz[i], Math.hypot(Math.max(Math.abs(dx) - b.en / 2, 0), Math.max(Math.abs(dz) - b.derin / 2, 0)));
  });
  for (let i = 0; i < N * N; i++) {
    for (let k = 0; k < 3; k++) veri[i * 4 + k] = 255 * Math.min(1, top[i * 3 + k] / 1.6);
    veri[i * 4 + 3] = uz[i] / 8 * 255;
  }
  const isikHarita = new THREE.DataTexture(veri, N, N, THREE.RGBAFormat);
  isikHarita.magFilter = isikHarita.minFilter = THREE.LinearFilter; isikHarita.needsUpdate = true;
  dokular.push(isikHarita);

  // --- Islak asfalt ---
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), yama(new THREE.MeshStandardMaterial({roughness: 0.5}), {
    ek: {uIsik: {value: isikHarita}, uMrk: {value: new THREE.Vector2(ox, oz)}},
    parcaBas: 'uniform sampler2D uIsik; uniform vec2 uMrk; float su; vec3 wn;\n' + KAPI + `
      float yerY(vec2 w){ return texture2D(uGurultu, w * 1.1).a * 0.012 + texture2D(uGurultu, w * 0.35).b * 0.02; }`,
    renk: `
      vec2 w = vDunya.xz, lu = (w - uMrk) / ${BOY.toFixed(1)} + 0.5; float uzak = length(vDunya - cameraPosition);
      float ici = step(abs(lu.x - 0.5), 0.499) * step(abs(lu.y - 0.5), 0.499);
      vec4 im = mix(vec4(0.06, 0.035, 0.03, 1.0), texture2D(uIsik, lu), ici); float bd = im.a * 8.0;
      float n1 = texture2D(uGurultu, w * 0.017).r, n2 = texture2D(uGurultu, w * 0.09).g, n3 = texture2D(uGurultu, w * 0.9).b;
      float kal = 1.0 - smoothstep(2.35, 2.45, bd), bord = smoothstep(2.30, 2.38, bd) * (1.0 - smoothstep(2.55, 2.63, bd));
      vec2 t2 = fract(w / 0.8), tw = fwidth(w / 0.8); float derz = smoothstep(0.0, 0.03 + tw.x, t2.x) * smoothstep(0.0, 0.03 + tw.y, t2.y); derz = mix(derz, 0.95, smoothstep(0.2, 0.6, tw.x + tw.y));
      su = smoothstep(0.44, 0.58, n1 * 0.55 + n2 * 0.45) * (1.0 - kal * 0.75);                       // su birikintisi
      vec3 asf = vec3(0.034, 0.035, 0.039) * (0.55 + 0.9 * n3);
      diffuseColor.rgb = mix(asf, vec3(0.085, 0.082, 0.080) * (0.6 + 0.7 * n3) * derz, kal);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.17, 0.10), bord * 0.8);
      diffuseColor.rgb *= 1.0 - su * 0.55;`,
    puruz: 'roughnessFactor = mix(0.42, 0.06, su);',
    normal: `float h0 = yerY(w), ince = (1.0 - su * 0.93) * (1.0 - smoothstep(8.0, 60.0, uzak));
      wn = normalize(vec3((h0 - yerY(w + vec2(0.03, 0.0))) / 0.03 * ince, 1.0, (h0 - yerY(w + vec2(0.0, 0.03))) / 0.03 * ince));
      wn.xz += (texture2D(uGurultu, w * 0.6 + uT * 0.05).bg - 0.5) * 0.02 * su; wn = normalize(wn);
      normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`,
    isik: `
      vec3 bak = normalize(vDunya - cameraPosition), R = reflect(bak, wn); R.y = abs(R.y);
      float fr = 0.05 + 0.95 * pow(1.0 - max(dot(-bak, wn), 0.0), 5.0);
      outgoingLight += diffuseColor.rgb * (im.rgb * 4.2 + neonDagilma(vDunya, wn) * 9.0 + far(vDunya, wn) * 2.2);
      outgoingLight += neonYansima(vDunya, R, mix(0.30, 0.02, su)) * min(1.0, fr * mix(1.6, 3.2, su) + 0.05);
      outgoingLight += im.rgb * fr * 0.5;`,
  }));
  yer.receiveShadow = true; yer.renderOrder = 2;
  grup.add(yer);

  // --- Pist okları: yola boyanmış, kapıdan kapıya yön gösterir ---
  {
    const g = new THREE.BufferGeometry(), ok = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.7, 0, 0.5, 0, 0, -0.2, 0, 0, -0.6, -0.7, 0, 0.5, 0, 0, -0.6, -0.7, 0, 0.1, 0.7, 0, 0.5, 0, 0, -0.6, 0, 0, -0.2, 0.7, 0, 0.5, 0.7, 0, 0.1, 0, 0, -0.6], 3));
    let a = {x: 0, z: 0};
    for (const k of H.kapilar) {
      const dx = k.x - a.x, dz = k.z - a.z, u = Math.hypot(dx, dz);
      for (let d = 2.2; d < u - 0.8; d += 2.1) ok.push([a.x + dx * d / u, a.z + dz * d / u, Math.atan2(-dx, -dz)]);
      a = k;
    }
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({uniforms: ortak, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vDunya; varying float vS; void main(){ vec4 d = instanceMatrix * vec4(position, 1.0); vDunya = d.xyz; vS = float(gl_InstanceID); gl_Position = projectionMatrix * viewMatrix * d; }',
      fragmentShader: parca('varying vec3 vDunya; varying float vS;', GLSL, `void main(){
        float d = pow(0.5 + 0.5 * sin(uT * 5.0 - vS * 0.55), 6.0);                       // ileri doğru akan ışık
        gl_FragColor = vec4(sisle(vec3(0.05, 0.55, 0.75) * (0.35 + d * 1.5), vDunya), 0.55 * smoothstep(75.0, 20.0, length(vDunya - cameraPosition)));${SON}}`)}), ok.length);
    ok.forEach(([x, z, y], i) => m.setMatrixAt(i, m4.compose(p.set(x, 0.025, z), q.setFromAxisAngle(Y, y), s.set(1, 1, 1))));
    m.frustumCulled = false; m.renderOrder = 5;
    grup.add(m);
  }

  // --- Neon tabelalar: duvara dayalı, bazıları titrer ---
  if (binalar.length) {
    const yerler = [];
    for (const b of binalar) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (r() > 0.5) continue;
      const w = 5.5 + r() * 3;
      yerler.push([b.x + nx * (b.en / 2 + 0.12), 4.6 + r() * 4.5, b.z + nz * (b.derin / 2 + 0.12), Math.atan2(nx, nz), w]);
    }
    const g = new THREE.PlaneGeometry(1, 0.25);
    g.setAttribute('no', new THREE.InstancedBufferAttribute(new Float32Array(yerler.map((_, i) => i % 8)), 1));
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({uniforms: {...ortak, uTab: {value: tabela}}, fog: false,
      vertexShader: 'attribute float no; varying vec2 k; varying vec3 vDunya; varying float vN; void main(){ vec4 d = instanceMatrix * vec4(position, 1.0); vDunya = d.xyz; vN = no + float(gl_InstanceID) * 0.37; k = vec2((uv.x + mod(no, 2.0)) * 0.5, 1.0 - (floor(no * 0.5) + 1.0 - uv.y) * 0.25); gl_Position = projectionMatrix * viewMatrix * d; }',
      fragmentShader: parca('varying vec2 k; varying vec3 vDunya; varying float vN; uniform sampler2D uTab;', GLSL, `void main(){
        float tit = fract(vN * 1.7) < 0.22 ? step(0.25, rast(vec2(floor(uT * 14.0), vN))) * 0.7 + 0.3 : 1.0;
        gl_FragColor = vec4(sisle(texture2D(uTab, k).rgb * 1.7 * tit + vec3(0.006), vDunya), 1.0);${SON}}`)}), yerler.length);
    yerler.forEach(([x, y, z, a, w], i) => m.setMatrixAt(i, m4.compose(p.set(x, y, z), q.setFromAxisAngle(Y, a), s.set(w, w, 1))));
    m.frustumCulled = false;
    grup.add(m);
  }

  // --- Hale: lambaların ve kapıların çevresindeki ışık bulutu (parlama efekti olmayan telefonda da görünsün) ---
  {
    const g = new THREE.InstancedBufferGeometry(), y = lamba.flatMap(([x, z, a]) => [x + Math.sin(a) * 0.22, 5.55, z + Math.cos(a) * 0.22]);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('yer', new THREE.InstancedBufferAttribute(new Float32Array(y), 3)); g.instanceCount = lamba.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 yer; varying vec2 k; void main(){ k = position.xy; vec4 v = viewMatrix * vec4(yer, 1.0); v.xy += position.xy * 1.5; v.z += 0.4; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec2 k; void main(){ float d = max(1.0 - length(k), 0.0); gl_FragColor = vec4(vec3(1.0, 0.50, 0.20) * d * d * d * 0.55, 1.0);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 6;
    grup.add(m);

    const kg = new THREE.InstancedBufferGeometry();
    kg.setAttribute('position', g.attributes.position.clone()); kg.setIndex([0, 1, 2, 0, 2, 3]);
    kg.setAttribute('no', new THREE.InstancedBufferAttribute(new Float32Array(n).map((_, i) => i), 1)); kg.instanceCount = n;
    const km = new THREE.Mesh(kg, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float no; uniform vec4 uKapi[${n}]; uniform vec4 uKapiB[${n}]; uniform vec3 uKapiR[${n}]; varying vec2 k; varying vec3 vB; varying vec3 vR;
        void main(){ int i = int(no + 0.5); vec4 a = uKapi[i], b = uKapiB[i]; vB = b.xyz; vR = uKapiR[i];
          k = vec2(position.x * (b.x + 1.4), mix(0.0, b.z + 1.4, position.y * 0.5 + 0.5));
          gl_Position = projectionMatrix * viewMatrix * vec4(a.x + b.w * k.x, k.y, a.y + a.w * k.x, 1.0); }`,
      fragmentShader: parca('varying vec2 k; varying vec3 vB; varying vec3 vR;', KAPI, `void main(){ float d = cerceve(k, vB), f = max(1.0 - d / 1.4, 0.0); gl_FragColor = vec4(vR * f * f * f * 0.07, 1.0);${SON}}`)}));
    km.frustumCulled = false; km.renderOrder = 6;
    grup.add(km);
  }

  // --- Uzakta yüksek yol: akan araba ışıkları ---
  {
    const Q = 136, K = 13, pr = [];
    for (const [x, z, w, d] of [[0, Q, Q * 2 + 9, 9], [0, -Q, Q * 2 + 9, 9], [Q, 0, 9, Q * 2 - 9], [-Q, 0, 9, Q * 2 - 9]]) pr.push([new THREE.BoxGeometry(w, 1.1, d).translate(x, K - 0.6, z), 0x2a2c33]);
    for (let i = -4; i <= 4; i++) for (const [x, z] of [[i * 32, Q], [i * 32, -Q], [Q, i * 32], [-Q, i * 32]]) pr.push([new THREE.BoxGeometry(2, K, 2).translate(x, K / 2 - 1, z), 0x24262c]);
    const yol = new THREE.Mesh(birlestir(pr), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.8})));
    yol.position.set(ox, 0, oz);
    grup.add(yol);
    const g = new THREE.InstancedBufferGeometry(), t = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < A.araba; i++) t.push(r(), i % 2, r());
    g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(t), 3)); g.instanceCount = A.araba;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: {...ortak, uM: {value: new THREE.Vector3(ox, K + 0.7, oz)}}, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 t; uniform float uT; uniform vec3 uM; varying vec2 k; varying vec3 vR; const float Q = ${Q.toFixed(1)};
        void main(){ k = position.xy;
          float a = fract(t.x + uT * (0.012 + t.z * 0.004) * (t.y > 0.5 ? 1.0 : -1.0)) * 4.0, f = fract(a) * 2.0 - 1.0, L = Q + (t.y > 0.5 ? 2.2 : -2.2);
          vec2 y = a < 1.0 ? vec2(f, 1.0) : a < 2.0 ? vec2(1.0, -f) : a < 3.0 ? vec2(-f, -1.0) : vec2(-1.0, f);
          vR = t.y > 0.5 ? vec3(1.0, 0.10, 0.05) : vec3(1.0, 0.90, 0.70);
          vec4 v = viewMatrix * vec4(uM + vec3(y.x * L, 0.0, y.y * L), 1.0); v.xy += position.xy * vec2(1.5, 0.9); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 k; varying vec3 vR; void main(){ float d = max(1.0 - length(k), 0.0); gl_FragColor = vec4(vR * d * d * 1.9, 1.0);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 6;
    grup.add(m);
  }

  // --- Gökyüzünü tarayan ışık huzmeleri ---
  {
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.CylinderGeometry(15, 0.8, 260, 20, 1, true).translate(0, 130, 0)), t = [];
    for (let i = 0; i < A.isik; i++) t.push(ox - 120 + i * 75, r() * 6, oz - 230 - r() * 60);
    g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(t), 3)); g.instanceCount = A.isik;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 t; uniform float uT; varying float vY; varying vec3 vN; varying vec3 vP;
        void main(){ float a = sin(uT * 0.21 + t.y) * 0.45, b = cos(uT * 0.17 + t.y * 2.0) * 0.30; vec3 p = position, o = normal; vY = p.y / 260.0;
          mat2 A = mat2(cos(a), sin(a), -sin(a), cos(a)), B = mat2(cos(b), sin(b), -sin(b), cos(b));
          p.xy = A * p.xy; p.zy = B * p.zy; o.xy = A * o.xy; o.zy = B * o.zy; vN = o; vP = p + vec3(t.x, 0.0, t.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: `varying float vY; varying vec3 vN; varying vec3 vP; void main(){ float k = abs(dot(normalize(vN), normalize(cameraPosition - vP)));
        gl_FragColor = vec4(vec3(0.30, 0.45, 0.85) * k * k * pow(1.0 - vY, 1.6) * 0.16, 1.0);${SON}}`}));
    m.frustumCulled = false; m.renderOrder = 6;
    grup.add(m);
  }

  // Şehrin yansıması: camlar, ıslak yer ve drone çevresindeki ışıkları alır.
  const yakala = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(cizici);
  yakala.add(grup); grup.position.y = -5;
  const cevre = pmrem.fromScene(yakala, 0, 0.5, 900);
  pmrem.dispose(); yakala.remove(grup); grup.position.y = 0;

  const v = new THREE.Vector3();
  return {
    grup, cevre: cevre.texture, gunesYon: AY, gunesRenk: 0x9db8ff, gokGuc: 1.1, gunesGuc: 0.7, golge: A.golge, pozlama: 1.15,
    parlama: {esik: [1.1, 4.0], guc: 0.030, isin: 0},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m); },
    // Kapıların ışığı: sıradaki parlak turuncu, geçilen mavi, sonrakiler sönük. Yere de yansır.
    kapi(i, m, siradaki) {
      const u = ortak.uKapiR.value[i];
      if (siradaki) u.set(3.0, 0.90, 0.04); else if (m.color.b > m.color.r * 4) u.set(0.02, 0.35, 1.1); else u.set(0.10, 0.17, 0.30);
      m.emissive.setRGB(u.x, u.y, u.z); m.emissiveIntensity = 0.8;
    },
    // Çizilecek görüntünün drone'u: farı yeri ve binaları aydınlatır.
    bakan(drone) {
      v.set(0, -0.16, -1).applyQuaternion(drone.quaternion).normalize();
      ortak.uFarD.value.copy(v); ortak.uFarP.value.copy(drone.position).addScaledVector(v, 0.4);
    },
    bosalt() {
      grup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
      for (const d of dokular) d.dispose();
      cevre.dispose();
    },
  };
}
