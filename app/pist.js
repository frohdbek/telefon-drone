// 3D pist: sahne, drone, kapılar, engeller, kamera ve motor sesi.
// Telefon uygulaması (app/index.html), bilgisayar ekranı (app/ekran.html) ve
// geliştirici sayfası (drone.html) bunu kullanır.
// Önce pid.js ve ucus.js yüklenmeli (Ucus, Yaris, HARITALAR, UCUS, RAD).
import * as THREE from './three.module.min.js';

const YER = 0.13;        // drone gövdesinin yerden yüksekliği (m)
// Renk körlüğüne uygun (Okabe-Ito) renkler. Sıradaki kapı ayrıca parlar ve ok onu gösterir:
// bilgi yalnızca renge bağlı kalmasın.
const RENK = {SIRADAKI: 0xe69f00, GECILDI: 0x0072b2, SONRA: 0x8a94a0, ENGEL: 0x9a8f80, KIRIS: 0xf0e442};

// kap: çizimin konacağı öğe.  olay(tur, bilgi): 'kapi', 'bitti', 'sure' (zaman doldu), 'carpma'.
// dusuk: zayıf cihaz için gölgesiz, düşük çözünürlüklü çizim.
export function pistKur({kap = document.body, olay = () => {}, pikselSiniri = 2, harita = 'yaris', dusuk = false} = {}) {
  let haritaId = HARITALAR[harita] ? harita : 'yaris';
  let ucus, yaris, enIyi = null, sonCarpma = 0;

  // --- Çizici ve sahne ---
  const cizici = new THREE.WebGLRenderer({antialias: !dusuk, powerPreference: 'low-power'});
  kap.appendChild(cizici.domElement);
  const sahne = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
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
  addEventListener('resize', boyut);

  const gok = new THREE.HemisphereLight(0xe6f2ff, 0x4a5a40, 1.8);
  // Güneş drone'un tam tepesinde: gölge, drone'un yerdeki konumunu gösterir.
  const gunes = new THREE.DirectionalLight(0xffffff, 2);
  gunes.shadow.camera.far = 60;
  sahne.add(gok, gunes, gunes.target);

  // Gökyüzü: tepeden ufka renk geçişi olan büyük küre (doku yok, hafif).
  const gokKure = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {ust: {value: new THREE.Color(0x3f7fc4)}, ufuk: {value: new THREE.Color(0xcfe3f2)}},
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 ust; uniform vec3 ufuk; varying float h; void main(){ gl_FragColor = vec4(mix(ufuk, ust, pow(max(h, 0.0), 0.6)), 1.0); }',
  }));
  sahne.add(gokKure);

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
  parca(new THREE.BoxGeometry(0.3, 0.1, 0.12), 0xd55e00, 0, 0.02, -0.44);   // kırmızı-turuncu burun
  const pervaneler = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const kol = parca(new THREE.BoxGeometry(0.95, 0.06, 0.1), 0x555b66, x * 0.35, 0, z * 0.35);
    kol.rotation.y = -x * z * Math.PI / 4;
    parca(new THREE.CylinderGeometry(0.08, 0.08, 0.18), 0x222222, x * 0.65, 0.04, z * 0.65);
    const pal = parca(new THREE.BoxGeometry(0.75, 0.015, 0.07), z < 0 ? 0xd55e00 : 0x56b4e9, x * 0.65, 0.15, z * 0.65);
    pervaneler.push([pal, x * z]);          // komşu pervaneler ters yöne döner
  }

  // Drone'un üstündeki ok sıradaki kapıyı gösterir.
  const ok = new THREE.Group();
  const okUcu = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 16), new THREE.MeshBasicMaterial({color: RENK.SIRADAKI}));
  okUcu.rotation.x = Math.PI / 2;           // koninin ucu lookAt yönüne (+z) baksın
  ok.add(okUcu);
  sahne.add(ok);

  // --- Harita: değiştirilince bu grup silinip yeniden kurulur ---
  let grup = null, kapiMalzeme = [];
  function haritaKur(){
    const H = HARITALAR[haritaId];
    if (grup) {
      sahne.remove(grup);
      grup.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
    }
    grup = new THREE.Group();
    sahne.add(grup);
    const a = H.alan, en = a.xMax - a.xMin, derin = a.zMax - a.zMin, ox = (a.xMin + a.xMax) / 2, oz = (a.zMin + a.zMax) / 2;

    // Zemin
    const zemin = new THREE.Mesh(new THREE.PlaneGeometry(H.kapali ? en : 400, H.kapali ? derin : 400),
                                 new THREE.MeshStandardMaterial({color: H.kapali ? 0x8a7a66 : 0x4f7a4a}));
    zemin.rotation.x = -Math.PI / 2;
    zemin.position.set(H.kapali ? ox : 0, 0, H.kapali ? oz : 0);
    zemin.receiveShadow = true;
    grup.add(zemin);
    const izgara = new THREE.GridHelper(H.kapali ? Math.max(en, derin) : 120, H.kapali ? Math.max(en, derin) / 2 : 60,
                                        H.kapali ? 0x6e604f : 0x3c6038, H.kapali ? 0x7a6b59 : 0x44703f);
    izgara.position.set(H.kapali ? ox : 0, 0.01, H.kapali ? oz : 0);
    grup.add(izgara);
    const kalkis = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.02, 40), new THREE.MeshStandardMaterial({color: 0xdddddd}));
    kalkis.position.y = 0.02;
    kalkis.receiveShadow = true;
    grup.add(kalkis);

    // Kapalı salon: dört duvar. İçeriden bakınca görünsün, dışarıdan kamerayı kapatmasın diye tek yüzlü.
    if (H.kapali) {
      const duvarMalz = new THREE.MeshStandardMaterial({color: 0xb8b0a4, side: THREE.BackSide});
      const kutu = new THREE.Mesh(new THREE.BoxGeometry(en, H.tavan, derin), duvarMalz);
      kutu.position.set(ox, H.tavan / 2, oz);
      kutu.receiveShadow = true;
      grup.add(kutu);
    }
    // Engeller
    for (const e of H.engeller) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(e.en, e.boy, e.derin),
                               new THREE.MeshStandardMaterial({color: e.y > 0 ? RENK.KIRIS : RENK.ENGEL}));
      m.position.set(e.x, e.y + e.boy / 2, e.z);
      m.castShadow = m.receiveShadow = true;
      grup.add(m);
    }
    // Kapılar
    kapiMalzeme = H.kapilar.map(k => {
      const g = new THREE.Group(), malzeme = new THREE.MeshStandardMaterial();
      g.position.set(k.x, 0, k.z);
      g.rotation.y = -k.yon * RAD;
      const kEn = k.en ?? KAPI_EN, kBoy = k.boy ?? KAPI_BOY, ust = k.y + kBoy / 2, kenar = 0.2;
      const cubuk = (en, boy, x, y) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(en, boy, kenar), malzeme);
        m.position.set(x, y, 0);
        m.castShadow = true;
        g.add(m);
      };
      for (const yan of [-1, 1]) cubuk(kenar, ust + kenar, yan * (kEn + kenar) / 2, (ust + kenar) / 2);
      cubuk(kEn, kenar, 0, ust + kenar / 2);
      cubuk(kEn, kenar, 0, k.y - kBoy / 2 - kenar / 2);
      grup.add(g);
      return malzeme;
    });

    // Işık ve hava: salon loş ve sisli, açık hava ferah.
    sahne.fog = H.kapali ? new THREE.Fog(0x2b2723, 20, 60) : new THREE.Fog(0xcfe3f2, 60, 200);
    sahne.background = new THREE.Color(H.kapali ? 0x2b2723 : 0xcfe3f2);
    gokKure.visible = !H.kapali && !dusuk;
    gok.intensity = H.kapali ? 1.3 : 1.8;

    ucus = new Ucus(H);
    yaris = new Yaris(H);
    try {
      const anahtar = 'enIyi:' + haritaId;
      enIyi = parseFloat(localStorage.getItem(anahtar) ?? (haritaId === 'yaris' ? localStorage.getItem('enIyi') : null)) || null;
    } catch { enIyi = null; }                 // gizli sekmede depolama olmayabilir
    bastan();
  }

  function grafikAyarla(){
    cizici.setPixelRatio(dusuk ? 1 : Math.min(devicePixelRatio, pikselSiniri));
    cizici.shadowMap.enabled = !dusuk;
    gunes.castShadow = !dusuk;
    gokKure.visible = !HARITALAR[haritaId].kapali && !dusuk;
    // Gölge ayarı değişince malzemeler yeniden derlenmeli.
    sahne.traverse(n => { if (n.material) n.material.needsUpdate = true; });
    boyut();
  }

  function kapilariBoya(){
    kapiMalzeme.forEach((m, i) => {
      m.color.set(i < yaris.gecilen ? RENK.GECILDI : i === yaris.gecilen ? RENK.SIRADAKI : RENK.SONRA);
      m.emissive.set(i === yaris.gecilen ? 0x6b4a00 : 0x000000);
    });
  }

  let kameraYon = 0;
  function bastan(){
    ucus.sifirla();
    yaris.sifirla();
    kameraYon = 0;
    sonCarpma = 0;
    kapilariBoya();
  }

  function kapiOlayi(tur){
    kapilariBoya();
    let rekor = false;
    if (tur === 'bitti') {
      rekor = enIyi === null || yaris.sure < enIyi;
      if (rekor) {
        enIyi = yaris.sure;
        try { localStorage.setItem('enIyi:' + haritaId, enIyi); } catch {}
      }
    }
    olay(tur, {gecilen: yaris.gecilen, sure: yaris.sure, rekor, kalan: yaris.kalan});
  }

  // --- Motor sesi (Web Audio): gaz arttıkça incelir. Tarayıcı, sesi ancak bir dokunuştan
  // sonra açmaya izin verir; bu yüzden ses() bir düğmeden çağrılmalı. ---
  let ses = null;
  function sesAc(acik){
    if (!acik) { if (ses) { ses.ctx.close(); ses = null; } return; }
    if (ses) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const filtre = ctx.createBiquadFilter();
    filtre.type = 'lowpass'; filtre.frequency.value = 900;
    const kazanc = ctx.createGain();
    kazanc.gain.value = 0;
    filtre.connect(kazanc).connect(ctx.destination);
    const osc = [0, 7].map(sapma => {          // iki motor sesi, hafif farklı: daha canlı
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.detune.value = sapma * 10;
      o.connect(filtre); o.start();
      return o;
    });
    ses = {ctx, kazanc, osc};
  }
  function sesGuncelle(k){
    if (!ses) return;
    const t = ses.ctx.currentTime, hedef = k.arm ? 0.05 + k.gaz / 100 * 0.07 : 0;
    ses.kazanc.gain.setTargetAtTime(hedef, t, 0.08);
    for (const o of ses.osc) o.frequency.setTargetAtTime(70 + k.gaz * 1.6, t, 0.1);
  }
  function carpmaSesi(){
    if (!ses) return;
    const t = ses.ctx.currentTime, o = ses.ctx.createOscillator(), g = ses.ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g).connect(ses.ctx.destination); o.start(t); o.stop(t + 0.3);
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
    if (ucus.carpma > sonCarpma) { sonCarpma = ucus.carpma; carpmaSesi(); olay('carpma', {}); }

    drone.position.set(ucus.x, ucus.y + YER, ucus.z);
    drone.rotation.set(ucus.pitch * RAD, -ucus.yon * RAD, -ucus.roll * RAD);
    for (const [pal, yonu] of pervaneler) if (k.arm) pal.rotation.y += yonu * (12 + k.gaz * 0.4) * gecen;
    gunes.position.set(ucus.x, ucus.y + 20, ucus.z + 0.01);
    gunes.target.position.copy(drone.position);
    sesGuncelle(k);

    const H = HARITALAR[haritaId], sirada = H.kapilar[yaris.gecilen];
    ok.visible = !!sirada;
    if (sirada) {
      ok.position.set(ucus.x, ucus.y + 1.1, ucus.z);
      ok.lookAt(sirada.x, sirada.y, sirada.z);
    }

    // Kamera drone'un arkasında durur, dönüşü biraz geriden izler. Drone yana yatınca
    // kamera da biraz yatar, öne eğilince biraz alçalır: eğim ekrandan hissedilsin.
    kameraYon += (ucus.yon - kameraYon) * (1 - Math.exp(-gecen / 0.25));
    const s = Math.sin(kameraYon * RAD), c = Math.cos(kameraYon * RAD);
    const geri = H.kapali ? 3.2 : 4.5;
    let kx = ucus.x - s * geri, kz = ucus.z + c * geri, ky = ucus.y + (H.kapali ? 1.4 : 2) + ucus.pitch * 0.02;
    if (H.kapali) {                           // salonda kamera duvarın dışına çıkmasın
      const a = H.alan;
      kx = Math.max(a.xMin + 0.3, Math.min(a.xMax - 0.3, kx));
      kz = Math.max(a.zMin + 0.3, Math.min(a.zMax - 0.3, kz));
      ky = Math.min(H.tavan - 0.3, ky);
    }
    kamera.position.set(kx, ky, kz);
    const yatis = -ucus.roll * RAD * 0.35;
    kamera.up.set(Math.sin(yatis) * c, Math.cos(yatis), Math.sin(yatis) * s);
    kamera.lookAt(ucus.x + s * 3, ucus.y + 0.6, ucus.z - c * 3);
    cizici.render(sahne, kamera);
  }

  haritaKur();
  grafikAyarla();
  return {
    kare, bastan, sesAc,
    get ucus() { return ucus; }, get yaris() { return yaris; }, get enIyi() { return enIyi; },
    get harita() { return haritaId; }, get ses() { return !!ses; }, get dusuk() { return dusuk; },
    haritaSec(id) { if (HARITALAR[id] && id !== haritaId) { haritaId = id; haritaKur(); grafikAyarla(); } },
    dusukGrafik(acik) { dusuk = !!acik; grafikAyarla(); },
  };
}
