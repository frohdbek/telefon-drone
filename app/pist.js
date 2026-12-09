// 3D pist: sahne, drone, kapılar, kamera. Hem telefon uygulaması (app/index.html)
// hem bilgisayardaki izleme sayfası (drone.html) bunu kullanır.
// Fizik ve kapı sayacı ucus.js içinde (önce o yüklenmeli: Ucus, Yaris, KAPILAR, UCUS, RAD).
import * as THREE from './three.module.min.js';

const YER = 0.13;        // drone gövdesinin yerden yüksekliği (m)

// kap: çizimin konacağı öğe.  olay(tur, bilgi): kapı geçildi ('kapi') ya da tur bitti ('bitti').
export function pistKur({kap = document.body, olay = () => {}, pikselSiniri = 2} = {}) {
  const ucus = new Ucus(), yaris = new Yaris();
  let enIyi = null;
  try { enIyi = parseFloat(localStorage.getItem('enIyi')) || null; } catch {}   // gizli sekmede olmayabilir

  // --- Sahne ---
  const cizici = new THREE.WebGLRenderer({antialias: true});
  cizici.setPixelRatio(Math.min(devicePixelRatio, pikselSiniri));
  cizici.shadowMap.enabled = true;
  kap.appendChild(cizici.domElement);
  const sahne = new THREE.Scene();
  sahne.background = new THREE.Color(0x8fb8d8);
  sahne.fog = new THREE.Fog(0x8fb8d8, 45, 130);
  const kamera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  function boyut(){
    // Sayfanın kendisine çiziyorsak pencere boyutunu kullan: body'nin yüksekliği
    // içeriği kadardır (çizimin kendisi kadar), pencereye göre büyümezdi.
    const tum = kap === document.body;
    const en = tum ? innerWidth : kap.clientWidth, boy = tum ? innerHeight : kap.clientHeight;
    cizici.setSize(en, boy);
    kamera.aspect = en / boy;
    // Dik telefonda ekran dar: görüş açısını büyüt ki kapılar yine görünsün.
    kamera.fov = kamera.aspect < 1 ? 75 : 60;
    kamera.updateProjectionMatrix();
  }
  addEventListener('resize', boyut); boyut();

  sahne.add(new THREE.HemisphereLight(0xe6f2ff, 0x4a5a40, 1.8));
  // Güneş drone'un tam tepesinde: gölge, drone'un yerdeki konumunu gösterir.
  const gunes = new THREE.DirectionalLight(0xffffff, 2);
  gunes.castShadow = true;
  gunes.shadow.camera.far = 60;
  sahne.add(gunes, gunes.target);
  const yer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400),
                             new THREE.MeshStandardMaterial({color: 0x4f7a4a}));
  yer.rotation.x = -Math.PI / 2;
  yer.receiveShadow = true;
  sahne.add(yer);
  const izgara = new THREE.GridHelper(2 * UCUS.SINIR, UCUS.SINIR, 0x3c6038, 0x44703f);
  izgara.position.y = 0.01;
  sahne.add(izgara);
  const kalkis = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.02, 40),
                                new THREE.MeshStandardMaterial({color: 0xdddddd}));
  kalkis.position.y = 0.02;
  kalkis.receiveShadow = true;
  sahne.add(kalkis);

  // --- Kapılar: turuncu = sıradaki, yeşil = geçildi, gri = sonra ---
  const kapiRenk = KAPILAR.map(k => {
    const grup = new THREE.Group(), malzeme = new THREE.MeshStandardMaterial();
    grup.position.set(k.x, 0, k.z);
    grup.rotation.y = -k.yon * RAD;
    const ust = k.y + KAPI_BOY / 2, kenar = 0.24;
    const cubuk = (en, boy, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(en, boy, kenar), malzeme);
      m.position.set(x, y, 0);
      grup.add(m);
    };
    for (const yan of [-1, 1]) cubuk(kenar, ust + kenar, yan * (KAPI_EN + kenar) / 2, (ust + kenar) / 2);
    cubuk(KAPI_EN, kenar, 0, ust + kenar / 2);
    cubuk(KAPI_EN, kenar, 0, k.y - KAPI_BOY / 2 - kenar / 2);
    sahne.add(grup);
    return malzeme;
  });
  function kapilariBoya(){
    kapiRenk.forEach((m, i) => {
      m.color.set(i < yaris.gecilen ? 0x33bb66 : i === yaris.gecilen ? 0xff7a1a : 0x8a94a0);
      m.emissive.set(i === yaris.gecilen ? 0x993300 : 0x000000);
    });
  }

  // --- Drone: burnu -Z yönüne bakar ---
  const drone = new THREE.Group();
  drone.rotation.order = 'YXZ';            // önce yön, sonra burun, sonra yatış
  sahne.add(drone);
  function parca(geo, renk, x, y, z){
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color: renk}));
    m.position.set(x, y, z);
    m.castShadow = true;
    drone.add(m);
    return m;
  }
  parca(new THREE.BoxGeometry(0.5, 0.16, 0.8), 0xeeeeee, 0, 0, 0);
  parca(new THREE.BoxGeometry(0.3, 0.1, 0.12), 0xff5533, 0, 0.02, -0.44);   // kırmızı burun
  const pervaneler = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const kol = parca(new THREE.BoxGeometry(0.95, 0.06, 0.1), 0x555b66, x * 0.35, 0, z * 0.35);
    kol.rotation.y = -x * z * Math.PI / 4;
    parca(new THREE.CylinderGeometry(0.08, 0.08, 0.18), 0x222222, x * 0.65, 0.04, z * 0.65);
    const pal = parca(new THREE.BoxGeometry(0.75, 0.015, 0.07), z < 0 ? 0xff8866 : 0x88bbff, x * 0.65, 0.15, z * 0.65);
    pervaneler.push([pal, x * z]);          // komşu pervaneler ters yöne döner
  }

  // Drone'un üstündeki ok sıradaki kapıyı gösterir.
  const ok = new THREE.Group();
  const okUcu = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 16), new THREE.MeshBasicMaterial({color: 0xff7a1a}));
  okUcu.rotation.x = Math.PI / 2;           // koninin ucu lookAt yönüne (+z) baksın
  ok.add(okUcu);
  sahne.add(ok);

  let kameraYon = 0;
  function bastan(){
    ucus.sifirla();
    yaris.sifirla();
    kameraYon = 0;
    kapilariBoya();
  }

  function kapiOlayi(tur){
    kapilariBoya();
    let rekor = false;
    if (tur === 'bitti') {
      rekor = enIyi === null || yaris.sure < enIyi;
      if (rekor) {
        enIyi = yaris.sure;
        try { localStorage.setItem('enIyi', enIyi); } catch {}
      }
    }
    olay(tur, {gecilen: yaris.gecilen, sure: yaris.sure, rekor});
  }

  // k: drone komutu {arm, pitch, roll, gaz, yaw}.  gecen: son kareden beri geçen süre (sn).
  function kare(k, gecen){
    gecen = Math.min(Math.max(gecen, 0), 0.25);
    // Yavaş cihazda da fizik aynı çıksın diye uzun kareyi küçük adımlara böl.
    const n = Math.ceil(gecen / 0.02);
    for (let i = 0; i < n; i++) {
      const once = {x: ucus.x, y: ucus.y + YER, z: ucus.z};
      ucus.adim(k, gecen / n);
      const tur = yaris.adim(once, {x: ucus.x, y: ucus.y + YER, z: ucus.z}, gecen / n);
      if (tur) kapiOlayi(tur);
    }

    drone.position.set(ucus.x, ucus.y + YER, ucus.z);
    drone.rotation.set(ucus.pitch * RAD, -ucus.yon * RAD, -ucus.roll * RAD);
    for (const [pal, yonu] of pervaneler) if (k.arm) pal.rotation.y += yonu * (12 + k.gaz * 0.4) * gecen;
    gunes.position.set(ucus.x, ucus.y + 20, ucus.z + 0.01);
    gunes.target.position.copy(drone.position);

    const sirada = KAPILAR[yaris.gecilen];
    ok.visible = !!sirada;
    if (sirada) {
      ok.position.set(ucus.x, ucus.y + 1.1, ucus.z);
      ok.lookAt(sirada.x, sirada.y, sirada.z);
    }

    // Kamera drone'un arkasında durur, dönüşü biraz geriden izler.
    kameraYon += (ucus.yon - kameraYon) * (1 - Math.exp(-gecen / 0.25));
    const s = Math.sin(kameraYon * RAD), c = Math.cos(kameraYon * RAD);
    kamera.position.set(ucus.x - s * 4.5, ucus.y + 2, ucus.z + c * 4.5);
    kamera.lookAt(ucus.x + s * 3, ucus.y + 0.6, ucus.z - c * 3);
    cizici.render(sahne, kamera);
  }

  kapilariBoya();
  return {kare, bastan, ucus, yaris, get enIyi() { return enIyi; }};
}
