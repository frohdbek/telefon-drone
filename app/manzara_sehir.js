// Şehir: gün batımı. Güneş ana caddenin ucunda, denizin üstünde. Hepsi hesaplanır (manzara.js gibi).
// Binalar, sokak ağaçları ve park etmiş arabalar ucus.js'teki çarpışma kutularıdır; balkon ve tenteler
// duvardan en çok 0,5 m çıkar (drone'un ortası duvara bundan fazla yaklaşamaz).
import * as THREE from './three.module.min.js';
import {birlestir, gurultuDokusu, tohumlu, yamala} from './manzara.js';
import {GOLGELE, bosaltYap, cevreYap, fbm, gokYap, golgeHaritasi, kapiParla, kuslar, kutu, levha, SON, serp, sirt, tac, yaprakKumesi, yaprakMalz, yumusak} from './manzara_arac.js';

const AYAR = {
  orta:   {uzak: 110, tac: 46, balkon: 0.25, harita: 256, golge: 1024},
  yuksek: {uzak: 260, tac: 130, balkon: 0.5, harita: 384, golge: 2048},
};
const GUNES = new THREE.Vector3(0.05, 0.155, -0.98).normalize();
const GLSL = `
uniform vec3 uGunes; uniform sampler2D uGurultu; uniform float uT;
float rast(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 gokRenk(vec3 d){
  float h = max(d.y, 0.0), g = max(dot(d, uGunes), 0.0), yan = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uGunes.xz));
  vec3 ufuk = mix(vec3(0.42, 0.30, 0.42), vec3(1.05, 0.47, 0.19), yan * yan), orta = mix(vec3(0.24, 0.25, 0.46), vec3(0.66, 0.34, 0.34), yan);
  vec3 c = mix(ufuk, orta, smoothstep(0.0, 0.26, h)); c = mix(c, vec3(0.065, 0.12, 0.33), smoothstep(0.14, 0.85, h));
  return c + vec3(1.0, 0.50, 0.18) * (pow(g, 9.0) * 0.30 + pow(g, 90.0) * 0.8);
}
vec3 sisle(vec3 renk, vec3 p){
  vec3 v = p - cameraPosition; float u = length(v); v /= max(u, 1e-4);
  float f = 1.0 - exp(-max(u - 10.0, 0.0) * 0.0026 * exp(-max(p.y, 0.0) * 0.012));
  return mix(renk, gokRenk(normalize(vec3(v.x, max(v.y, 0.03), v.z))) * 0.92, clamp(f, 0.0, 1.0));
}`;

export function sehirKur({cizici, H, kalite}) {
  const A = AYAR[kalite] || AYAR.orta, grup = new THREE.Group(), r = tohumlu(515), gur = gurultuDokusu(), yap = yaprakKumesi();
  const binalar = H.engeller.filter(e => e.gorsel === 'bina'), agaclar = H.engeller.filter(e => e.gorsel === 'agac'), arabalar = H.engeller.filter(e => e.gorsel === 'araba');
  const GH = golgeHaritasi(binalar, {x0: -95, z0: -190, boy: 250}, A.harita, GUNES, 40), dokular = [gur, yap, GH.doku];
  const ortak = {uGunes: {value: GUNES}, uGurultu: {value: gur}, uT: {value: 0}, uGol: {value: GH.doku}};
  const HAVA = GLSL + GH.glsl, yama = (m, o = {}) => yamala(m, ortak, {...o, glsl: HAVA}), golgeli = (m, o = {}) => yama(m, {...o, isik: GOLGELE + (o.isik || '')});

  grup.add(gokYap(ortak, GLSL, `
    if (d.y > 0.0) { vec2 k = d.xz / (d.y + 0.12) * vec2(0.05, 0.12) + uT * 0.0005;
      float n = texture2D(uGurultu, k).r * 0.58 + texture2D(uGurultu, k * 3.0).g * 0.28 + texture2D(uGurultu, k * 8.0).b * 0.14, n2 = texture2D(uGurultu, k + uGunes.xz * 0.03).r;
      vec3 b = mix(vec3(0.30, 0.20, 0.32), vec3(1.35, 0.56, 0.30), clamp(0.5 + (n - n2) * 4.0 + 0.3 * dot(d, uGunes), 0.0, 1.0));
      c = mix(c, b, smoothstep(0.47, 0.72, n) * 0.85 * smoothstep(0.02, 0.18, d.y)); }
    c += vec3(1.0, 0.62, 0.28) * smoothstep(0.99910, 0.99945, dot(d, uGunes)) * 5.0;`));

  // --- Binalar: yakındakiler çarpışma kutuları; uzaktakiler aynı 40 m'lik ızgarada, uçuş alanının dışında ---
  const tum = binalar.map(b => [b.x, b.z, b.en, b.boy, b.derin, 1]), aday = [];
  for (let x = -500; x <= 620; x += 40) for (let z = -140; z <= 460; z += 40) {
    if (x > -90 && x < 130 && z < 50) continue;                          // uçuş alanı ve park
    aday.push([x, z, Math.hypot(Math.max(-60 - x, x - 100, 0), Math.max(z - 20, 0)) + r() * 60]);
  }
  aday.sort((a, b) => a[2] - b[2]);
  for (const [x, z, u] of aday.slice(0, A.uzak)) tum.push([x, z, 20, 16 + r() * 22 + r() ** 4 * 75 * yumusak(40, 200, u), 20, 0]);
  const bg = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), tohum = new Float32Array(tum.length * 2);
  tum.forEach((b, i) => tohum.set([r(), b[5]], i * 2));
  bg.setAttribute('tohum', new THREE.InstancedBufferAttribute(tohum, 2));
  const bina = new THREE.InstancedMesh(bg, golgeli(new THREE.MeshStandardMaterial({roughness: 0.85}), {
    koseBas: 'attribute vec2 tohum; flat varying vec2 vTohum; varying vec3 vYer; flat varying vec3 vBoy;',
    kose: 'vTohum = tohum; vBoy = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vYer = position * vBoy;',
    parcaBas: 'flat varying vec2 vTohum; varying vec3 vYer; flat varying vec3 vBoy; float cam; vec3 isima; vec2 egri;',
    renk: `
      vec3 bn = normalize(vNd); bool yanX = abs(bn.x) > 0.5; float su = vTohum.x, duvar = step(abs(bn.y), 0.5), yuz = yanX ? sign(bn.x) * 3.0 : sign(bn.z) * 7.0;
      vec2 uv2 = vec2(yanX ? vYer.z : vYer.x, vYer.y); float ton = fract(su * 17.0);
      bool tugla = su < 0.35, kule = su > 0.70;
      vec2 hc = tugla ? vec2(2.5, 3.2) : kule ? vec2(1.25, 3.4) : vec2(2.0, 3.2), pay = tugla ? vec2(0.27, 0.20) : kule ? vec2(0.04, 0.05) : vec2(0.29, 0.17);
      vec2 g2 = (uv2 - vec2(0.0, 4.4)) / hc, id = floor(g2), f = fract(g2), fw = fwidth(g2) + 1e-4;
      vec2 kn = smoothstep(pay - fw, pay + fw, f) * smoothstep(pay - fw, pay + fw, 1.0 - f);
      float ustu = step(4.4, uv2.y) * step(uv2.y, vBoy.y - 1.3) * duvar, h1 = rast(id + yuz + su * 91.0), h2 = rast(id * 1.7 + yuz + su * 37.0);
      cam = kn.x * kn.y * ustu; cam = mix(cam, ustu * (1.0 - 2.0 * pay.x) * (1.0 - 2.0 * pay.y), smoothstep(0.3, 0.8, max(fw.x, fw.y)));
      float leke = texture2D(uGurultu, uv2 * 0.07 + su).g, ince = texture2D(uGurultu, uv2 * 0.7).b;
      vec2 tg = vec2(uv2.x / 0.50 + 0.5 * mod(floor(uv2.y / 0.17), 2.0), uv2.y / 0.17), tw = fwidth(tg);
      float harc = mix(min(smoothstep(0.0, 0.08, fract(tg.x)), smoothstep(0.0, 0.16, fract(tg.y))), 0.9, smoothstep(0.2, 0.7, max(tw.x, tw.y)));
      vec3 dv = tugla ? mix(vec3(0.36, 0.23, 0.17), mix(vec3(0.33, 0.105, 0.055), vec3(0.25, 0.085, 0.055), rast(floor(tg)) * 0.7 + ton * 0.3), harc)
              : kule ? mix(vec3(0.07, 0.08, 0.10), vec3(0.22, 0.20, 0.19), step(0.5, ton)) : mix(mix(vec3(0.62, 0.50, 0.36), vec3(0.56, 0.33, 0.24), step(0.4, ton)), vec3(0.55, 0.56, 0.52), step(0.75, ton));
      dv *= 0.62 + 0.45 * leke + 0.25 * ince;
      if (!kule) {
        float soveY = step(pay.x - 0.05, f.x) * step(f.x, 1.05 - pay.x);
        dv = mix(dv, vec3(0.60, 0.55, 0.47), ustu * soveY * step(pay.y - 0.07, f.y) * step(f.y, pay.y));               // denizlik
        dv *= 1.0 - 0.35 * ustu * soveY * smoothstep(pay.y, 0.0, f.y) * step(f.y, pay.y - 0.07);                            // altındaki gölge ve akıntı
        dv = mix(dv, vec3(0.50, 0.46, 0.40), duvar * max(step(vBoy.y - 0.7, uv2.y), step(4.05, uv2.y) * step(uv2.y, 4.4)));     // saçak ve kat silmesi
        dv *= 1.0 - 0.45 * duvar * smoothstep(vBoy.y - 1.5, vBoy.y - 0.7, uv2.y) * step(uv2.y, vBoy.y - 0.7);
      }
      // Zemin kat: vitrinler
      vec2 vt = vec2(uv2.x / 3.6, uv2.y); float vf = fract(vt.x), dk = rast(vec2(floor(vt.x), yuz + su * 17.0)), vw = fwidth(vt.x);
      float vit = smoothstep(0.07 - vw, 0.07 + vw, vf) * smoothstep(0.07 - vw, 0.07 + vw, 1.0 - vf) * step(0.45, uv2.y) * step(uv2.y, 3.1) * duvar;
      vec2 rf = vec2(vf * 8.0, uv2.y * 2.2); float urun = rast(floor(rf) + dk * 40.0), rl = step(0.18, fract(rf.y)) * step(0.14, fract(rf.x)) * step(fract(rf.y), 0.3 + 0.65 * urun);
      rl = mix(rl, 0.45, smoothstep(0.3, 0.9, fwidth(rf.x) + fwidth(rf.y)));
      isima = vec3(1.0, 0.62, 0.30) * vit * step(dk, 0.75) * (0.05 + (dk < 0.40 ? 0.26 * rl * mix(vec3(0.55), vec3(urun, fract(urun * 7.0), fract(urun * 13.0)), 0.75) * step(uv2.y, 2.5) : vec3(0.20) * smoothstep(0.5, 3.0, uv2.y) * (0.55 + 0.45 * smoothstep(0.02, 0.05, abs(length(vec2(vf - 0.5, (uv2.y - 1.0) * 0.28)) - 0.13)))) + 0.30 * smoothstep(2.6, 3.1, uv2.y)) * mix(vec3(1.0), dk < 0.15 ? vec3(0.65, 1.0, 1.7) : vec3(1.1, 0.85, 0.75), 0.6);
      dv = mix(dv, mix(vec3(0.06, 0.09, 0.08), vec3(0.16, 0.06, 0.04), step(0.5, dk)), duvar * step(uv2.y, 4.05) * step(0.03, vf) * (1.0 - vit));    // dükkân çerçevesi ve tabela şeridi
      // Erken yanan ışıklar, camda perde
      float yanik = step(h1, 0.16), perde = step(0.55, h2) * step(f.y, 0.35 + 0.4 * h1) * 0.0 + step(0.6, h2) * step(abs(f.x - 0.5), 0.5) * step(1.0 - pay.y - 0.28 * h1, f.y);
      isima += vec3(1.0, 0.44, 0.13) * yanik * cam * (0.16 + 0.42 * f.y * f.y) * (0.6 + 0.6 * h2);
      cam = max(cam, vit);
      diffuseColor.rgb = mix(dv, mix(vec3(0.016, 0.020, 0.028), vec3(0.42, 0.36, 0.29), perde * (1.0 - vit) * (kule ? 0.0 : 0.6)), cam);
      diffuseColor.rgb *= 1.0 - 0.45 * cam * smoothstep(1.0 - pay.y - 0.14, 1.0 - pay.y, f.y) * (1.0 - vit);                 // camın içerlek durduğu gölge
      if (bn.y > 0.5) diffuseColor.rgb = vec3(0.20, 0.17, 0.15) * (0.6 + 0.8 * ince);
      diffuseColor.rgb *= 0.62 + 0.38 * smoothstep(0.0, 3.0, vDunya.y);
      egri = (vec2(h1, h2) - 0.5) * 0.035 + (texture2D(uGurultu, uv2 * 0.12).gb - 0.5) * 0.03;`,
    puruz: 'roughnessFactor = mix(0.88, 0.10, cam);',
    isik: `outgoingLight = min(outgoingLight, vec3(1.6)) + isima;
      if (abs(bn.y) < 0.5) {                                  // cam gökyüzünü yansıtır; alçakta karşı bina görünür
        vec3 bak = normalize(vDunya - cameraPosition), wn = normalize(bn + (yanX ? vec3(0.0, egri.y, egri.x) : vec3(egri.x, egri.y, 0.0))), R = reflect(bak, wn);
        float fr = (kule ? 0.24 : 0.10) + 0.76 * pow(1.0 - max(dot(-bak, wn), 0.0), 5.0), acik = vTohum.y > 0.5 ? smoothstep(-0.05, 0.45, R.y + vDunya.y * 0.016 - 0.12) : 1.0;
        outgoingLight += cam * fr * mix(vec3(0.14, 0.085, 0.07), gokRenk(normalize(vec3(R.x, abs(R.y), R.z))), acik);
      }`,
  }), tum.length);
  {
    const m4 = new THREE.Matrix4();
    tum.forEach(([x, z, en, boy, derin], i) => bina.setMatrixAt(i, m4.makeScale(en, boy, derin).setPosition(x, 0, z)));
    bina.receiveShadow = true; bina.frustumCulled = false;
    grup.add(bina);
  }

  // --- Balkon, tente ve çatı eşyası ---
  {
    const balkon = [], tente = [], cati = [], depo = [], renkler = [0x8c2f22, 0x2f5a48, 0xb8862c, 0x35506e, 0x93422f];
    tum.slice(0, binalar.length).forEach(([x, z, en, boy], i) => {
      const su = tohum[i * 2];
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const yer = (u, y, d = 0) => [x + nx * (en / 2 + d) + Math.abs(nz) * u, y, z + nz * (en / 2 + d) + Math.abs(nx) * u, Math.atan2(nx, nz)];
        if (su < 0.7) { const w = su < 0.35 ? 2.5 : 2.0, n = Math.floor(9 / w); for (let k = -n; k < n; k++) for (let j = 0; 4.4 + j * 3.2 < boy - 4; j++) if (r() < A.balkon * 0.6) balkon.push([...yer((k + 0.5) * w, 4.4 + j * 3.2 + 0.45), 1, 0xffffff]); }
        for (let k = -2; k < 2; k++) if (r() < 0.6) tente.push([...yer((k + 0.5) * 3.6, 3.15), 1, renkler[Math.floor(r() * 5)]]);
      }
      for (let k = 0; k < 4; k++) cati.push([x + (r() - 0.5) * 13, boy, z + (r() - 0.5) * 13, r() * 6.28, 0.8 + r() * 0.8, 0xffffff]);
      if (su < 0.5) depo.push([x + (r() - 0.5) * 9, boy, z + (r() - 0.5) * 9, 0, 1, 0xffffff]);
    });
    const demir = 0x24262a, bp = [[kutu(1.5, 0.1, 0.45, 0, 0, 0.225), 0x8d8478], [kutu(1.5, 0.05, 0.04, 0, 0.9, 0.43), demir], [kutu(0.04, 0.05, 0.43, -0.73, 0.9, 0.22), demir], [kutu(0.04, 0.05, 0.43, 0.73, 0.9, 0.22), demir]];
    for (let k = 0; k <= 8; k++) bp.push([kutu(0.025, 0.9, 0.025, -0.73 + k * 0.1825, 0.45, 0.43), demir]);
    bp.push([kutu(0.5, 0.2, 0.16, 0.35, 0.15, 0.3), 0x7a3d24], [kutu(0.48, 0.18, 0.18, 0.35, 0.33, 0.3), 0x3d5e27]);        // saksı
    const mz = () => golgeli(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.75}));
    serp(grup, birlestir(bp), mz(), balkon);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute([-1.6, 0.35, 0.02, 1.6, 0.35, 0.02, 1.6, 0, 0.5, -1.6, 0, 0.5, -1.6, -0.18, 0.5, 1.6, -0.18, 0.5], 3));
    tg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.8, 0.6, 0, 0.8, 0.6, 0, 0.8, 0.6, 0, 0.8, 0.6, 0, 0.3, 1, 0, 0.3, 1], 3)); tg.setIndex([0, 3, 2, 0, 2, 1, 3, 4, 5, 3, 5, 2]);
    serp(grup, tg, golgeli(new THREE.MeshStandardMaterial({roughness: 0.9, side: THREE.DoubleSide}), {koseBas: 'varying float vTx;', kose: 'vTx = position.x;', parcaBas: 'varying float vTx;',
      renk: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.66, 0.56), step(0.5, fract(vTx * 1.25)));'}), tente);
    serp(grup, birlestir([[kutu(1.6, 1.1, 1.2, 0, 0.6, 0), 0x8a8780], [new THREE.CylinderGeometry(0.4, 0.4, 0.12, 12).translate(0, 1.2, 0), 0x3a3b3d]]), mz(), cati);
    serp(grup, birlestir([[new THREE.CylinderGeometry(1.2, 1.2, 2.2, 14).translate(0, 3, 0), 0x6a4a33], [new THREE.ConeGeometry(1.35, 0.8, 14).translate(0, 4.5, 0), 0x4a3526],
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [kutu(0.12, 2, 0.12, a * 0.8, 1, b * 0.8), demir])]), mz(), depo);
  }

  // --- Sokak ve park ağaçları: taç, çarpışma kutusunun (1,6 m) genişliğinde ---
  {
    const ton = () => { const k = 0.75 + r() * 0.45; return r() < 0.22 ? [1.5 * k, 0.95 * k, 0.45 * k] : [k, k, 0.85 * k]; }, l = agaclar.map(a => [a.x, 0, a.z, r() * 6.28, 1, ton()]);
    serp(grup, new THREE.CylinderGeometry(0.09, 0.15, 3, 8).translate(0, 1.5, 0), golgeli(new THREE.MeshStandardMaterial({color: 0x5a4636, roughness: 0.95})), l.map(a => [...a.slice(0, 5), 0xffffff]), {gol: true});
    serp(grup, tac(A.tac, 0.78, 1.85, 0.62, r).translate(0, 4.1, 0), yaprakMalz(golgeli, yap, {arka: 0.45, renk: 'diffuseColor.rgb *= 0.5 + 0.45 * smoothstep(2.2, 5.5, vDunya.y);'}), l, {gol: true});
    serp(grup, birlestir([[kutu(1.3, 0.06, 1.3, 0, 0.03, 0), 0x35261b]]), golgeli(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1})), l.map(a => [a[0], 0, a[2]]));
  }
  // --- Park etmiş arabalar ---
  {
    const cam = 0x10151b, lastik = 0x0b0b0c, pr = [[kutu(1.8, 0.55, 4.3, 0, 0.55, 0), 0xffffff], [kutu(1.72, 0.12, 4.0, 0, 0.88, 0), 0xffffff]];
    const kb = new THREE.CylinderGeometry(1.0, 1.25, 0.5, 4, 1).rotateY(Math.PI / 4).scale(0.94, 1, 1.35).translate(0, 1.16, 0.15).toNonIndexed(); kb.computeVertexNormals();
    pr.push([kb, cam], [kutu(1.28, 0.05, 1.75, 0, 1.42, 0.15), 0xffffff]);
    for (const x of [-0.82, 0.82]) for (const z of [-1.35, 1.35]) pr.push([new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16).rotateZ(Math.PI / 2).translate(x, 0.33, z), lastik], [new THREE.CylinderGeometry(0.19, 0.19, 0.26, 10).rotateZ(Math.PI / 2).translate(x, 0.33, z), 0x9a9da2]);
    for (const x of [-0.62, 0.62]) pr.push([kutu(0.38, 0.14, 0.04, x, 0.66, -2.16), 0xfff1d0], [kutu(0.38, 0.14, 0.04, x, 0.70, 2.16), 0x7a0c08]);
    pr.push([kutu(1.7, 0.16, 4.34, 0, 0.32, 0), 0x17181a]);
    const boya = [0xd4d7da, 0x6b7178, 0xb3241a, 0x2c5f99, 0xe4dfcf, 0x8d949b, 0xdd9a22, 0x3f7058];
    serp(grup, birlestir(pr), golgeli(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.28, metalness: 0.15, envMapIntensity: 1.2})), arabalar.map(a => [a.x, 0, a.z, a.en > a.derin ? Math.PI / 2 : 0, 1, boya[Math.floor(r() * 8)]]), {gol: true});
  }

  // --- Yer: yol, kaldırım, park, rıhtım ve deniz tek yüzeyde ---
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), golgeli(new THREE.MeshStandardMaterial({roughness: 0.9}), {
    parcaBas: `float su; vec3 wn;
      float yerY(vec2 w){ return texture2D(uGurultu, w * 1.1).a * 0.010 + texture2D(uGurultu, w * 0.35).b * 0.015; }`,
    renk: `
      vec2 w = vDunya.xz; float uzak = length(vDunya - cameraPosition), px = max(fwidth(w.x), fwidth(w.y)) + 1e-3, net = 1.0 - smoothstep(0.15, 0.6, px);
      float n1 = texture2D(uGurultu, w * 0.02).r, n2 = texture2D(uGurultu, w * 0.12).g, n3 = texture2D(uGurultu, w * 0.9).b;
      vec2 c2 = abs(mod(w + 40.0, 40.0) - 20.0); float enc = max(c2.x, c2.y);                 // ızgaradaki en yakın binanın ortasına uzaklık
      float kal = 1.0 - smoothstep(13.2 - px, 13.2 + px, enc), bord = smoothstep(13.0 - px, 13.0, enc) * (1.0 - smoothstep(13.2, 13.2 + px, enc));
      vec3 asf = vec3(0.070, 0.066, 0.066) * (0.55 + 0.55 * n3 + 0.35 * n1);
      float dikine = step(c2.y, 13.2), yatay = step(c2.x, 13.2); vec2 yan = 20.0 - c2; float en1 = dikine > 0.5 ? yan.x : yan.y, boy1 = dikine > 0.5 ? c2.y : c2.x, yolda = step(dikine + yatay, 1.5) * step(0.5, dikine + yatay);
      float cizgi = (1.0 - smoothstep(0.07, 0.07 + px, en1)) * step(boy1, 9.0) * step(0.45, fract((dikine > 0.5 ? w.y : w.x) / 3.0));
      float zebra = step(10.2, boy1) * step(boy1, 12.7) * smoothstep(0.0, 0.04 + px, abs(fract(en1 / 1.0 + 0.25) - 0.5) - 0.24) * step(en1, 6.4);
      float boya = max(cizgi, zebra) * yolda * net * (0.55 + 0.6 * n2);
      asf = mix(asf, vec3(0.62, 0.58, 0.50), clamp(boya, 0.0, 0.85));
      vec2 t2 = fract(w / 0.6), tw = fwidth(w / 0.6); float derz = mix(smoothstep(0.0, 0.05 + tw.x, t2.x) * smoothstep(0.0, 0.05 + tw.y, t2.y), 0.92, smoothstep(0.2, 0.6, tw.x + tw.y));
      vec3 tas = mix(vec3(0.30, 0.255, 0.215), vec3(0.36, 0.31, 0.26), rast(floor(w / 0.6))) * (0.6 + 0.6 * n3) * derz;
      vec3 col = mix(asf, tas, kal); col = mix(col, vec3(0.42, 0.38, 0.33), bord);
      // Park: x -77 ile -33 arası
      float park = smoothstep(-33.2 + px, -33.2 - px, w.x) * smoothstep(-77.0 - px, -77.0 + px, w.x) * step(-150.0, w.y);
      float patika = abs(w.x + 47.0 + sin(w.y * 0.06) * 6.0 + (n2 - 0.5) * 0.8);
      vec3 cim = mix(vec3(0.050, 0.085, 0.020), vec3(0.135, 0.150, 0.040), n1 * 0.5 + n2 * 0.5) * (0.5 + 0.9 * n3);
      cim = mix(vec3(0.36, 0.26, 0.17) * (0.65 + 0.5 * n3), cim, smoothstep(1.5, 1.7 + px, patika));
      col = mix(col, cim, park);
      // Rıhtım ve deniz
      float rih = smoothstep(-150.0 + px, -150.0 - px, w.y); col = mix(col, tas * vec3(1.05, 1.0, 0.92), rih); su = smoothstep(-172.0 + px, -172.0 - px, w.y);
      diffuseColor.rgb = mix(col, vec3(0.012, 0.030, 0.042), su);
      float duv = w.x > -33.0 && w.x < 113.0 && w.y > -153.0 && w.y < 33.0 ? length(max(c2 - 10.0, 0.0)) : 9.0; diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 1.6, duv);`,
    puruz: 'roughnessFactor = mix(mix(0.62 + 0.3 * n3, 0.95, max(kal, park)), 0.12, su);',
    normal: `if (su < 0.5) { float h0 = yerY(w), ince = 1.0 - smoothstep(8.0, 50.0, uzak); wn = normalize(vec3((h0 - yerY(w + vec2(0.03, 0.0))) / 0.03 * ince, 1.0, (h0 - yerY(w + vec2(0.0, 0.03))) / 0.03 * ince)); }
      else { vec2 a = texture2D(uGurultu, w * 0.03 + uT * vec2(0.006, 0.010)).gb + texture2D(uGurultu, w * 0.11 - uT * vec2(0.012, -0.008)).bg - 1.0; wn = normalize(vec3(a.x * 0.30, 1.0, a.y * 0.30)); }
      normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`,
    isik: `{ vec3 bak = normalize(vDunya - cameraPosition), R = reflect(bak, wn); R.y = abs(R.y); float fr = 0.03 + 0.97 * pow(1.0 - max(dot(-bak, wn), 0.0), 5.0);
      if (su > 0.5) outgoingLight = diffuseColor.rgb * 0.6 + gokRenk(R) * fr + vec3(1.0, 0.50, 0.20) * pow(max(dot(R, uGunes), 0.0), 180.0) * 5.0;
      else outgoingLight += gokRenk(R) * pow(1.0 - max(dot(-bak, wn), 0.0), 6.0) * (1.0 - kal) * (1.0 - park) * 0.22 * gunesVar(vDunya, vec3(0.0)); }`,
  }));
  yer.receiveShadow = true; yer.renderOrder = 2;
  grup.add(yer);

  // --- Rıhtım korkuluğu, yelkenliler, karşı kıyının sırtları, martılar ---
  {
    const pr = [[kutu(700, 0.07, 0.07, 0, 1.05, 0), 0x2b2d31], [kutu(700, 0.05, 0.05, 0, 0.6, 0), 0x2b2d31]];
    for (let x = -350; x <= 350; x += 4) pr.push([kutu(0.09, 1.05, 0.09, x, 0.52, 0), 0x2b2d31]);
    const k = new THREE.Mesh(birlestir(pr), yama(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.5}))); k.position.set(20, 0, -170.5); grup.add(k);
    const yelken = new THREE.BufferGeometry(); yelken.setAttribute('position', new THREE.Float32BufferAttribute([0.2, 1.4, 0, 3.6, 1.6, 0.4, 0.2, 9, 0, -0.2, 1.4, 0, -0.2, 7.5, 0, -2.8, 1.5, 0.3], 3)); yelken.computeVertexNormals();
    serp(grup, birlestir([[yelken, 0xf2e6d4], [kutu(6, 0.9, 1.6, 0, 0.5, 0), 0xe6ddd0], [kutu(0.12, 9, 0.12, 0, 4.6, 0), 0x55463a]]), yama(new THREE.MeshStandardMaterial({vertexColors: true, side: THREE.DoubleSide, roughness: 0.8})), [[-32, 0, -300, 0.4, 1.3], [48, 0, -380, -0.3, 1.5], [-95, 0, -460, 0.2, 1.6], [130, 0, -330, 0.6, 1.2]]);
    grup.add(sirt(ortak, GLSL, {R: 1500, renk: 'vec3(0.10, 0.065, 0.10)', boy: a => { const y = Math.abs(a > Math.PI ? a - Math.PI * 2 : a); return -8 + yumusak(0.14, 0.7, y) * (60 + 190 * fbm(Math.sin(a) * 5 + 9, Math.cos(a) * 5 + 3)); }}));
    grup.add(kuslar(ortak, GLSL, {sayi: 12, merkez: [10, 24, -150], R: 34, boy: 0.7, renk: 'vec3(0.16, 0.11, 0.10)', r}));
  }

  const cevre = cevreYap(cizici, grup, {yon: GUNES, renk: 0xffa860, guc: 3, hemi: [0x8f86b8, 0x5a4438, 1], goz: [0, 9, -40]});
  // Alçak güneş tam karşıda: parlak gövde patlayıp drone'u gizliyordu. Bu haritada gövde mat.
  const mat = new Map();
  return {
    bakan(drone) { if (!mat.has(drone)) { const l = []; drone.traverse(n => { if (n.material?.roughness < 0.62) { l.push([n.material, n.material.roughness]); n.material.roughness = 0.62; } }); mat.set(drone, l); } },
    grup, cevre: cevre.texture, gunesYon: GUNES, gunesRenk: 0xffa25a, gunesGuc: 5.0, gokGuc: 1.1, golge: A.golge, pozlama: 0.95,
    parlama: {esik: [1.6, 6], guc: 0.02, isin: 0.22},
    guncelle(gecen) { ortak.uT.value += gecen; },
    sisle(m) { return yama(m, {isik: 'outgoingLight = min(outgoingLight, vec3(1.5));'}); }, kapi: kapiParla(0.6), bosalt() { for (const l of mat.values()) for (const [m, p] of l) m.roughness = p; bosaltYap(grup, dokular, cevre)(); },
  };
}
