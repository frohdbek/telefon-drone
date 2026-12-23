// Hedef tank: gövde, kule, patlama ve duman. Belirli bir gerçek tank değildir; yanlarındaki beyaz çarpı
// "atış hedefi" demektir. Çarpışma kutusu ucus.js'tedir (3,4 x 6,4 x 2,6 m), namlu kutunun dışına taşar.
import * as THREE from './three.module.min.js';
import {birlestir, tohumlu} from './manzara.js';
import {SON, levha} from './manzara_arac.js';

const kutu = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const YESIL = 0x5b6140, KOYU = 0x44492f, PALET = 0x24221f, METAL = 0x3a3b36, BEYAZ = 0xe8e4d8;

// Yandan görünüş (z, y) kalınlaştırılır: eğik ön zırh, dik arka.
function profil(noktalar, en) {
  const s = new THREE.Shape(noktalar.map(([z, y]) => new THREE.Vector2(z, y)));
  return new THREE.ExtrudeGeometry(s, {depth: en, bevelEnabled: false}).translate(0, 0, -en / 2).rotateY(-Math.PI / 2);
}
function palet(x) {
  const p = [], n = 7, R = 0.42;
  const s = new THREE.Shape(); s.absarc(2.45, 0.52, 0.46, -Math.PI / 2, Math.PI / 2); s.absarc(-2.5, 0.6, 0.42, Math.PI / 2, Math.PI * 1.5); s.closePath();
  p.push([new THREE.ExtrudeGeometry(s, {depth: 0.56, bevelEnabled: false, curveSegments: 8}).translate(0, 0, -0.28).rotateY(-Math.PI / 2).translate(x, 0, 0), PALET]);
  for (let i = 0; i < n; i++) {
    const z = -2.15 + i * 0.7;
    p.push([new THREE.CylinderGeometry(R * 0.8, R * 0.8, 0.62, 14).rotateZ(Math.PI / 2).translate(x, 0.42, z), KOYU], [new THREE.CylinderGeometry(0.13, 0.13, 0.68, 8).rotateZ(Math.PI / 2).translate(x, 0.42, z), METAL]);
  }
  for (let z = -2.8; z <= 2.8; z += 0.28) p.push([kutu(0.6, 0.05, 0.1, x, 1.05, z), 0x1b1a18]);       // palet baklaları
  p.push([kutu(0.72, 0.05, 6.1, x, 1.2, 0), YESIL], [kutu(0.05, 0.42, 5.2, x + Math.sign(x) * 0.34, 1.0, 0.1), YESIL]);
  return p;
}
function govde() {
  const p = [[profil([[-3.15, 0.92], [-2.3, 1.42], [3.0, 1.42], [3.15, 0.95], [2.8, 0.48], [-2.6, 0.48]], 2.16), YESIL], ...palet(-1.38), ...palet(1.38)];
  for (let i = 0; i < 6; i++) p.push([kutu(0.3, 0.09, 0.34, -0.88 + i * 0.35, 1.24, -2.72), KOYU]);
  for (let i = 0; i < 5; i++) p.push([kutu(1.7, 0.03, 0.09, 0, 1.45, 1.8 + i * 0.22), 0x2c2f22]);        // motor ızgarası
  p.push([new THREE.CylinderGeometry(0.17, 0.17, 1.5, 12).rotateZ(Math.PI / 2).translate(0, 1.3, 3.22), METAL]);
  for (const s of [-1, 1]) {
    p.push([new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12).rotateX(Math.PI / 2).translate(s * 0.8, 1.38, -2.6), 0xb8b49a], [kutu(0.5, 0.26, 1.1, s * 1.38, 1.36, 1.9), KOYU]);
    for (const e of [-1, 1]) p.push([kutu(0.02, 0.09, 0.72).rotateX(e * 0.62).translate(s * 1.75, 1.0, -0.4), BEYAZ]);   // atış hedefi çarpısı
  }
  return birlestir(p);
}
function kule() {
  const p = [[new THREE.CylinderGeometry(0.88, 1.18, 0.58, 10).scale(1, 1, 1.28).translate(0, 1.74, 0.1), YESIL], [new THREE.CylinderGeometry(0.6, 0.88, 0.14, 10).scale(1, 1, 1.28).translate(0, 2.1, 0.1), YESIL],
    [kutu(0.8, 0.42, 0.5, 0, 1.76, -1.35), KOYU], [new THREE.CylinderGeometry(0.085, 0.1, 3.5, 12).rotateX(Math.PI / 2).translate(0, 1.8, -3.2), YESIL],
    [new THREE.CylinderGeometry(0.15, 0.15, 0.55, 12).rotateX(Math.PI / 2).translate(0, 1.8, -3.5), KOYU], [new THREE.CylinderGeometry(0.115, 0.115, 0.22, 12).rotateX(Math.PI / 2).translate(0, 1.8, -4.9), METAL],
    [new THREE.CylinderGeometry(0.3, 0.32, 0.18, 14).translate(-0.4, 2.24, 0.25), KOYU], [new THREE.CylinderGeometry(0.26, 0.28, 0.12, 14).translate(0.42, 2.22, 0.3), KOYU],
    [new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6).rotateX(Math.PI / 2).translate(-0.4, 2.46, -0.2), METAL], [kutu(0.12, 0.16, 0.36, -0.4, 2.42, 0.3), METAL],
    [new THREE.CylinderGeometry(0.008, 0.014, 1.7, 5).translate(0.62, 2.9, 1.0), 0x1a1a1a], [kutu(1.5, 0.34, 0.5, 0, 1.78, 1.6), KOYU]];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.push([new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8).rotateX(-1.0).rotateY(s * -0.5).translate(s * (0.92 + i * 0.03), 1.86, -0.75 + i * 0.13), METAL]);   // sis bombaları
  return birlestir(p);
}

// Patlama ve duman tek ağda. uT: vuruştan beri geçen saniye (-1: hiç vurulmadı, hiçbir şey çizilmez).
function patlama(sayi, ruzgar) {
  const g = levha(), r = tohumlu(5), t = new Float32Array(sayi * 4);
  for (let i = 0; i < t.length; i++) t[i] = r();
  for (let i = 0; i < sayi; i++) t[i * 4 + 3] = (i + 0.5) / sayi;           // tür payları sabit kalsın
  g.setAttribute('t', new THREE.InstancedBufferAttribute(t, 4)); g.instanceCount = sayi;
  const u = {uT: {value: -1}, uRuzgar: {value: new THREE.Vector2(...ruzgar)}};
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: u, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute vec4 t; uniform float uT; uniform vec2 uRuzgar; varying vec2 k; varying vec4 vR; varying float vS;
      void main(){ k = position.xy; vS = t.x * 9.0; vec3 y = vec3(0.0); float b = 0.0; vR = vec4(0.0);
        float a = t.x * 6.283, e = t.y * 1.45; vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
        if (uT >= 0.0) {
          if (t.w < 0.34) {                                       // alev topu
            float o = uT / (0.55 + t.z * 0.75);
            y = d * (1.0 + 4.2 * t.z) * (1.0 - exp(-uT * 5.0)) + vec3(0.0, 1.2 + uT * 1.8, 0.0); b = (0.9 + t.z * 1.3) * (0.5 + 1.3 * min(o, 1.0));
            vR = vec4(mix(vec3(2.5, 0.95, 0.16), vec3(0.26, 0.095, 0.035), smoothstep(0.0, 0.75, o)), 0.95 * smoothstep(1.0, 0.45, o));
          } else if (t.w < 0.52) {                                // savrulan kıvılcım ve parça
            float o = uT / (1.1 + t.z);
            y = d * (7.0 + 13.0 * t.z) * (1.0 - exp(-uT * 1.4)) / 1.4 + vec3(0.0, 1.5 - 4.9 * uT * uT, 0.0); y.y = max(y.y, 0.05); b = 0.05 + 0.07 * t.z;
            vR = vec4(vec3(3.2, 1.5, 0.4), smoothstep(1.0, 0.6, o));
          } else {                                                // durmadan yükselen duman, dibinde ateş
            float f = fract(t.z + uT * 0.10), ac = smoothstep(0.0, 1.4, uT);
            y = vec3(cos(a) * t.y * 0.9, 1.3 + 13.0 * f, sin(a) * t.y * 0.9) + vec3(uRuzgar.x, 0.0, uRuzgar.y) * 7.0 * f * f; b = 0.6 + 3.0 * f;
            vR = vec4(mix(vec3(1.5, 0.45, 0.06), mix(vec3(0.030), vec3(0.17, 0.165, 0.155), f), smoothstep(0.02, 0.11, f)), 0.62 * ac * smoothstep(0.0, 0.04, f) * smoothstep(1.0, 0.45, f));
          }
        }
        vec4 v = modelViewMatrix * vec4(y, 1.0); float c = cos(vS + uT * 0.3), s = sin(vS + uT * 0.3); v.xy += mat2(c, s, -s, c) * position.xy * b; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 k; varying vec4 vR; varying float vS;
      void main(){ float u = length(k), n = sin(k.x * 5.0 + vS) * sin(k.y * 4.6 - vS * 1.3) * 0.5 + sin(k.x * 11.0 - vS) * sin(k.y * 10.0 + vS) * 0.25;
        float a = smoothstep(1.0, 0.25, u + n * 0.35) * vR.a; if (a < 0.004) discard; gl_FragColor = vec4(vR.rgb * (0.85 + n * 0.45), a);${SON}}`}));
  m.frustumCulled = false; m.renderOrder = 7;
  return {mesh: m, u};
}

// kapilar: haritanın hedefleri. isaretler: her hedefin üstündeki işaretin malzemesi (kapı malzemesi gibi boyanır).
// guncelle(i, vuruldu, gecenSure, siradaki): o hedefin görünüşü. Uçarken yeni malzeme yaratılmaz (derleme ekranı dondurur).
export function hedefleriKur(grup, kapilar, dusuk) {
  const g = govde(), k = kule(), ortak = {vertexColors: true, roughness: 0.82, metalness: 0.1};
  const saglam = new THREE.MeshStandardMaterial(ortak), yanik = new THREE.MeshStandardMaterial({...ortak, color: 0x2a2623, roughness: 1});
  const isaretGeo = new THREE.ConeGeometry(0.75, 1.5, 4).rotateX(Math.PI), r = tohumlu(12);
  const liste = kapilar.map(h => {
    const ana = new THREE.Group(), gm = new THREE.Mesh(g, saglam), km = new THREE.Mesh(k, saglam), p = patlama(dusuk ? 60 : 130, [0.9, 0.35]);
    ana.position.set(h.x, 0, h.z); ana.rotation.y = -h.yon * Math.PI / 180;
    km.rotation.y = (r() - 0.5) * 0.9;
    for (const m of [gm, km]) { m.castShadow = m.receiveShadow = true; ana.add(m); }
    p.mesh.position.set(h.x, 0, h.z);
    const malz = new THREE.MeshStandardMaterial({depthTest: false, transparent: true, opacity: 0.92}), isaret = new THREE.Mesh(isaretGeo, malz);
    isaret.position.set(h.x, 5, h.z); isaret.renderOrder = 9;
    grup.add(ana, p.mesh, isaret);
    return {gm, km, p, malz, isaret, aci: km.rotation.y};
  });
  // Hazır enkaz (süs değil, bilerek): yanık malzeme harita açılırken derlensin.
  const eski = new THREE.Mesh(g, yanik); eski.position.set(-70, -0.25, -20); eski.rotation.set(0.05, 0.9, 0.08); eski.castShadow = true; grup.add(eski);
  const eskiK = new THREE.Mesh(k, yanik); eskiK.position.set(-66, -1.2, -16); eskiK.rotation.set(0.5, 2.1, 0.3); grup.add(eskiK);
  return {
    isaretler: liste.map(l => l.malz),
    guncelle(i, vuruldu, t, siradaki, an) {
      const {gm, km, p, isaret, aci} = liste[i];
      vuruldu &&= t >= 0;                      // patlama vuruştan bir an sonra başlar
      gm.material = km.material = vuruldu ? yanik : saglam;
      p.u.uT.value = vuruldu ? t : -1;
      // Kule patlamayla havalanır, dönerek yanına düşer.
      const o = vuruldu ? Math.min(1, t / 1.5) : 0;
      km.position.set(o * 1.5, 13 * o * (1 - o) - 0.75 * o, o * 0.6);
      km.rotation.set(o * 0.32, aci + o * 4.2, o * -0.38);
      isaret.visible = siradaki;
      isaret.position.y = 5 + Math.sin(an * 2.6) * 0.3; isaret.rotation.y = an * 1.4;
    },
  };
}
