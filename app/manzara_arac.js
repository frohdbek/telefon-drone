// Manzaraların ortak araçları: gürültü, gökyüzü küresi, serpme, yapraklı ağaç, önceden hesaplanan gölge.
import * as THREE from './three.module.min.js';
import {tohumlu, yamala} from './manzara.js';

export const SON = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const yumusak = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const kafes = (() => { const r = tohumlu(29), d = new Float32Array(65536); for (let i = 0; i < 65536; i++) d[i] = r(); return d; })();
export function gurultu(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const k = (a, b) => kafes[((b & 255) << 8) | (a & 255)];
  return (k(xi, zi) * (1 - u) + k(xi + 1, zi) * u) * (1 - v) + (k(xi, zi + 1) * (1 - u) + k(xi + 1, zi + 1) * u) * v;
}
export const fbm = (x, z) => gurultu(x, z) * 0.55 + gurultu(x * 2.1 + 9, z * 2.1 + 4) * 0.28 + gurultu(x * 4.3 + 2, z * 4.3 + 7) * 0.17;
export const kutu = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// Gökyüzü küresi. govde: `d` yönü için `c` rengine eklenenler (bulut, güneş diski, yıldız).
export function gokYap(ortak, glsl, govde) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, uniforms: ortak,
    vertexShader: 'varying vec3 yon; void main(){ yon = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 yon;\n${glsl}\nvoid main(){ vec3 d = normalize(yon), c = gokRenk(d);\n${govde}\ngl_FragColor = vec4(c, 1.0);${SON}}`}));
  m.frustumCulled = false; m.renderOrder = 4;
  return m;
}
// Sahnenin kendi yansıması (çevre ışığı).
export function cevreYap(cizici, grup, {yon, renk, guc, hemi = [0xffffff, 0x888888, 1], goz = [0, 4, 0], uzak = 2500, bulanik = 0.02}) {
  const sahne = new THREE.Scene(), isik = new THREE.DirectionalLight(renk, guc), pmrem = new THREE.PMREMGenerator(cizici);
  isik.position.copy(yon); sahne.add(grup, isik, new THREE.HemisphereLight(...hemi));
  grup.position.set(-goz[0], -goz[1], -goz[2]);
  const c = pmrem.fromScene(sahne, bulanik, 0.5, uzak);
  pmrem.dispose(); sahne.remove(grup); grup.position.set(0, 0, 0);
  return c;
}
export function bosaltYap(grup, dokular, cevre) {
  return () => {
    grup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    for (const d of dokular) d.dispose();
    cevre.dispose();
  };
}
// Aynı geometriden çok sayıda. liste: [x, y, z, yön, büyüklük, renk, düşey büyüklük]
export function serp(grup, geo, malz, liste, {gol = false, al = true, egik = 0, r = Math.random} = {}) {
  if (!liste.length) { geo.dispose(); malz.dispose(); return null; }
  const m = new THREE.InstancedMesh(geo, malz, liste.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  liste.forEach(([x, y, z, a = 0, b = 1, renk = 0xffffff, by = b], i) => {
    m.setMatrixAt(i, m4.compose(p.set(x, y, z), q.setFromEuler(e.set((r() - 0.5) * egik, a, (r() - 0.5) * egik)), s.set(b, by, b)));
    m.setColorAt(i, Array.isArray(renk) ? c.setRGB(...renk) : c.set(renk));
  });
  m.castShadow = gol; m.receiveShadow = al; m.frustumCulled = false;
  grup.add(m);
  return m;
}
export const levha = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

// Havada asılı ince taneler (polen, toz): kameranın çevresinde dolaşır.
export function zerre(ortak, sayi, {renk, guc = 0.5, tavan = 9, r}) {
  const g = levha(), t = new Float32Array(sayi * 4);
  for (let i = 0; i < t.length; i++) t[i] = r();
  g.setAttribute('t', new THREE.InstancedBufferAttribute(t, 4)); g.instanceCount = sayi;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute vec4 t; uniform float uT; varying vec2 k; varying float vA;
      void main(){ k = position.xy; vec3 B = vec3(18.0, ${tavan.toFixed(1)}, 18.0), mrk = cameraPosition - vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) * 7.0; mrk.y = B.y * 0.5;
        vec3 y = t.xyz * B + vec3(sin(uT * 0.3 + t.w * 40.0), sin(uT * 0.23 + t.x * 30.0) * 0.6, cos(uT * 0.27 + t.y * 35.0)) * 0.7 + vec3(uT * 0.12, 0.0, 0.0);
        y = mrk + mod(y - mrk + B * 0.5, B) - B * 0.5; vec4 v = viewMatrix * vec4(y, 1.0);
        vA = smoothstep(0.8, 2.5, -v.z) * smoothstep(9.0, 5.0, distance(y.xz, mrk.xz)); v.xy += position.xy * (0.006 + 0.012 * t.w * t.w); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 k; varying float vA; void main(){ gl_FragColor = vec4(${renk}, vA * ${guc.toFixed(2)} * smoothstep(1.0, 0.2, length(k)));${SON}}`}));
  m.frustumCulled = false; m.renderOrder = 6;
  return m;
}
// Eğrelti: kavisli dallar, iki yanda küçülen yaprakçıklar.
export function egreltiGeo(r) {
  const poz = [], nor = [], ren = [], v = (a, u, w, y, k) => { const c = Math.cos(a), s = Math.sin(a); poz.push(c * u - s * w, y, s * u + c * w); nor.push(-c * 0.35, 0.9, -s * 0.35); ren.push(k, k, k); };
  for (let d = 0; d < 8; d++) {
    const a = d / 8 * 6.283 + r() * 0.4, L = 0.75 + r() * 0.35, yk = t => 0.72 * L * Math.sin(t * 2.3) * 0.9 + 0.02, n = 11;
    for (let i = 1; i <= n; i++) for (const s of [-1, 1]) {
      const t = i / (n + 0.6), u = t * L, w = 0.24 * L * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) * s, y = yk(t), k = 0.55 + 0.5 * t;
      v(a, u - 0.028, 0, y, k * 0.8); v(a, u + 0.035, 0, y, k * 0.8); v(a, u + 0.05, w, y - 0.05, k * 1.15);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(ren, 3));
  return g;
}
// Daire çizerek uçan kuşlar.
export function kuslar(ortak, glsl, {sayi, merkez, R, boy = 1, renk = 'vec3(0.035)', r}) {
  const g = new THREE.InstancedBufferGeometry(), t = [];
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.35, 0, 0, 0.35, -1.3, 0, 0.12, 0, 0, -0.35, 1.3, 0, 0.12, 0, 0, 0.35], 3));
  for (let i = 0; i < sayi * 3; i++) t.push(r());
  g.setAttribute('t', new THREE.InstancedBufferAttribute(new Float32Array(t), 3)); g.instanceCount = sayi;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, side: THREE.DoubleSide, fog: false,
    vertexShader: `attribute vec3 t; uniform float uT; varying vec3 vDunya;
      void main(){ float a = uT * (0.10 + t.x * 0.05) + t.x * 6.283, R = ${R.toFixed(1)} * (0.6 + 0.8 * t.y), kn = sin(uT * (6.0 + t.z * 2.0) + t.x * 20.0) * smoothstep(-0.3, 0.5, sin(uT * 0.6 + t.z * 6.0));
        vec3 p = position * ${boy.toFixed(2)}; p.y += abs(p.x) * (0.18 + kn * 0.5); vec2 sag = vec2(cos(a), sin(a)), il = vec2(-sin(a), cos(a));
        vDunya = vec3(${merkez.map(x => x.toFixed(1)).join(', ')}) + vec3(sag.x * (R + p.x) - il.x * p.z, p.y + t.z * 12.0, sag.y * (R + p.x) - il.y * p.z); gl_Position = projectionMatrix * viewMatrix * vec4(vDunya, 1.0); }`,
    fragmentShader: `varying vec3 vDunya;\n${glsl}\nvoid main(){ gl_FragColor = vec4(sisle(${renk}, vDunya), 1.0);${SON}}`}));
  m.frustumCulled = false;
  return m;
}
// Ufuktaki dağ sırtı: halka biçiminde tek şerit. boy(a): açıya göre yükseklik (0 = -z).
export function sirt(ortak, glsl, {R, boy, renk, n = 220, x = 0, z = 0}) {
  const poz = [], ind = [];
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, X = x + Math.sin(a) * R, Z = z - Math.cos(a) * R;
    poz.push(X, -12, Z, X, boy(i === n ? 0 : a), Z);
    if (i < n) ind.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setIndex(ind);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: ortak, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec3 vDunya; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vDunya = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vDunya;\n${glsl}\nvoid main(){ vec2 k = vec2(vDunya.x + vDunya.z, vDunya.y); float n = texture2D(uGurultu, k * vec2(0.004, 0.009)).g * 0.6 + texture2D(uGurultu, k * 0.03).b * 0.4;
      gl_FragColor = vec4(sisle(${renk} * (0.5 + n), vDunya), 1.0);${SON}}`}));
  m.frustumCulled = false; m.renderOrder = 3;
  return m;
}

// --- Yapraklı ağaç tacı: yaprak kümesi resmi taşıyan çok sayıda küçük levha ---
export function yaprakKumesi() {
  const N = 256, c = document.createElement('canvas'), x = c.getContext('2d', {willReadFrequently: true}), r = tohumlu(8);
  c.width = c.height = N;
  for (let i = 0; i < 120; i++) {
    const a = r() * 6.283, u = Math.sqrt(r()) * 100, b = 11 + r() * 9, isik = 26 + i / 120 * 26 + r() * 9;
    x.save(); x.translate(N / 2 + Math.cos(a) * u, N / 2 + Math.sin(a) * u); x.rotate(a + (r() - 0.5) * 1.6);
    x.beginPath(); x.moveTo(-b, 0); x.quadraticCurveTo(0, -b * 0.75, b, 0); x.quadraticCurveTo(0, b * 0.75, -b, 0);
    x.fillStyle = `hsl(${88 + r() * 24},42%,${isik}%)`; x.fill();
    x.strokeStyle = `hsla(95,35%,${isik * 0.7}%,0.7)`; x.beginPath(); x.moveTo(-b, 0); x.lineTo(b, 0); x.stroke();
    x.restore();
  }
  const v = new Uint8Array(x.getImageData(0, 0, N, N).data.buffer.slice(0));
  for (let i = 0; i < v.length; i += 4) if (v[i + 3] < 40) { v[i] = 84; v[i + 1] = 110; v[i + 2] = 60; }       // boş yerler de yeşil: uzakta kenar kararmasın
  const t = new THREE.DataTexture(v, N, N, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// Taç geometrisi: elips kabuğa dağılmış levhalar. Işık için normaller merkezden dışarı bakar.
export function tac(n, rx, ry, kart, r) {
  const poz = [], nor = [], uv = [], ind = [], a = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), k = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    a.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const d = 0.55 + 0.45 * Math.sqrt(r()), b = kart * (0.7 + r() * 0.6);
    u.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(a).normalize(); w.crossVectors(a, u).addScaledVector(a, (r() - 0.5) * 1.2).normalize();
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([p, q]) => {
      k.set(a.x * rx * d, a.y * ry * d, a.z * rx * d).addScaledVector(u, p * b / 2).addScaledVector(w, q * b / 2);
      poz.push(k.x, k.y, k.z); nor.push(a.x, a.y * 0.8 + 0.25, a.z); uv.push((p + 1) / 2, (q + 1) / 2);
    });
    ind.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ind);
  return g;
}
export const yaprakMalz = (yama, doku, {arka = 1.0, isik = '', renk = ''} = {}) => yama(new THREE.MeshStandardMaterial({map: doku, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, envMapIntensity: 0.8}), {
  kose: 'transformed += vec3(sin(uT * 1.4 + instanceMatrix[3].x + position.y), 0.0, cos(uT * 1.1 + instanceMatrix[3].z + position.x)) * 0.05;', renk,
  normal: 'normal = normalize((viewMatrix * vec4(normalize(vNd), 0.0)).xyz);',
  isik: `${isik}\noutgoingLight += diffuseColor.rgb * vec3(1.5, 1.2, 0.4) * pow(max(dot(normalize(vDunya - cameraPosition), uGunes), 0.0), 3.0) * ${arka.toFixed(2)};`,
});

// Alçak güneşin uzun gölgeleri, bir kez hesaplanır. Dokuda "gölgenin üst yüksekliği" durur: bir nokta
// bundan alçaksa gölgededir. Böylece tek resim hem yeri hem duvarları gölgeler (gölge haritası bu alana yetmez).
export function golgeHaritasi(kutular, {x0, z0, boy}, N, gunes, enYuk) {
  const Y = new Float32Array(N * N), v = new Uint8Array(N * N * 4), ad = boy / N, yat = Math.hypot(gunes.x, gunes.z), ux = gunes.x / yat, uz = gunes.z / yat, tg = gunes.y / yat;
  for (const b of kutular) {
    const i0 = Math.max(0, Math.round((b.x - b.en / 2 - x0) / ad)), i1 = Math.min(N, Math.round((b.x + b.en / 2 - x0) / ad)), j0 = Math.max(0, Math.round((b.z - b.derin / 2 - z0) / ad)), j1 = Math.min(N, Math.round((b.z + b.derin / 2 - z0) / ad));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) Y[j * N + i] = Math.max(Y[j * N + i], b.boy);
  }
  let en = 0;
  for (const y of Y) en = Math.max(en, y);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let S = Y[j * N + i];
    for (let t = 1; t * ad * tg < en - S; t++) {
      const a = Math.round(i + ux * t), b = Math.round(j + uz * t);
      if (a < 0 || b < 0 || a >= N || b >= N) break;
      S = Math.max(S, Y[b * N + a] - t * ad * tg);
    }
    v[(j * N + i) * 4] = Math.min(255, S / enYuk * 255); v[(j * N + i) * 4 + 3] = 255;
  }
  const doku = new THREE.DataTexture(v, N, N, THREE.RGBAFormat);
  doku.magFilter = doku.minFilter = THREE.LinearFilter; doku.needsUpdate = true;
  return {doku, glsl: `uniform sampler2D uGol;
    float gunesVar(vec3 p, vec3 n){ vec2 u = (p.xz + n.xz * 1.1 - vec2(${x0.toFixed(1)}, ${z0.toFixed(1)})) / ${boy.toFixed(1)};
      return abs(u.x - 0.5) > 0.498 || abs(u.y - 0.5) > 0.498 ? 1.0 : smoothstep(-1.3, -0.2, p.y - texture2D(uGol, u).r * ${enYuk.toFixed(1)}); }`};
}
export const GOLGELE = 'outgoingLight -= (1.0 - gunesVar(vDunya, normalize(vNd))) * (reflectedLight.directDiffuse + reflectedLight.directSpecular);';
// Uzaktaki kapılar gölgede kaybolmasın: sıradaki dışındakiler kendi renginde hafif parlar.
export const kapiParla = guc => (i, m, siradaki) => { if (!siradaki) { m.emissive.copy(m.color); m.emissiveIntensity = guc; } };
export {yamala};
