// Tanıtımdaki yarı saydam 3D manken. Hazır model yok: gövde, birbirine yumuşakça eriyen basit
// şekillerden (küre, koni) hesaplanır ve ağa çevrilir. Yalnızca tanıtım açıkken çizer.
// Ölçüler metre. Kişi +z'ye bakar, sağı -x'tir.
import * as THREE from './three.module.min.js';

// --- Şekil: işaretli uzaklık (eksi = içeride) ---
const kure = (m, r) => (x, y, z) => {                       // m: merkez, r: üç yarıçap
  const a = (x - m[0]) / r[0], b = (y - m[1]) / r[1], c = (z - m[2]) / r[2], k = Math.hypot(a, b, c);
  return k < 1e-6 ? -Math.min(...r) : k * (k - 1) / Math.hypot(a / r[0], b / r[1], c / r[2]);
};
const koni = (a, b, ra, rb) => {                            // a'dan b'ye incelen yuvarlak uçlu kol/bacak
  const u = b.map((v, i) => v - a[i]), uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2;
  return (x, y, z) => {
    const p = x - a[0], q = y - a[1], s = z - a[2], t = Math.max(0, Math.min(1, (p * u[0] + q * u[1] + s * u[2]) / uu));
    return Math.hypot(p - t * u[0], q - t * u[1], s - t * u[2]) - ra - t * (rb - ra);
  };
};
const birlesik = (parcalar, k) => (x, y, z) => {            // k: eklem yerlerinin yumuşaklığı
  let d = 1e9;
  for (const f of parcalar) { const e = f(x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k / 4; }
  return d;
};

// Şekli üçgen ağa çevirir (surface nets). Önce kaba bloklara bakar: yüzeyden uzak yerler atlanır.
function agaCevir(f, alt, ust, h) {
  const n = alt.map((a, i) => Math.ceil((ust[i] - a) / h) + 1), [nx, ny, nz] = n;
  const D = new Float32Array(nx * ny * nz).fill(1), B = 4, yer = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = f(alt[0] + (i + 1.5) * h, alt[1] + (j + 1.5) * h, alt[2] + (k + 1.5) * h), uzak = Math.abs(d) > h * 9;
    for (let c = k; c < Math.min(k + B, nz); c++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++)
      D[yer(a, b, c)] = uzak ? d : f(alt[0] + a * h, alt[1] + b * h, alt[2] + c * h);
  }
  const no = new Int32Array(D.length).fill(-1), nokta = [], normal = [], ucgen = [];
  const KOSE = [0, 1, 2, 3, 4, 5, 6, 7].map(q => [q & 1, q >> 1 & 1, q >> 2]);
  const KENAR = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) KENAR.push([a, a | b]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = KOSE.map(([a, b, c]) => D[yer(i + a, j + b, k + c)]);
    let s = 0; for (const x of v) s += x < 0;
    if (!s || s === 8) continue;
    const p = [0, 0, 0]; let say = 0;
    for (const [a, b] of KENAR) if (v[a] < 0 !== v[b] < 0) {
      const t = v[a] / (v[a] - v[b]); say++;
      for (let q = 0; q < 3; q++) p[q] += KOSE[a][q] + t * (KOSE[b][q] - KOSE[a][q]);
    }
    const [x, y, z] = p.map((q, e) => alt[e] + ([i, j, k][e] + q / say) * h), e = 0.004;
    no[yer(i, j, k)] = nokta.length / 3;
    nokta.push(x, y, z);
    const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], u = Math.hypot(...g) || 1;
    normal.push(g[0] / u, g[1] / u, g[2] / u);
  }
  const dort = (a, b, c, d, ters) => ters ? ucgen.push(a, c, b, a, d, c) : ucgen.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const ic = D[yer(i, j, k)] < 0;
    if (ic !== D[yer(i + 1, j, k)] < 0) dort(no[yer(i, j - 1, k - 1)], no[yer(i, j, k - 1)], no[yer(i, j, k)], no[yer(i, j - 1, k)], !ic);
    if (ic !== D[yer(i, j + 1, k)] < 0) dort(no[yer(i - 1, j, k - 1)], no[yer(i - 1, j, k)], no[yer(i, j, k)], no[yer(i, j, k - 1)], !ic);
    if (ic !== D[yer(i, j, k + 1)] < 0) dort(no[yer(i - 1, j - 1, k)], no[yer(i, j - 1, k)], no[yer(i, j, k)], no[yer(i - 1, j, k)], !ic);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(nokta, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(ucgen);
  return g;
}

// --- Beden ---
const govde = () => [
  kure([0, 1.665, 0.01], [0.077, 0.108, 0.094]), kure([0, 1.6, 0.035], [0.052, 0.055, 0.055]),
  koni([0, 1.45, -0.015], [0, 1.6, 0], 0.056, 0.05),
  koni([-0.14, 1.415, -0.015], [0.14, 1.415, -0.015], 0.058, 0.058), kure([0, 1.31, 0], [0.165, 0.165, 0.108]),
  kure([0, 1.12, 0], [0.134, 0.18, 0.092]), kure([0, 0.96, -0.005], [0.146, 0.12, 0.1]),
  ...[-1, 1].flatMap(s => [
    koni([s * 0.088, 0.9, 0], [s * 0.098, 0.5, 0.012], 0.081, 0.054), koni([s * 0.098, 0.5, 0.012], [s * 0.102, 0.08, -0.015], 0.053, 0.036),
    kure([s * 0.1, 0.36, -0.022], [0.05, 0.13, 0.056]), koni([s * 0.103, 0.045, -0.035], [s * 0.125, 0.03, 0.12], 0.042, 0.032)]),
];
const kol = (omuz, dirsek, bilek) => [kure(omuz, [0.062, 0.066, 0.062]), koni(omuz, dirsek, 0.05, 0.039), koni(dirsek, bilek, 0.041, 0.025)];
// El: telefonu (yarı genişliği W) yandan tutar. s: hangi yandan (+1 / -1). Orta noktası telefonun ortasıdır.
const W = 0.058;
const el = (s, bilek) => [
  koni(bilek, [s * (W + 0.018), -0.012, -0.045], 0.025, 0.026), kure([s * (W + 0.016), -0.014, -0.01], [0.021, 0.019, 0.05]),
  ...[0, 1, 2, 3].flatMap(i => { const z = -0.035 + i * 0.023; return [koni([s * (W + 0.02), -0.02, z], [s * (W - 0.012), -0.024, z + 0.004], 0.011, 0.01), koni([s * (W - 0.012), -0.024, z + 0.004], [s * (W - 0.036), -0.019, z + 0.006], 0.01, 0.008)]; }),
  koni([s * (W + 0.02), 0, -0.04], [s * (W + 0.006), 0.017, 0], 0.014, 0.012), koni([s * (W + 0.006), 0.017, 0], [s * (W - 0.02), 0.018, 0.03], 0.012, 0.009),
];
const bedenAgi = parcalar => agaCevir(birlesik(parcalar, 0.055), [-0.34, -0.03, -0.2], [0.34, 1.82, 0.4], 0.0135);

// --- Malzeme: cam gibi. Kenarlar parlak ve dolu, ortası saydam. ---
const cam = (yan, guc) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: yan, uniforms: {guc: {value: guc}},
  vertexShader: 'varying vec3 n,b;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;b=-p.xyz;gl_Position=projectionMatrix*p;}',
  fragmentShader: `varying vec3 n,b;uniform float guc;void main(){
    vec3 N=normalize(n),V=normalize(b);if(!gl_FrontFacing)N=-N;
    float k=pow(1.-clamp(dot(N,V),0.,1.),1.7),i=.5+.5*dot(N,normalize(vec3(-.45,.75,.5)));
    float par=pow(max(dot(N,normalize(normalize(vec3(-.45,.75,.5))+V)),0.),40.);
    gl_FragColor=vec4(mix(vec3(.68,.77,.86),vec3(1.),i*i*.9+k*.5)+par*.25,guc*(.36+.34*i+.5*k+par*.3));}`});
const CAM = [[cam(THREE.BackSide, 0.35), 1], [new THREE.MeshBasicMaterial({colorWrite: false}), 2], [cam(THREE.FrontSide, 1), 3]];
// Sıra: arka yüzler, sonra yalnız derinlik (üst üste binen parçaların içi görünmesin), sonra ön yüzler.
function camMesh(geo) {
  const g = new THREE.Group();
  for (const [m, sira] of CAM) { const x = new THREE.Mesh(geo, m); x.renderOrder = sira; g.add(x); }
  return g;
}
function telefon() {
  const g = new THREE.Group();
  const kutu = (x, y, z, renk, yy) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), new THREE.MeshBasicMaterial({color: renk})); m.position.y = yy; g.add(m); };
  kutu(W * 2, 0.012, 0.235, 0x05070a, 0); kutu(W * 2 - 0.01, 0.002, 0.215, 0x56b4e9, 0.0066);
  const ok = new THREE.Mesh(new THREE.CircleGeometry(0.03, 3), new THREE.MeshBasicMaterial({color: 0xffffff}));      // ileri yönü
  ok.rotation.set(-Math.PI / 2, 0, Math.PI * 1.5); ok.position.set(0, 0.0085, 0.04); g.add(ok);
  return g;
}
function zemin(sahne) {
  const g = new THREE.GridHelper(3, 12, 0x5b6b7a, 0x36414c); g.position.y = -0.004; sahne.add(g);
  const golge = new THREE.Mesh(new THREE.CircleGeometry(0.3, 40), new THREE.MeshBasicMaterial({color: 0x0a0d10, transparent: true, opacity: 0.6}));
  golge.rotation.x = -Math.PI / 2; sahne.add(golge);
}
const yumusak = (t, a, b) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

// Her sahne: {sahne, kamera, adim(t sn)}. adim, düz tutma halkasının doluluğunu (0-1) döndürebilir.
const SAHNELER = {
  arm() {                                    // telefonu önünde, iki eliyle: eğer, sonra 2 sn düz tutar
    const sahne = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(24, 0.75, 0.1, 20), M = [0, 1.14, 0.36];
    zemin(sahne);
    const kollar = [-1, 1].flatMap(s => kol([s * 0.19, 1.405, -0.015], [s * 0.25, 1.13, 0.03], [s * 0.1, 1.115, 0.27]));
    sahne.add(camMesh(bedenAgi([...govde(), ...kollar])));
    const eller = new THREE.Group(); eller.position.set(...M);
    eller.add(telefon());
    for (const s of [-1, 1]) eller.add(camMesh(agaCevir(birlesik(el(s, [s * 0.1, -0.025, -0.09]), 0.014), s < 0 ? [-0.14, -0.06, -0.13] : [0, -0.06, -0.13], s < 0 ? [0, 0.05, 0.08] : [0.14, 0.05, 0.08], 0.005)));
    sahne.add(eller);
    return {sahne, kamera, adim(t) {
      const u = t % 5.5;
      eller.rotation.x = 0.6 * (yumusak(u, 0.4, 1) - yumusak(u, 1.6, 2.2));
      const a = 1.0 + 0.22 * Math.sin(t * 0.5);                          // yandan, hafif önden
      kamera.position.set(Math.sin(a) * 4.7, 1.75, Math.cos(a) * 4.7); kamera.lookAt(0, 0.93, 0.08);
      return u > 5.3 ? 0 : Math.max(0, Math.min(1, (u - 2.3) / 2));
    }};
  },
  kamera() {                                 // telefon sağ yanda, arka kamera yeri görüyor; kaldırıp indirir
    const sahne = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(24, 0.75, 0.1, 20);
    zemin(sahne);
    const O = [-0.19, 1.405, -0.015], T = new THREE.Vector3(-0.56, 1.12, 0.24);
    const bilek = [T.x + 0.1, T.y - 0.025, T.z - 0.09];
    sahne.add(camMesh(bedenAgi([...govde(), ...kol([0.19, 1.405, -0.015], [0.25, 1.12, -0.03], [0.265, 0.88, 0.05]), kure([0.264, 0.8, 0.062], [0.022, 0.062, 0.042]), koni([0.262, 0.76, 0.07], [0.252, 0.69, 0.08], 0.024, 0.017), koni([0.262, 0.83, 0.08], [0.245, 0.77, 0.115], 0.016, 0.012)])));
    const omuz = new THREE.Group(); omuz.position.set(...O);
    const y = v => v.map((a, i) => a - O[i]);
    omuz.add(camMesh(agaCevir(birlesik(kol([0, 0, 0], y([-0.33, 1.17, 0.0]), y(bilek)), 0.05), [-0.36, -0.37, -0.1], [0.09, 0.09, 0.25], 0.0115)));
    sahne.add(omuz);
    const eller = new THREE.Group();
    eller.add(telefon(), camMesh(agaCevir(birlesik(el(1, [0.1, -0.025, -0.09]), 0.014), [0, -0.06, -0.13], [0.14, 0.05, 0.08], 0.005)));
    sahne.add(eller);
    const isik = new THREE.MeshBasicMaterial({color: 0x56b4e9, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide});
    const koniMesh = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1, 4, 1, true).rotateY(Math.PI / 4), isik);
    const taban = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.48), new THREE.MeshBasicMaterial({color: 0xf3e3a8, transparent: true, opacity: 0.75}));
    taban.rotation.x = -Math.PI / 2; taban.position.set(T.x, 0.002, T.z);        // aydınlık zemin
    sahne.add(koniMesh, taban);
    return {sahne, kamera, adim(t) {
      const a = 0.3 * (0.5 - 0.5 * Math.cos(t * 1.5));
      omuz.rotation.z = -a;
      eller.position.copy(T).sub(omuz.position).applyAxisAngle(new THREE.Vector3(0, 0, 1), -a).add(omuz.position);
      const h = eller.position.y - 0.01;
      koniMesh.scale.y = h; koniMesh.position.set(eller.position.x, h / 2, eller.position.z);
      taban.position.x = eller.position.x;
      const b = Math.PI + 0.28 + 0.16 * Math.sin(t * 0.5);                // arkadan: sağı ekranda da sağda
      kamera.position.set(Math.sin(b) * 5, 2.05, Math.cos(b) * 5); kamera.lookAt(-0.2, 0.9, 0.05);
    }};
  },
};

// kaplar: [{ad, tuval, halka?}]. Çizmeye başlar; dönen işlev durdurur ve belleği boşaltır.
export function figurBaslat(kaplar) {
  const cizici = new THREE.WebGLRenderer({antialias: true, alpha: true});
  cizici.setClearColor(0, 0);
  const isler = kaplar.map(k => ({...k, ...SAHNELER[k.ad](), x: k.tuval.getContext('2d')}));
  const sakin = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let istek = 0, son = -1e9;
  const ciz = zaman => {
    istek = requestAnimationFrame(ciz);
    if (zaman - son < 30) return;                         // ~30 kare/sn yeter, telefon ısınmasın
    son = zaman;
    for (const i of isler) {
      const en = Math.round(i.tuval.clientWidth * Math.min(2, devicePixelRatio)), boy = Math.round(en * 4 / 3);
      if (!en) continue;                                  // bu adım görünmüyor
      if (i.tuval.width !== en || i.tuval.height !== boy) { i.tuval.width = en; i.tuval.height = boy; }
      cizici.setSize(en, boy, false);
      const dolu = i.adim(sakin ? 5.2 : zaman / 1000);
      if (i.halka) i.halka(dolu);
      cizici.render(i.sahne, i.kamera);
      i.x.clearRect(0, 0, en, boy); i.x.drawImage(cizici.domElement, 0, 0);
    }
  };
  istek = requestAnimationFrame(ciz);
  return () => {
    cancelAnimationFrame(istek);
    for (const i of isler) i.sahne.traverse(m => m.geometry?.dispose());
    cizici.dispose(); cizici.forceContextLoss();
  };
}
