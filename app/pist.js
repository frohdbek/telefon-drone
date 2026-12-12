// 3D pist: sahne, drone, kapılar, engeller, kamera ve motor sesi.
// Telefon uygulaması (app/index.html), bilgisayar ekranı (app/ekran.html) ve
// geliştirici sayfası (drone.html) bunu kullanır.
// Önce pid.js ve ucus.js yüklenmeli (Ucus, Yaris, HARITALAR, UCUS, RAD).
import * as THREE from './three.module.min.js';

const YER = 0.13;        // drone gövdesinin yerden yüksekliği (m)
// Renk körlüğüne uygun (Okabe-Ito) renkler. Sıradaki kapı ayrıca parlar ve ok onu gösterir:
// bilgi yalnızca renge bağlı kalmasın.
const RENK = {SIRADAKI: 0xe69f00, GECILDI: 0x0072b2, SONRA: 0x8a94a0, ENGEL: 0x9a8f80, KIRIS: 0xf0e442};

// Çok oyuncu (bilgisayar ekranı): yalniz = false ile kurulur, her telefon için
// oyuncuEkle() çağrılır, her karede kareCoklu([{oyuncu, k}, ...]) çağrılır.
// Her oyuncunun kendi fiziği (Ucus) ve yarışı (Yaris) var; drone'lar birbirinin içinden geçer.
const BASLANGIC_X = [-1, 1, -3, 3, -5, 5];   // kalkışta yan yana, üst üste binmesinler

// Bölünmüş ekran düzeni: n oyuncu için kutular {x, y, en, boy} (piksel, sol üstten).
// 1: tam ekran. 2: yan yana. 3-4: dörde bölünmüş (3'te dördüncü kutu bütün pisti gösterir).
// Kutular arasında ince boşluk kalır: ayırıcı çizgi gibi görünür.
export function bolmeDuzeni(n, en, boy, bosluk = 2) {
  const kutu = (x, y, w, h) => ({x: Math.round(x), y: Math.round(y), en: Math.round(w), boy: Math.round(h)});
  if (n <= 1) return [kutu(0, 0, en, boy)];
  const yarimEn = (en - bosluk) / 2, sag = yarimEn + bosluk;
  if (n === 2) return [kutu(0, 0, yarimEn, boy), kutu(sag, 0, yarimEn, boy)];
  const yarimBoy = (boy - bosluk) / 2, alt = yarimBoy + bosluk;
  return [kutu(0, 0, yarimEn, yarimBoy), kutu(sag, 0, yarimEn, yarimBoy),
          kutu(0, alt, yarimEn, yarimBoy), kutu(sag, alt, yarimEn, yarimBoy)];
}

// kap: çizimin konacağı öğe.  olay(tur, bilgi): 'kapi', 'bitti', 'sure' (zaman doldu), 'carpma'.
// bilgi.oyuncu olayın hangi oyuncuya ait olduğunu söyler.
// dusuk: zayıf cihaz için gölgesiz, düşük çözünürlüklü çizim.
// yalniz: tek drone kendiliğinden kurulur (telefon ve drone.html böyle kullanır).
export function pistKur({kap = document.body, olay = () => {}, pikselSiniri = 2, harita = 'yaris', dusuk = false, yalniz = true} = {}) {
  let haritaId = HARITALAR[harita] ? harita : 'yaris';
  let enIyi = null;
  const oyuncular = [];

  // --- Çizici ve sahne ---
  const cizici = new THREE.WebGLRenderer({antialias: !dusuk, powerPreference: 'low-power'});
  kap.appendChild(cizici.domElement);
  const sahne = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  let ekranEn = 1, ekranBoy = 1, bol = false;
  // Kameranın en/boy oranı ve görüş açısı. Dar alanda (dik telefon, yan yana bölme)
  // görüş açısını büyüt ki kapılar yine görünsün.
  function oranAyarla(kam, en, boy){
    const oran = en / Math.max(boy, 1), fov = oran < 1 ? 75 : 60;
    if (kam.aspect !== oran || kam.fov !== fov) { kam.aspect = oran; kam.fov = fov; kam.updateProjectionMatrix(); }
  }
  function boyut(){
    // Sayfanın kendisine çiziyorsak pencere boyutunu kullan: body'nin yüksekliği
    // içeriği kadardır (çizimin kendisi kadar), pencereye göre büyümezdi.
    const tum = kap === document.body;
    const en = tum ? innerWidth : kap.clientWidth, boy = tum ? innerHeight : kap.clientHeight;
    cizici.setSize(en, boy);
    ekranEn = en; ekranBoy = boy;
    oranAyarla(kamera, en, boy);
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

  // --- Drone: burnu -Z yönüne bakar. govde: gövde rengi (oyuncunun rengi) ---
  function droneYap(govde){
    const drone = new THREE.Group();
    drone.rotation.order = 'YXZ';          // önce yön, sonra burun, sonra yatış
    function parca(geo, renk, x, y, z){
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color: renk}));
      m.position.set(x, y, z);
      m.castShadow = true;
      drone.add(m);
      return m;
    }
    parca(new THREE.BoxGeometry(0.5, 0.16, 0.8), govde, 0, 0, 0);
    parca(new THREE.BoxGeometry(0.3, 0.1, 0.12), 0xd55e00, 0, 0.02, -0.44);   // kırmızı-turuncu burun
    const pervaneler = [];
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const kol = parca(new THREE.BoxGeometry(0.95, 0.06, 0.1), 0x555b66, x * 0.35, 0, z * 0.35);
      kol.rotation.y = -x * z * Math.PI / 4;
      parca(new THREE.CylinderGeometry(0.08, 0.08, 0.18), 0x222222, x * 0.65, 0.04, z * 0.65);
      const pal = parca(new THREE.BoxGeometry(0.75, 0.015, 0.07), z < 0 ? 0xd55e00 : 0x56b4e9, x * 0.65, 0.15, z * 0.65);
      pervaneler.push([pal, x * z]);        // komşu pervaneler ters yöne döner
    }
    return {drone, pervaneler};
  }

  // Drone'un üstündeki ok sıradaki kapıyı gösterir (çok oyuncuda oyuncunun renginde).
  function okYap(renk){
    const ok = new THREE.Group();
    const okUcu = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 16), new THREE.MeshBasicMaterial({color: renk}));
    okUcu.rotation.x = Math.PI / 2;         // koninin ucu lookAt yönüne (+z) baksın
    ok.add(okUcu);
    return ok;
  }

  // renk: gövde ve ok rengi ('#56b4e9' gibi). Yoksa tek oyunculu görünüm (beyaz gövde, turuncu ok).
  // yer: kalkıştaki yeri (0, 1, 2...: oyuncu numarası - 1).
  function oyuncuEkle({renk = null, yer = null} = {}){
    const {drone, pervaneler} = droneYap(renk ?? 0xeeeeee);
    const ok = okYap(renk ?? RENK.SIRADAKI);
    sahne.add(drone, ok);
    const H = HARITALAR[haritaId];
    const o = {drone, pervaneler, ok, renk, ucus: new Ucus(H), yaris: new Yaris(H), sonCarpma: 0, kameraYon: 0, yer,
               kamera: new THREE.PerspectiveCamera(60, 1, 0.1, 400),   // bölünmüş ekranda kendi görüntüsü
               bastan: () => oyuncuBastan(o)};
    oyuncular.push(o);
    oyuncuBastan(o);
    return o;
  }
  function oyuncuCikar(o){
    const i = oyuncular.indexOf(o);
    if (i < 0) return;
    oyuncular.splice(i, 1);
    for (const g of [o.drone, o.ok]) {
      sahne.remove(g);
      g.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
    }
  }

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

    for (const o of oyuncular) { o.ucus = new Ucus(H); o.yaris = new Yaris(H); }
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

  // Tek oyuncuda (ya da bölünmüş ekranda o oyuncunun bölmesinde): geçilen mavi,
  // sıradaki turuncu, sonrakiler gri. Ortak görüntüde herkesin sırası farklı: birinin
  // sıradaki kapısı turuncu, gerisi gri (her oyuncunun renkli oku kendi kapısını gösterir).
  // kimin: yalnızca bu oyuncuya göre boya.
  function kapilariBoya(kimin = null){
    const sirada = new Set((kimin ? [kimin] : oyuncular).map(o => o.yaris.gecilen));
    const tek = kimin ? kimin.yaris : oyuncular.length === 1 ? oyuncular[0].yaris : null;
    kapiMalzeme.forEach((m, i) => {
      const siradaki = sirada.has(i);
      m.color.set(tek && i < tek.gecilen ? RENK.GECILDI : siradaki ? RENK.SIRADAKI : RENK.SONRA);
      m.emissive.set(siradaki ? 0x6b4a00 : 0x000000);
    });
  }

  let kameraYon = 0, kameraMerkez = null;
  // Her oyuncu kalkış alanında kendi yerinden başlar (tek oyuncu tam ortada).
  function oyuncuBastan(o){
    o.ucus.sifirla();
    o.yaris.sifirla();
    o.ucus.x = oyuncular.length === 1 && yalniz ? 0 : BASLANGIC_X[o.yer ?? oyuncular.indexOf(o)] ?? 0;
    o.kameraYon = 0;
    o.sonCarpma = 0;
    o.drone.position.set(o.ucus.x, YER, 0);
    kapilariBoya();
  }
  function bastan(){
    for (const o of oyuncular) oyuncuBastan(o);
    kameraYon = 0;
    kameraMerkez = null;
  }

  function kapiOlayi(o, tur){
    kapilariBoya();
    let rekor = false;
    if (tur === 'bitti') {
      rekor = enIyi === null || o.yaris.sure < enIyi;
      if (rekor) {
        enIyi = o.yaris.sure;
        try { localStorage.setItem('enIyi:' + haritaId, enIyi); } catch {}
      }
    }
    olay(tur, {gecilen: o.yaris.gecilen, sure: o.yaris.sure, rekor, kalan: o.yaris.kalan, oyuncu: o});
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

  // Bir oyuncunun fiziği ve çizimi.
  function oyuncuAdim(o, k, gecen){
    const {ucus, yaris} = o;
    // Yavaş cihazda da fizik aynı çıksın diye uzun kareyi küçük adımlara böl.
    const n = Math.ceil(gecen / 0.02);
    for (let i = 0; i < n; i++) {
      const once = {x: ucus.x, y: ucus.y + YER, z: ucus.z};
      ucus.adim(k, gecen / n);
      const tur = yaris.adim(once, {x: ucus.x, y: ucus.y + YER, z: ucus.z}, gecen / n);
      if (tur) kapiOlayi(o, tur);
    }
    if (ucus.carpma > o.sonCarpma) { o.sonCarpma = ucus.carpma; carpmaSesi(); olay('carpma', {oyuncu: o}); }

    o.drone.position.set(ucus.x, ucus.y + YER, ucus.z);
    o.drone.rotation.set(ucus.pitch * RAD, -ucus.yon * RAD, -ucus.roll * RAD);
    for (const [pal, yonu] of o.pervaneler) if (k.arm) pal.rotation.y += yonu * (12 + k.gaz * 0.4) * gecen;
    const sirada = HARITALAR[haritaId].kapilar[yaris.gecilen];
    o.ok.visible = !!sirada;
    if (sirada) {
      o.ok.position.set(ucus.x, ucus.y + 1.1, ucus.z);
      o.ok.lookAt(sirada.x, sirada.y, sirada.z);
    }
  }

  // Kamera salonda duvarın dışına çıkmasın.
  function salondaTut(H, p){
    if (!H.kapali) return p;
    const a = H.alan;
    return [Math.max(a.xMin + 0.3, Math.min(a.xMax - 0.3, p[0])), Math.min(H.tavan - 0.3, p[1]),
            Math.max(a.zMin + 0.3, Math.min(a.zMax - 0.3, p[2]))];
  }

  // Tek drone: kamera drone'un arkasında durur, dönüşü biraz geriden izler. Drone yana
  // yatınca kamera da biraz yatar, öne eğilince biraz alçalır: eğim ekrandan hissedilsin.
  function kameraTek(o, gecen, kamera){
    const H = HARITALAR[haritaId], {ucus} = o;
    o.kameraYon += (ucus.yon - o.kameraYon) * (1 - Math.exp(-gecen / 0.25));
    const s = Math.sin(o.kameraYon * RAD), c = Math.cos(o.kameraYon * RAD);
    const geri = H.kapali ? 3.2 : 4.5;
    kamera.position.set(...salondaTut(H, [ucus.x - s * geri, ucus.y + (H.kapali ? 1.4 : 2) + ucus.pitch * 0.02, ucus.z + c * geri]));
    const yatis = -ucus.roll * RAD * 0.35;
    kamera.up.set(Math.sin(yatis) * c, Math.cos(yatis), Math.sin(yatis) * s);
    kamera.lookAt(ucus.x + s * 3, ucus.y + 0.6, ucus.z - c * 3);
  }

  // Birden çok drone: kamera hepsinin ortasına, ortalama yönlerinin arkasından bakar.
  // Drone'lar birbirinden uzaklaştıkça geri çekilip yükselir ki hepsi görünsün.
  function kameraCoklu(gecen, kamera){
    const H = HARITALAR[haritaId], n = oyuncular.length;
    let mx = 0, my = 0, mz = 0, ys = 0, yc = 0;
    for (const {ucus} of oyuncular) {
      mx += ucus.x / n; my += ucus.y / n; mz += ucus.z / n;
      ys += Math.sin(ucus.yon * RAD); yc += Math.cos(ucus.yon * RAD);
    }
    let yayilma = 0;
    for (const {ucus} of oyuncular) yayilma = Math.max(yayilma, Math.hypot(ucus.x - mx, ucus.z - mz));
    const yumusak = 1 - Math.exp(-gecen / 0.5);
    if (!kameraMerkez) kameraMerkez = {x: mx, y: my, z: mz, yayilma};
    const km = kameraMerkez;
    km.x += (mx - km.x) * yumusak; km.y += (my - km.y) * yumusak; km.z += (mz - km.z) * yumusak;
    km.yayilma += (yayilma - km.yayilma) * yumusak;
    // Ortalama yön (açıların ortalaması sin/cos ile: 350° ve 10°'nin ortası 0° olsun).
    if (Math.hypot(ys, yc) > 0.3) {
      const hedef = Math.atan2(ys, yc) / RAD;
      kameraYon += ((((hedef - kameraYon) % 360) + 540) % 360 - 180) * (1 - Math.exp(-gecen / 1.0));
    }
    const s = Math.sin(kameraYon * RAD), c = Math.cos(kameraYon * RAD);
    const geri = (H.kapali ? 4 : 6) + km.yayilma * 1.3, yuk = (H.kapali ? 1.6 : 3) + km.yayilma * 0.6;
    kamera.position.set(...salondaTut(H, [km.x - s * geri, km.y + yuk, km.z + c * geri]));
    kamera.up.set(0, 1, 0);
    kamera.lookAt(km.x, km.y + 0.5, km.z);
  }

  // liste: [{oyuncu, k}, ...]. k: drone komutu {arm, pitch, roll, gaz, yaw}.
  // gecen: son kareden beri geçen süre (sn).
  function kareCoklu(liste, gecen){
    gecen = Math.min(Math.max(gecen, 0), 0.25);
    for (const {oyuncu, k} of liste) oyuncuAdim(oyuncu, k, gecen);
    kapilariBoya();

    // Ses: en yüksek gazdaki açık motor duyulsun.
    const sesli = liste.filter(x => x.k.arm).sort((a, b) => b.k.gaz - a.k.gaz)[0];
    sesGuncelle(sesli ? sesli.k : {arm: false, gaz: 0});

    // Güneş drone'ların tepesinde: gölge her birinin yerdeki konumunu gösterir.
    if (oyuncular.length) {
      let mx = 0, mz = 0, yay = 0;
      for (const {ucus} of oyuncular) { mx += ucus.x / oyuncular.length; mz += ucus.z / oyuncular.length; }
      for (const {ucus} of oyuncular) yay = Math.max(yay, Math.hypot(ucus.x - mx, ucus.z - mz));
      const kenar = Math.max(5, Math.ceil(yay + 4)), g = gunes.shadow.camera;
      if (g.right !== kenar) { g.left = g.bottom = -kenar; g.right = g.top = kenar; g.updateProjectionMatrix(); }
      gunes.position.set(mx, 25, mz + 0.01);
      gunes.target.position.set(mx, 0, mz);
    }

    if (bol && oyuncular.length > 1) return bolunmusCiz(gecen);
    if (oyuncular.length === 1) kameraTek(oyuncular[0], gecen, kamera);
    else if (oyuncular.length > 1) kameraCoklu(gecen, kamera);
    cizici.render(sahne, kamera);
  }

  // Her oyuncu kendi bölmesinde, kendi drone'unun arkasından görür. Kapılar o oyuncuya
  // göre boyanır ve yalnızca onun oku görünür. 3 oyuncuda boş köşe bütün pisti gösterir.
  function bolunmusCiz(gecen){
    const kutular = bolmeDuzeni(oyuncular.length, ekranEn, ekranBoy);
    const oklar = oyuncular.map(o => o.ok.visible);
    cizici.setScissorTest(false);
    cizici.setClearColor(0x0b1118);
    cizici.clear();                          // aradaki boşluklar koyu çizgi olarak kalır
    cizici.setScissorTest(true);
    const ciz = (r, kam) => {
      const y = ekranBoy - r.y - r.boy;      // WebGL'de y aşağıdan sayılır
      cizici.setViewport(r.x, y, r.en, r.boy);
      cizici.setScissor(r.x, y, r.en, r.boy);
      oranAyarla(kam, r.en, r.boy);
      cizici.render(sahne, kam);
    };
    oyuncular.forEach((o, i) => {
      oyuncular.forEach((x, j) => { x.ok.visible = j === i && oklar[j]; });
      kapilariBoya(o);
      kameraTek(o, gecen, o.kamera);
      ciz(kutular[i], o.kamera);
    });
    oyuncular.forEach((x, j) => { x.ok.visible = oklar[j]; });
    if (oyuncular.length === 3) {            // boş köşe: herkesi gösteren ortak kamera
      kapilariBoya();
      kameraCoklu(gecen, kamera);
      ciz(kutular[3], kamera);
    }
    cizici.setScissorTest(false);
    cizici.setViewport(0, 0, ekranEn, ekranBoy);
  }

  // Tek drone için eski kullanım: kare(k, gecen).
  function kare(k, gecen){ kareCoklu(oyuncular[0] ? [{oyuncu: oyuncular[0], k}] : [], gecen); }

  if (yalniz) oyuncuEkle();
  haritaKur();
  grafikAyarla();
  return {
    kare, kareCoklu, bastan, sesAc, oyuncuEkle, oyuncuCikar,
    get oyuncular() { return oyuncular.slice(); },
    get ucus() { return oyuncular[0]?.ucus; }, get yaris() { return oyuncular[0]?.yaris; }, get enIyi() { return enIyi; },
    get harita() { return haritaId; }, get ses() { return !!ses; }, get dusuk() { return dusuk; },
    haritaSec(id) { if (HARITALAR[id] && id !== haritaId) { haritaId = id; haritaKur(); grafikAyarla(); } },
    dusukGrafik(acik) { dusuk = !!acik; grafikAyarla(); },
    // Bölünmüş ekran (çok oyuncuda her oyuncuya ayrı görüntü).
    bolunmus(acik) { bol = !!acik; },
    get bol() { return bol; },
    bolmeler() { return bol && oyuncular.length > 1 ? bolmeDuzeni(oyuncular.length, ekranEn, ekranBoy) : null; },
  };
}
