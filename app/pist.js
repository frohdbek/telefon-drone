// 3D pist: sahne, drone, kapılar, engeller, kamera ve motor sesi.
// Telefon uygulaması (app/index.html), bilgisayar ekranı (app/ekran.html) ve
// geliştirici sayfası (drone.html) bunu kullanır.
// Önce pid.js ve ucus.js yüklenmeli (Ucus, Yaris, HARITALAR, UCUS, RAD).
import * as THREE from './three.module.min.js';
import {birlestir, islemeKur} from './manzara.js';
import {geceKur} from './manzara_gece.js'; import {kanyonKur} from './manzara_kanyon.js';
import {sehirKur} from './manzara_sehir.js'; import {ormanKur} from './manzara_orman.js';
import {salonKur} from './manzara_salon.js'; import {yarisKur} from './manzara_yaris.js';
import {selaleKur} from './manzara_selale.js'; import {poligonKur} from './manzara_poligon.js';
import {hedefleriKur} from './tank.js'; import {bodycamKur} from './bodycam.js';

// Haritaların ayrıntılı manzaraları (orta ve yüksek kalitede). Düşük kalitede hepsi yalın görünümde.
const MANZARALAR = {selale: selaleKur, tank: poligonKur, gece: geceKur, kanyon: kanyonKur, sehir: sehirKur, orman: ormanKur, kapali: salonKur,
                    egitim: yarisKur, yaris: yarisKur, zaman: yarisKur, hayatta: yarisKur, gunluk: yarisKur};

const KAMERALAR = ['takip', 'fpv', 'bodycam', 'tepe'];
const YER = 0.13;        // drone govdeCubuksinin yerden yüksekliği (m)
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

// kap: çizimin konacağı öğe.  olay(tur, bilgi): 'kapi', 'bitti', 'sure' (zaman doldu), 'carpma', 'yavas' (kalite düşürüldü),
// 'yeniden' (tank görevi: sıradaki drone hazır), 'anlatim' (belgesel altyazısı, bilgi.metin = {tr, en}).
// bilgi.oyuncu olayın hangi oyuncuya ait olduğunu söyler.
// kalite: 'dusuk' zayıf cihaz için gölgesiz, düşük çözünürlüklü; 'orta' telefon; 'yuksek' bilgisayar
// (daha çok ayrıntı, parlama ve güneş ışınları).
// yalniz: tek drone kendiliğinden kurulur (telefon ve drone.html böyle kullanır).
export function pistKur({kap = document.body, olay = () => {}, pikselSiniri = 2, harita = 'yaris', kalite = 'orta', yalniz = true} = {}) {
  let dusuk = kalite === 'dusuk';
  let manzara = null, isleme = null;       // manzara.js: ayrıntılı harita ve son işlemler
  let haritaId = HARITALAR[harita] ? harita : 'yaris';
  let enIyi = null, liste = [];            // liste: bu haritadaki en iyi 5 sonuç
  const oyuncular = [];
  // Oyun ayarları (telefondaki Ayarlar'dan gelir). pist.ayarla({...}) ile değişir.
  const oyun = {geriSayim: true, hayalet: true, ruzgar: 1, gercek: false, kamera: 'takip', iz: true};

  // --- Çizici ve sahne ---
  const cizici = new THREE.WebGLRenderer({antialias: !dusuk, powerPreference: kalite === 'yuksek' ? 'high-performance' : 'low-power'});
  kap.appendChild(cizici.domElement);
  const sahne = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  let ekranEn = 1, ekranBoy = 1, bol = false, netlik = 1, yavas = 0;
  let kareNo = 0, agir = 0, agirSure = 0, kaliteElle = false;     // zayıf cihazda düşük kaliteye inme
  // Kameranın en/boy oranı ve görüş açısı. Dar alanda (dik telefon, yan yana bölme)
  // görüş açısını büyüt ki kapılar yine görünsün.
  // genis: bodycam merceği. Görüntünün ortası büyütülerek bükülür, bu yüzden daha geniş açı gerekir.
  function oranAyarla(kam, en, boy, genis = false){
    const oran = en / Math.max(boy, 1), fov = genis ? (oran < 1 ? 104 : 84) : oran < 1 ? 75 : 60, far = manzara ? 2200 : 400;
    if (kam.aspect !== oran || kam.fov !== fov || kam.far !== far) { kam.aspect = oran; kam.fov = fov; kam.far = far; kam.updateProjectionMatrix(); }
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

  // --- Drone: burnu -Z yönüne bakar. govde: govdeCubuk rengi (oyuncunun rengi) ---
  function droneYap(govde, profil = 'tracker', saydam = false){
    const drone = new THREE.Group();
    drone.rotation.order = 'YXZ';          // önce yön, sonra burun, sonra yatış
    const govdeGrup = new THREE.Group();   // ölçek yalnızca çizime uygulanır, fizik aynı kalır
    govdeGrup.scale.setScalar((PROFILLER[profil] || PROFILLER.tracker).olcek);
    drone.add(govdeGrup);
    function parca(geo, renk, x, y, z, isik = 0){
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(
        {color: renk, emissive: isik, transparent: saydam, opacity: saydam ? 0.35 : 1}));
      m.position.set(x, y, z);
      m.castShadow = !saydam;
      govdeGrup.add(m);
      return m;
    }
    // Gövde: köşeleri yuvarlatılmış, öne doğru daralan kabuk; altı koyu.
    const kabuk = (en, boy, kalin, uc) => {
      const g = new THREE.Shape(), a = en / 2, b = boy / 2, r = 0.1;
      g.moveTo(-a * uc + r, b); g.lineTo(a * uc - r, b); g.quadraticCurveTo(a * uc, b, a * uc + 0.01, b - r);
      g.quadraticCurveTo(a * 1.06, 0, a, -b + r); g.quadraticCurveTo(a, -b, a - r, -b); g.lineTo(-a + r, -b);
      g.quadraticCurveTo(-a, -b, -a, -b + r); g.quadraticCurveTo(-a * 1.06, 0, -a * uc - 0.01, b - r); g.quadraticCurveTo(-a * uc, b, -a * uc + r, b);
      return new THREE.ExtrudeGeometry(g, {depth: kalin, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 4, curveSegments: 8})
        .rotateX(-Math.PI / 2).translate(0, -kalin / 2, 0);          // şeklin +y'si burun (-z) olur
    };
    const puruz = (m, r, metal = 0) => { m.material.roughness = r; m.material.metalness = metal; return m; };
    puruz(parca(kabuk(0.40, 0.78, 0.05, 0.62), govde, 0, 0.045, 0), 0.5);
    puruz(parca(kabuk(0.37, 0.74, 0.05, 0.62), 0x23272d, 0, -0.045, 0), 0.6);
    puruz(parca(kabuk(0.20, 0.34, 0.02, 0.8), 0x14181d, 0, 0.115, 0.1), 0.18);                          // pil kapağı
    if (profil === 'kamera') { puruz(parca(new THREE.SphereGeometry(0.11, 16, 12), 0x1a1d21, 0, -0.15, -0.28), 0.25);
      puruz(parca(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 16).rotateX(Math.PI / 2), 0x0a1a2a, 0, -0.15, -0.38), 0.05); }
    if (profil === 'kargo') { parca(new THREE.BoxGeometry(0.4, 0.2, 0.5), 0xa07a4a, 0, -0.18, 0.05); parca(new THREE.BoxGeometry(0.41, 0.21, 0.07), 0xd8c39a, 0, -0.18, 0.05); }
    if (profil === 'yaris') { puruz(parca(new THREE.BoxGeometry(0.03, 0.17, 0.3), 0x111111, 0, 0.17, 0.2), 0.3); puruz(parca(new THREE.BoxGeometry(0.42, 0.02, 0.12), 0x111111, 0, 0.26, 0.3), 0.3); }
    // Konum ışıkları: solda kırmızı, sağda yeşil. Geceleri drone'un yönü görünsün.
    parca(new THREE.SphereGeometry(0.03, 10, 8), 0xff3030, -0.225, 0, 0.1, 0xff1010);
    parca(new THREE.SphereGeometry(0.03, 10, 8), 0x30ff60, 0.225, 0, 0.1, 0x10ff30);
    puruz(parca(new THREE.CapsuleGeometry(0.045, 0.16, 4, 10).rotateZ(Math.PI / 2), 0xd55e00, 0, 0.02, -0.40, 0x331200), 0.35);   // kırmızı-turuncu burun
    puruz(parca(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16).rotateX(Math.PI / 2), 0x05080c, 0, 0.02, -0.445), 0.05);        // mercek
    const pervaneler = [];
    // Pervane kanadı: ortadan uca burulan ince levha.
    const kanat = yon => {
      const g = new THREE.PlaneGeometry(0.37, 0.075, 8, 1).rotateX(-Math.PI / 2).translate(0.2, 0, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 0.385, z = p.getZ(i) * (0.55 + 1.5 * u * (1.25 - u)); p.setZ(i, z); p.setY(i, z * yon * 0.55 * (1.1 - u)); }
      g.computeVertexNormals();
      return g;
    };
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const kol = puruz(parca(new THREE.CapsuleGeometry(0.036, 0.62, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.75, 1.25), 0x3b414a, x * 0.40, 0, z * 0.40), 0.45);
      kol.rotation.y = -x * z * Math.PI / 4;
      puruz(parca(new THREE.CylinderGeometry(0.068, 0.074, 0.13, 20), 0x2a2d32, x * 0.65, 0.03, z * 0.65), 0.35, 0.5);
      puruz(parca(new THREE.CylinderGeometry(0.05, 0.062, 0.03, 20), 0x9aa3ad, x * 0.65, 0.11, z * 0.65), 0.25, 0.6);
      parca(new THREE.CylinderGeometry(0.016, 0.022, 0.14, 8), 0x23272d, x * 0.62, -0.09, z * 0.62);       // ayak
      const renk = z < 0 ? 0xd55e00 : 0x56b4e9, pal = new THREE.Group();
      pal.position.set(x * 0.65, 0.15, z * 0.65);
      for (const yarim of [0, Math.PI]) {
        const m = puruz(parca(kanat(x * z), renk, 0, 0, 0), 0.4);
        m.material.side = THREE.DoubleSide; m.rotation.y = yarim;
        pal.add(m);
      }
      pal.add(parca(new THREE.CylinderGeometry(0.02, 0.03, 0.04, 10), 0x15181c, 0, 0.005, 0));
      // Dönerken göz kanadı değil soluk bir disk görür.
      const disk = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.385, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(
        {color: renk, transparent: true, opacity: saydam ? 0.08 : 0.2, side: THREE.DoubleSide, depthWrite: false}));
      disk.visible = false;
      pal.add(disk); pal.disk = disk;
      govdeGrup.add(pal);
      pervaneler.push([pal, x * z]);        // komşu pervaneler ters yöne döner
    }
    // Aynı malzemeli parçaları tek modele topla: drone 40 yerine ~10 çizim çağrısı tutsun
    // (bölünmüş ekranda her drone her bölmede ve gölgede yeniden çizilir).
    for (const kap of [govdeGrup, ...pervaneler.map(p => p[0])]) {
      const kume = new Map();
      for (const m of [...kap.children]) {
        if (!m.material?.isMeshStandardMaterial) continue;          // pervane grubu ve disk ayrı kalır
        m.updateMatrix(); m.geometry.applyMatrix4(m.matrix);
        const {roughness, metalness, emissive} = m.material, a = [metalness > 0 ? 1 : 0, roughness < 0.2 ? 1 : 0, emissive.getHex(), m.material.side].join();
        if (!kume.has(a)) kume.set(a, []);
        kume.get(a).push(m);
      }
      for (const l of kume.values()) {
        const malz = l[0].material, geo = birlestir(l.map(m => [m.geometry, m.material.color]));
        for (const m of l) { kap.remove(m); if (m.material !== malz) m.material.dispose(); }
        malz.color.set(0xffffff); malz.vertexColors = true;
        const m = new THREE.Mesh(geo, malz);
        m.castShadow = !saydam;
        kap.add(m);
      }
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

  // renk: govdeCubuk ve ok rengi ('#56b4e9' gibi). Yoksa tek oyunculu görünüm (beyaz govdeCubuk, turuncu ok).
  // yer: kalkıştaki yeri (0, 1, 2...: oyuncu numarası - 1).
  function yokEt(g){
    sahne.remove(g);
    g.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
  }
  // profil: drone çeşidi (ucus.js PROFILLER). renk: govdeCubuk rengi ('#56b4e9' ya da 0x56b4e9).
  function oyuncuEkle({renk = null, yer = null, profil = 'tracker'} = {}){
    const {drone, pervaneler} = droneYap(renk ?? 0xeeeeee, profil);
    const ok = okYap(renk ?? RENK.SIRADAKI);
    const iz = izYap();
    const yerGolge = yerGolgeYap();
    sahne.add(drone, ok, iz.mesh, yerGolge);
    const H = HARITALAR[haritaId];
    const o = {drone, pervaneler, ok, renk, profil, iz, yerGolge, yer, ucus: ucusYap(H, profil), yaris: new Yaris(H), toplama: new Toplama(H),
               sonCarpma: 0, kameraYon: 0,
               geriSayim: 0, sonGeri: -1, armOnce: false, tSure: 0, kayit: [], kayitT: 0,
               kamera: new THREE.PerspectiveCamera(60, 1, 0.1, 400),   // bölünmüş ekranda kendi görüntüsü
               bastan: () => oyuncuBastan(o)};
    oyuncular.push(o);
    oyuncuBastan(o);
    return o;
  }
  // --- Uzaktan yarış: başka bilgisayarda uçan rakip. Fiziği orada, burada yalnızca çizilir. ---
  // Tepesindeki numara uzakta da aynı boyda durur ve ağaçların arkasından görünür.
  function rakipEkle({renk, no}){
    const {drone, pervaneler} = droneYap(renk);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = renk; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
    x.fillStyle = '#111315'; x.font = 'bold 42px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(no, 32, 35);
    const doku = new THREE.CanvasTexture(c); doku.colorSpace = THREE.SRGBColorSpace;
    const isim = new THREE.Sprite(new THREE.SpriteMaterial({map: doku, sizeAttenuation: false, depthTest: false, depthWrite: false, fog: false, toneMapped: false}));
    isim.scale.setScalar(0.045); isim.renderOrder = 10;
    drone.visible = isim.visible = false;
    sahne.add(drone, isim);
    return {drone, pervaneler, isim, doku};
  }
  // k: [x, y, z, yon, pitch, roll]
  function rakipGuncelle(r, k, {arm = false, gaz = 0} = {}, gecen = 0){
    r.drone.visible = r.isim.visible = !!k;
    if (!k) return;
    r.drone.position.set(k[0], k[1] + YER, k[2]);
    r.drone.rotation.set(k[4] * RAD, -k[3] * RAD, -k[5] * RAD);
    r.isim.position.set(k[0], k[1] + YER + 0.9, k[2]);
    for (const [pal, yonu] of r.pervaneler) { pal.disk.visible = arm; if (arm) pal.rotation.y += yonu * (12 + gaz * 0.4) * gecen; }
  }
  function rakipCikar(r){ yokEt(r.drone); sahne.remove(r.isim); r.isim.material.dispose(); r.doku.dispose(); }

  function ucusYap(H, profil){ return new Ucus(H, profil, {gercek: oyun.gercek, ruzgarKat: oyun.ruzgar}); }
  function oyuncuCikar(o){
    const i = oyuncular.indexOf(o);
    if (i < 0) return;
    oyuncular.splice(i, 1);
    for (const g of [o.drone, o.ok, o.iz.mesh, o.yerGolge]) yokEt(g);
  }
  // Drone'un çeşidini ya da rengini değiştir (yalnızca motorlar kapalıyken çağrılmalı).
  function droneDegis(o, {profil = o.profil, renk = o.renk} = {}){
    const H = HARITALAR[haritaId];
    sahne.remove(o.drone); o.drone.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
    const yeni = droneYap(renk ?? 0xeeeeee, profil);
    o.drone = yeni.drone; o.pervaneler = yeni.pervaneler;
    sahne.add(o.drone);
    o.profil = profil; o.renk = renk;
    o.ucus = ucusYap(H, profil);
    oyuncuBastan(o);
  }

  // Manzaralı haritada güneş yandan vurur, gerçek gölge uzağa düşer. Bu yumuşak leke drone'un
  // tam altında kalır: yüksekliği ve yerdeki konumu yine gösterir.
  function yerGolgeYap(){
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: {guc: {value: 0.5}},
      vertexShader: 'varying vec2 k; void main(){ k = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 k; uniform float guc; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, guc * smoothstep(1.0, 0.15, length(k))); }'}));
    m.visible = false;
    return m;
  }
  function yerGolgeGuncelle(o){
    o.yerGolge.visible = !!manzara;
    if (!manzara) return;
    const {x, y, z} = o.ucus;
    let taban = 0;                          // altında kaya, kütük, araba varsa leke onun üstüne düşer
    for (const e of HARITALAR[haritaId].engeller) {
      const ust = e.y + e.boy;
      if (ust <= y + 0.05 && ust > taban && Math.abs(x - e.x) < e.en / 2 && Math.abs(z - e.z) < e.derin / 2) taban = ust;
    }
    const h = Math.max(0, y - taban);
    o.yerGolge.position.set(x, taban + 0.05, z);
    o.yerGolge.scale.setScalar(0.75 + h * 0.06);
    o.yerGolge.material.uniforms.guc.value = 0.6 / (1 + h * 0.12);
  }

  // --- İz: drone'un arkasında solan ışıklı şerit. Her karede noktalardan yeniden kurulur. ---
  const IZ_NOKTA = 36;
  function izYap(){
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(IZ_NOKTA * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(IZ_NOKTA * 2 * 3), 3));
    const indeks = [];
    for (let i = 0; i < IZ_NOKTA - 1; i++) { const a = i * 2; indeks.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(indeks);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false}));
    mesh.frustumCulled = false;            // noktalar her karede değişir, sınır kutusu eskir
    mesh.visible = false;
    return {mesh, nokta: [], son: 0};
  }
  function izGuncelle(o, gecen, goster, nitro){
    const {iz} = o;
    iz.mesh.visible = goster && oyun.iz && !dusuk;
    if (!iz.mesh.visible) { iz.nokta.length = 0; return; }
    iz.mesh.material.color.setScalar(manzara ? (nitro ? 0.7 : 0.22) : 1);     // ton eşlemesinde şerit göz almasın
    iz.son += gecen;
    if (!iz.nokta.length || iz.son > 0.03) {         // 33 nokta/sn: 1,2 sn'lik iz
      iz.nokta.unshift({x: o.ucus.x, y: o.ucus.y + YER, z: o.ucus.z});
      if (iz.nokta.length > IZ_NOKTA) iz.nokta.pop();
      iz.son = 0;
    }
    iz.nokta[0].x = o.ucus.x; iz.nokta[0].y = o.ucus.y + YER; iz.nokta[0].z = o.ucus.z;   // baş nokta drone'la gider
    const poz = iz.mesh.geometry.attributes.position, renk = iz.mesh.geometry.attributes.color;
    const [r, g, b] = nitro ? [0.2, 0.9, 1] : [0.55, 0.6, 0.7];
    let yx = 1, yz = 0;
    for (let i = 0; i < IZ_NOKTA; i++) {
      const p = iz.nokta[Math.min(i, iz.nokta.length - 1)], onceki = iz.nokta[Math.min(i + 1, iz.nokta.length - 1)];
      const dx = p.x - onceki.x, dz = p.z - onceki.z, u = Math.hypot(dx, dz);
      if (u > 1e-4) { yx = -dz / u; yz = dx / u; }     // gidiş yönüne dik (yatay)
      const genislik = 0.16 * (1 - i / IZ_NOKTA), parlak = Math.pow(1 - i / IZ_NOKTA, 1.5) * (nitro ? 1 : 0.7);
      poz.setXYZ(i * 2, p.x + yx * genislik, p.y, p.z + yz * genislik);
      poz.setXYZ(i * 2 + 1, p.x - yx * genislik, p.y, p.z - yz * genislik);
      renk.setXYZ(i * 2, r * parlak, g * parlak, b * parlak);
      renk.setXYZ(i * 2 + 1, r * parlak, g * parlak, b * parlak);
    }
    poz.needsUpdate = renk.needsUpdate = true;
  }

  // --- Harita: değiştirilince bu grup silinip yeniden kurulur ---
  let grup = null, kapiMalzeme = [], topMeshler = [], hedefler = null, an = 0;     // an: pistin saati (sn)
  // yalnizGorsel: kalite değişti, yarış ve drone'lar olduğu yerden sürsün.
  function haritaKur(yalnizGorsel = false){
    const H = HARITALAR[haritaId];
    if (grup) {
      sahne.remove(grup);
      grup.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); } });
    }
    if (manzara) { sahne.remove(manzara.grup); manzara.bosalt(); manzara = null; }
    if (MANZARALAR[haritaId] && !dusuk) {
      manzara = MANZARALAR[haritaId]({cizici, H, kalite});
      sahne.add(manzara.grup);
    }
    grup = new THREE.Group();
    sahne.add(grup);
    const a = H.alan, en = a.xMax - a.xMin, derin = a.zMax - a.zMin, ox = (a.xMin + a.xMax) / 2, oz = (a.zMin + a.zMax) / 2;

    const T = tema(H);
    // Zemin
    const zemin = new THREE.Mesh(new THREE.PlaneGeometry(H.kapali ? en : 400, H.kapali ? derin : 400),
                                 new THREE.MeshStandardMaterial({color: H.zeminRenk ?? T.zemin}));
    zemin.rotation.x = -Math.PI / 2;
    zemin.position.set(H.kapali ? ox : 0, 0, H.kapali ? oz : 0);
    zemin.receiveShadow = true;
    if (!manzara) grup.add(zemin);
    // Izgara çizgileri zeminin biraz açığı: her temada (turuncu kanyon, karanlık gece) yerine oturur, hız hissini verir.
    const zeminRenk = new THREE.Color(H.zeminRenk ?? T.zemin);
    const izgara = new THREE.GridHelper(H.kapali ? Math.max(en, derin) : 120, H.kapali ? Math.max(en, derin) / 2 : 60,
                                        zeminRenk.clone().lerp(new THREE.Color(0xffffff), 0.1), zeminRenk.clone().lerp(new THREE.Color(0xffffff), 0.16));
    izgara.position.set(H.kapali ? ox : 0, 0.01, H.kapali ? oz : 0);
    if (!manzara) grup.add(izgara);
    const kalkis = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.02, 40), new THREE.MeshStandardMaterial({color: 0xdddddd}));
    if (manzara) { kalkis.material.dispose(); kalkis.material = new THREE.MeshStandardMaterial({map: pistDokusu(), roughness: 0.75}); }
    kalkis.position.y = 0.02;
    kalkis.receiveShadow = true;
    grup.add(kalkis);

    // Kapalı salon: dört duvar. İçeriden bakınca görünsün, dışarıdan kamerayı kapatmasın diye tek yüzlü.
    if (H.kapali && !manzara) {
      const duvarMalz = new THREE.MeshStandardMaterial({color: 0xb8b0a4, side: THREE.BackSide});
      const kutu = new THREE.Mesh(new THREE.BoxGeometry(en, H.tavan, derin), duvarMalz);
      kutu.position.set(ox, H.tavan / 2, oz);
      kutu.receiveShadow = true;
      grup.add(kutu);
    }
    // Engeller. Çarpışma her zaman kutudur; ağaç, bina ve kaya yalnızca görünüşü değiştirir.
    const pencere = dusuk ? null : pencereDokusu();
    if (!manzara) { topluCiz(H); vadiSuyu(H); }
    for (const e of H.engeller) {
      if (manzara || e.gorsel in TOPLU) continue;              // manzara ya da topluCiz çizdi
      let malzeme;
      if (e.gorsel === 'bina') {
        const ton = 0.55 + ((e.x * 7 + e.z * 13) % 10 + 10) % 10 / 40;       // binalar birbirine benzemesin
        malzeme = new THREE.MeshStandardMaterial({color: new THREE.Color(ton * 0.8, ton * 0.85, ton), map: pencere});
        if (pencere) { malzeme.map = pencere.clone(); malzeme.map.needsUpdate = true; malzeme.map.repeat.set(e.en / 5, e.boy / 5); }
      } else {
        malzeme = new THREE.MeshStandardMaterial({color: e.gorsel === 'kaya' ? 0xa8704a : e.gorsel === 'araba' ? [0xb8bcc0, 0x8e2a20, 0x2a4f7a, 0x33363b][Math.abs(Math.round(e.x + e.z * 3)) % 4] :
                                                         e.y > 0 ? RENK.KIRIS : RENK.ENGEL});
      }
      const m = new THREE.Mesh(new THREE.BoxGeometry(e.en, e.boy, e.derin), malzeme);
      m.position.set(e.x, e.y + e.boy / 2, e.z);
      m.castShadow = m.receiveShadow = true;
      grup.add(m);
    }
    // Yıldızlar (gece).
    if (T.yildiz && !dusuk && !manzara) {
      const yp = new Float32Array(600 * 3);
      for (let i = 0; i < 600; i++) {
        const a = Math.random() * Math.PI * 2, y = Math.random() * 0.95 + 0.05, r = Math.sqrt(1 - y * y) * 280;
        yp.set([Math.cos(a) * r, y * 280, Math.sin(a) * r], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(yp, 3));
      const yildiz = new THREE.Points(g, new THREE.PointsMaterial({color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false}));
      yildiz.frustumCulled = false;
      grup.add(yildiz);
    }
    // Toplanabilir halkalar: turbo (mavi) ve zaman (sarı). Dönerek durur.
    topMeshler = (H.toplanabilir || []).map(t => {
      const g = new THREE.Group();
      const renk = t.tur === 'turbo' ? 0x56e0ff : 0xffd23f, isik = t.tur === 'turbo' ? 0x1a8aa8 : 0x8a6a00;
      const malz = new THREE.MeshStandardMaterial({color: renk, emissive: isik, emissiveIntensity: 1.5});
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.13, 8, 20), malz));
      g.add(new THREE.Mesh(t.tur === 'turbo' ? new THREE.OctahedronGeometry(0.28) : new THREE.CylinderGeometry(0.28, 0.28, 0.1, 12), malz));
      if (t.tur === 'zaman') g.children[1].rotation.x = Math.PI / 2;
      g.position.set(t.x, t.y, t.z);
      grup.add(g);
      return g;
    });
    // Kapılar (hedefli görevde tanklar; işaretleri kapı malzemesi gibi boyanır)
    hedefler = H.hedefli ? hedefleriKur(grup, H.kapilar, dusuk) : null;
    kapiMalzeme = hedefler ? hedefler.isaretler : H.kapilar.map(k => {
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

    // Işık ve hava: temadan (gün, gün batımı, gece, sis...). Salon loş, açık hava ferah.
    sahne.fog = new THREE.Fog(T.sis[0], T.sis[1], T.sis[2]);
    sahne.background = new THREE.Color(T.sis[0]);
    gokKure.material.uniforms.ust.value.set(T.gok[0]);
    gokKure.material.uniforms.ufuk.value.set(T.gok[1]);
    gokKure.visible = !H.kapali && !dusuk;
    gok.color.set(T.hemi[0]); gok.groundColor.set(T.hemi[1]); gok.intensity = T.hemi[2];
    gunes.color.set(T.gunes[0]); gunes.intensity = T.gunes[1];
    // Manzara: ışık gökyüzünün yansımasından ve alçak güneşten gelir, film gibi ton eşlemesi yapılır.
    sahne.environment = manzara ? manzara.cevre : null;
    cizici.toneMapping = manzara ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    cizici.toneMappingExposure = manzara ? manzara.pozlama : 1;
    const golge = manzara ? manzara.golge : 512;
    if (gunes.shadow.mapSize.x !== golge) { gunes.shadow.mapSize.set(golge, golge); gunes.shadow.map?.dispose(); gunes.shadow.map = null; }
    gunes.shadow.camera.far = manzara ? 160 : 60; gunes.shadow.camera.updateProjectionMatrix();
    gunes.shadow.normalBias = manzara ? 0.04 : 0; gunes.shadow.bias = manzara ? -0.0004 : 0;
    if (manzara) {
      sahne.fog = null; sahne.background = null; gokKure.visible = false;
      gunes.color.set(manzara.gunesRenk); gunes.intensity = manzara.gunesGuc; gok.intensity = manzara.gokGuc ?? 0.25;
      grup.traverse(n => { if (n.material?.isMeshStandardMaterial) manzara.sisle(n.material); });
    }
    if (yalnizGorsel) { kapilariBoya(); return; }

    for (const o of oyuncular) { o.ucus = ucusYap(H, o.profil); o.yaris = new Yaris(H); o.toplama = new Toplama(H); }
    liste = listeOku();
    enIyi = liste[0] ?? null;
    hayaletYukle();
    bastan();
  }

  const tema = H => TEMALAR[H.tema || (H.kapali ? 'salon' : 'gun')] || TEMALAR.gun;

  // --- En iyi 5 sonuç (cihazda saklanır). Hayatta kal gibi "kapı sayısı" haritalarında yüksek iyidir. ---
  const skorKapi = () => HARITALAR[haritaId].skor === 'kapi';
  function listeOku(){
    try {
      const l = JSON.parse(localStorage.getItem('liste:' + haritaId) || 'null');
      if (Array.isArray(l)) return l.filter(Number.isFinite).slice(0, 5);
      // Eski tek "en iyi" kaydı (listeden önce): ilk açılışta listeye taşınır.
      const eski = parseFloat(localStorage.getItem('enIyi:' + haritaId) ?? (haritaId === 'yaris' ? localStorage.getItem('enIyi') : null));
      return eski > 0 ? [eski] : [];
    } catch { return []; }                    // gizli sekmede depolama olmayabilir
  }
  // Sonucu listeye koyar; kaçıncı olduğunu (1 = rekor) ya da 0 (ilk 5'e giremedi) döndürür.
  function listeyeEkle(deger){
    const iyi = skorKapi() ? (a, b) => b - a : (a, b) => a - b;
    const yeni = [...liste, deger].sort(iyi);
    const sira = yeni.indexOf(deger) + 1;
    if (sira > 5) return 0;
    liste = yeni.slice(0, 5);
    enIyi = liste[0];
    try { localStorage.setItem('liste:' + haritaId, JSON.stringify(liste)); localStorage.setItem('enIyi:' + haritaId, String(enIyi)); } catch {}
    return sira;
  }

  // --- Hayalet: en iyi turun kaydı yarı saydam bir drone olarak seninle yarışır. ---
  // Kayıt saniyede 10 nokta: [x, y, z, yön, pitch, roll]. Yalnızca tek oyuncuda gösterilir.
  const HAYALET_ARALIK = 0.1;
  let hayalet = null, hayaletMesh = null;
  function hayaletYukle(){
    hayalet = null;
    try { hayalet = JSON.parse(localStorage.getItem('hayalet:' + haritaId) || 'null'); } catch {}
    if (!hayalet || !Array.isArray(hayalet.n) || hayalet.n.length < 3) hayalet = null;
  }
  function hayaletSakla(o){
    try { localStorage.setItem('hayalet:' + haritaId, JSON.stringify({s: o.yaris.sonuc, n: o.kayit})); } catch {}
    hayaletYukle();
  }
  function hayaletKonumu(t){
    const n = hayalet.n, f = t / HAYALET_ARALIK, i = Math.floor(f);
    if (i + 1 >= n.length) return null;       // kayıt bitti
    const a = n[i], b = n[i + 1], k = f - i;
    let dy = b[3] - a[3]; dy = ((dy + 540) % 360 + 360) % 360 - 180;      // 359°'den 1°'ye atlamasın
    return a.map((v, j) => j === 3 ? v + dy * k : v + (b[j] - v) * k);
  }
  function hayaletGuncelle(o, goster){
    const var_mi = goster && oyun.hayalet && hayalet && oyuncular.length === 1 && o.tSure > 0;
    const p = var_mi ? hayaletKonumu(o.tSure) : null;
    if (!p) { if (hayaletMesh) hayaletMesh.visible = false; return; }
    if (!hayaletMesh) { hayaletMesh = droneYap(0x8fd3ff, 'tracker', true).drone; sahne.add(hayaletMesh); }
    hayaletMesh.visible = true;
    hayaletMesh.position.set(p[0], p[1] + YER, p[2]);
    hayaletMesh.rotation.set(p[4] * RAD, -p[3] * RAD, -p[5] * RAD);
  }

  // --- Ağaç ve bina görünümü ---
  // Yalın görünümde çok sayıda olan engeller tür tür tek seferde çizilir: Kara Orman'da 550 ağaç var,
  // her biri ayrı çizilse zayıf cihaz (bu görünüm zaten onun için) yetişemezdi.
  const TOPLU = {tank: null, yikik: 0x9a9384, beton: 0x85837a, konteyner: 0x6b4436, agac: 0, duvar: 0x46543f, tas: 0x6d7468, kutuk: 0x5a4330, kemer: 0x59604f, geyik: 0x8a5a34};
  function topluCiz(H){
    const m4 = new THREE.Matrix4();
    const ekle = (geo, renk, liste, yer) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({color: renk}), liste.length);
      liste.forEach((e, i) => m.setMatrixAt(i, yer(e)));
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      grup.add(m);
    };
    for (const tur in TOPLU) {
      const l = H.engeller.filter(e => e.gorsel === tur);
      if (!l.length || TOPLU[tur] === null) continue;          // tankları tank.js çizer
      if (tur !== 'agac') { ekle(new THREE.BoxGeometry(1, 1, 1), TOPLU[tur], l, e => m4.makeScale(e.en, e.boy, e.derin).setPosition(e.x, e.y + e.boy / 2, e.z)); continue; }
      // Çarpışma kutusu dar: yapraklar da en fazla 0,9 yarıçapta, görünen şey çarptığın şeydir. Uzun ağaçta taç yukarıdadır.
      const yer = e => m4.makeScale(1, e.boy > 12 ? 2.4 : 1, 1).setPosition(e.x, 0, e.z);
      ekle(new THREE.CylinderGeometry(0.28, 0.4, 3.2, 8).translate(0, 1.6, 0), 0x6b4a2b, l, yer);
      [[0.9, 3.4, 3.8], [0.75, 3, 5.8], [0.55, 2.6, 7.6]].forEach(([r, h, y], i) => ekle(new THREE.ConeGeometry(r, h, 8).translate(0, y, 0), [0x2d6a35, 0x347a3d, 0x3c8a45][i], l, yer));
    }
  }
  // Yalın görünümde dere ve şelaleler: düz mavi şerit, beyaz perde.
  function vadiSuyu(H){
    const V = H.vadi;
    if (!V) return;
    const poz = [], ind = [], n = 90;
    for (let i = 0; i <= n; i++) { const z = V.BAS + (V.SON - V.BAS) * i / n, x = V.nehir(z), g = V.nehirEn(z); poz.push(x - g, 0.03, z, x + g, 0.03, z); if (i < n) ind.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3)); g.setIndex(ind); g.computeVertexNormals();
    grup.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({color: 0x2f7f98, side: THREE.DoubleSide})));
    for (const f of V.selaleler) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(f.en, f.boy), new THREE.MeshBasicMaterial({color: 0xdcecf0, side: THREE.DoubleSide}));
      m.position.set(f.x + f.nx * 1.5, f.boy / 2, f.z + f.nz * 1.5); m.rotation.y = Math.atan2(f.nx, f.nz);
      grup.add(m);
    }
  }
  function pistDokusu(){                     // kalkış dairesi: beton, turuncu halka, H
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = 256;
    x.fillStyle = '#6d6f70'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.05)`; x.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
    x.strokeStyle = '#e69f00'; x.lineWidth = 12; x.beginPath(); x.arc(128, 128, 108, 0, 7); x.stroke();
    x.fillStyle = '#eeeeea'; x.fillRect(84, 74, 20, 108); x.fillRect(152, 74, 20, 108); x.fillRect(84, 118, 88, 20);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.center.set(0.5, 0.5); t.rotation = Math.PI / 2;
    return t;
  }
  let pencereDoku = null;
  function pencereDokusu(){
    if (pencereDoku) return pencereDoku;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = (i * 7 + j * 3) % 5 === 0 ? '#ffe9a8' : '#5d6c80';   // bazı pencereler yanık
      x.fillRect(i * 16 + 3, j * 16 + 3, 10, 10);
    }
    pencereDoku = new THREE.CanvasTexture(c);
    pencereDoku.wrapS = pencereDoku.wrapT = THREE.RepeatWrapping;
    pencereDoku.colorSpace = THREE.SRGBColorSpace;
    return pencereDoku;
  }

  function grafikAyarla(tam = true){          // tam: false = yalnızca çözünürlük değişti
    if (tam) { netlik = 1; yavas = kareNo = agir = agirSure = 0; }
    const ince = kalite === 'yuksek' && !!manzara;
    if (ince && !isleme) isleme = islemeKur(cizici);
    if (!ince && isleme) { isleme.bosalt(); isleme = null; }
    cizici.setPixelRatio(dusuk ? 1 : Math.min(devicePixelRatio, manzara ? Math.min(pikselSiniri, 1.5) : pikselSiniri) * netlik);
    if (!tam) return boyut();
    cizici.shadowMap.enabled = !dusuk;
    gunes.castShadow = !dusuk;
    gokKure.visible = !HARITALAR[haritaId].kapali && !dusuk && !manzara;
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
    const T = tema(HARITALAR[haritaId]);
    kapiMalzeme.forEach((m, i) => {
      const siradaki = sirada.has(i);
      m.color.set(tek && i < tek.gecilen ? RENK.GECILDI : siradaki ? RENK.SIRADAKI : RENK.SONRA);
      // Gece kapılar kendi renginde parlar; sıradaki hepsinden belirgin parlar.
      if (siradaki) m.emissive.set(0x6b4a00); else m.emissive.copy(m.color).multiplyScalar(T.yildiz ? 0.4 : 0);
      m.emissiveIntensity = T.kapiIsik * (manzara ? 2.2 : 1);    // ton eşlemesi parlaklığı kısar
      manzara?.kapi?.(i, m, siradaki);                          // manzara kendi neonunu kullanabilir
      if (hedefler) {                       // tank: vuran oyuncu(lar)dan en erken vuruşa göre yanar
        const t = Math.min(...(kimin ? [kimin] : oyuncular).map(o => o.vurus[i] ?? Infinity));
        hedefler.guncelle(i, t < Infinity, an - t, siradaki, an);
      }
    });
  }

  let kameraYon = 0, kameraMerkez = null;
  // Her oyuncu kalkış alanında kendi yerinden başlar (tek oyuncu tam ortada).
  function oyuncuBastan(o){
    o.ucus.sifirla();
    o.yaris.sifirla();
    o.toplama.sifirla();
    o.kalkisX = o.ucus.x = oyuncular.length === 1 && yalniz && o.yer === null ? 0 : BASLANGIC_X[o.yer ?? oyuncular.indexOf(o)] ?? 0;
    o.kameraYon = 0;
    o.sonCarpma = 0;
    o.geriSayim = 0; o.sonGeri = -1; o.armOnce = false;     // geri sayım ARM'ın ilk karesinde başlar
    o.tSure = 0; o.kayit = []; o.kayitT = 0; o.anlatimNo = 0;
    o.iz.nokta.length = 0;
    o.vurus = []; o.patlama = null; o.sarsinti = 0;         // vurus[i]: i. hedefin vurulduğu an
    o.drone.visible = true;
    o.drone.position.set(o.ucus.x, YER, 0);
    kapilariBoya();
  }
  function bastan(){
    for (const o of oyuncular) oyuncuBastan(o);
    kameraYon = 0;
    kameraMerkez = null;
  }

  // Tur bitince (ya da süre dolunca) sonucu listeye koyar, rekorsa hayaleti kaydeder.
  // Hayatta kal gibi "kapı sayısı" haritalarında skor geçilen kapıdır.
  function turBitti(o, tur){
    if (o.uzak) return {sira: 0, rekor: false, skor: null};     // uzaktan yarışın saati farklı işler, rekor listesine karışmasın
    const kapiSkoru = skorKapi(), basarili = tur === 'bitti';
    if (!kapiSkoru && !basarili) return {sira: 0, rekor: false, skor: null};
    const skor = kapiSkoru ? o.yaris.gecilen : o.yaris.sonuc;
    if (kapiSkoru && skor === 0) return {sira: 0, rekor: false, skor};
    const sira = listeyeEkle(skor);
    if (sira === 1 && !kapiSkoru && oyuncular.length === 1 && o.kayit.length > 2) hayaletSakla(o);
    return {sira, rekor: sira === 1, skor};
  }

  function kapiOlayi(o, tur){
    kapilariBoya();
    const son = tur === 'kapi' ? {} : turBitti(o, tur);
    if (aktif().hedefli && tur !== 'sure') efekt('patlama', Math.hypot(kamera.position.x - o.ucus.x, kamera.position.z - o.ucus.z));
    else if (tur === 'kapi') efekt(o.yaris.sonHassas ? 'hassas' : 'kapi');
    else efekt(tur === 'bitti' ? 'bitti' : 'sure');
    olay(tur, {gecilen: o.yaris.gecilen, sure: o.yaris.sure, sonuc: o.yaris.sonuc, rekor: !!son.rekor, sira: son.sira || 0,
               skor: son.skor ?? null, liste: liste.slice(), kalan: o.yaris.kalan, oyuncu: o,
               hassas: o.yaris.sonHassas, hassasSayi: o.yaris.hassas, bonus: o.yaris.bonus, ceza: o.yaris.ceza});
  }

  // --- Ses (Web Audio): motor, nitro ve efektler. Tarayıcı sesi ancak bir dokunuştan
  // sonra açmaya izin verir; bu yüzden sesAc() bir düğmeden çağrılmalı. ---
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
    // Nitro: bant geçiren filtreden geçen gürültü ("fışş"). Basılıyken sesi açılır.
    const gurultu = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), veri = gurultu.getChannelData(0);
    for (let i = 0; i < veri.length; i++) veri[i] = Math.random() * 2 - 1;
    const kaynak = ctx.createBufferSource();
    kaynak.buffer = gurultu; kaynak.loop = true;
    const bant = ctx.createBiquadFilter();
    bant.type = 'bandpass'; bant.frequency.value = 1400; bant.Q.value = 0.7;
    const nitroKazanc = ctx.createGain();
    nitroKazanc.gain.value = 0;
    kaynak.connect(bant).connect(nitroKazanc).connect(ctx.destination);
    kaynak.start();
    // Akan su: aynı gürültü, kalın bir filtreden. Yalnızca deresi olan haritada duyulur.
    const kalin = ctx.createBiquadFilter(), suKazanc = ctx.createGain();
    kalin.type = 'lowpass'; kalin.frequency.value = 500; suKazanc.gain.value = 0;
    kaynak.connect(kalin).connect(suKazanc).connect(ctx.destination);
    ses = {ctx, gurultu, kazanc, osc, nitroKazanc, bant, kalin, suKazanc, kus: 0};
  }
  // Tek bir ses: frekans (Hz) glide ile değişebilir.
  function bip(f1, f2, sure, tip = 'sine', yuksek = 0.12, gecikme = 0){
    if (!ses) return;
    const t = ses.ctx.currentTime + gecikme, o = ses.ctx.createOscillator(), g = ses.ctx.createGain();
    o.type = tip;
    o.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + sure);
    g.gain.setValueAtTime(yuksek, t); g.gain.exponentialRampToValueAtTime(0.001, t + sure);
    o.connect(g).connect(ses.ctx.destination); o.start(t); o.stop(t + sure + 0.05);
  }
  // Filtreli gürültü: patlama gövdesi ve kopan görüntünün hışırtısı.
  function gurle(f1, f2, sure, guc, gecikme = 0, tip = 'lowpass'){
    if (!ses) return;
    const t = ses.ctx.currentTime + gecikme, k = ses.ctx.createBufferSource(), f = ses.ctx.createBiquadFilter(), g = ses.ctx.createGain();
    k.buffer = ses.gurultu; k.loop = true; f.type = tip;
    f.frequency.setValueAtTime(f1, t); f.frequency.exponentialRampToValueAtTime(f2, t + sure);
    g.gain.setValueAtTime(guc, t); g.gain.exponentialRampToValueAtTime(0.001, t + sure);
    k.connect(f).connect(g).connect(ses.ctx.destination); k.start(t); k.stop(t + sure + 0.05);
  }
  function efekt(ad, n = 0){
    switch (ad) {
      case 'geri': n > 0 ? bip(520, 520, 0.14, 'square', 0.08) : (bip(880, 880, 0.5, 'square', 0.1), bip(1320, 1320, 0.5, 'sine', 0.08)); break;
      case 'kapi': bip(660, 990, 0.18, 'sine', 0.14); break;
      case 'hassas': bip(880, 1320, 0.16, 'sine', 0.14); bip(1320, 1760, 0.22, 'sine', 0.12, 0.09); break;
      case 'turbo': bip(300, 1200, 0.35, 'sawtooth', 0.08); break;
      case 'zaman': bip(1000, 1000, 0.12, 'triangle', 0.12); bip(1500, 1500, 0.25, 'triangle', 0.12, 0.1); break;
      case 'bitti': [523, 659, 784, 1047].forEach((f, i) => bip(f, f, 0.3, 'triangle', 0.13, i * 0.12)); break;
      case 'sure': bip(300, 90, 0.7, 'sawtooth', 0.12); break;
      case 'patlama': gurle(2600, 60, 1.6, 0.5); bip(90, 28, 0.9, 'sine', 0.4); if (kameraMod() === 'bodycam') gurle(3200, 2600, 0.9, 0.09, 0.15, 'highpass'); break;
      case 'yeniden': bip(740, 740, 0.09, 'square', 0.05); bip(980, 980, 0.14, 'square', 0.05, 0.12); break;
      case 'carpma': bip(140, 40, 0.25, 'square', 0.15); break;
    }
  }
  function sesGuncelle(k, hiz = 0, nitro = false){
    if (!ses) return;
    const t = ses.ctx.currentTime, hedef = k.arm ? 0.05 + k.gaz / 100 * 0.07 : 0;
    ses.kazanc.gain.setTargetAtTime(hedef, t, 0.08);
    // Hızlandıkça ve nitroda motor tizleşir: hız hissi.
    for (const o of ses.osc) o.frequency.setTargetAtTime(70 + k.gaz * 1.6 + hiz * 4 + (nitro ? 45 : 0), t, 0.1);
    ses.nitroKazanc.gain.setTargetAtTime(nitro ? 0.1 : 0, t, 0.05);
    ses.bant.frequency.setTargetAtTime(1000 + hiz * 80, t, 0.1);
    dogaSesi(t);
  }
  // Şelaleye yaklaştıkça su sesi gürleşir ve açılır; ormanda arada bir kuş öter.
  function dogaSesi(t){
    const V = aktif().vadi, p = tanitimT !== null || !oyuncular.length ? kamera.position : oyuncular[0].ucus, g = ses.suKazanc.gain;
    let guc = 0;
    if (V) {
      guc = 0.05 / (1 + Math.max(0, V.suUzaklik(p.x, p.z)) * 0.2);
      for (const f of V.selaleler) guc += 0.012 * f.en ** 0.8 / (1 + (Math.hypot(p.x - f.x, p.z - f.z) / 14) ** 2);
      if (t > ses.kus) {
        if (ses.kus && guc < 0.09) { const f = 2300 + Math.random() * 1900, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) bip(f * (1 + Math.random() * 0.12), f * (0.8 + Math.random() * 0.5), 0.09, 'sine', 0.012 + Math.random() * 0.014, i * 0.13); }
        ses.kus = t + 1.5 + Math.random() * 5;
      }
    }
    // Çizim durursa (menü, arka plan) ses yarım saniyede kendiliğinden sönsün diye sönüş şimdiden kurulur.
    g.cancelScheduledValues(t);
    g.setTargetAtTime(Math.min(guc, 0.22), t, 0.25); g.setTargetAtTime(0, t + 0.5, 0.15);
    ses.kalin.frequency.setTargetAtTime(380 + Math.min(guc, 0.22) * 4500, t, 0.3);
  }
  function carpmaSesi(){ efekt('carpma'); }

  // Bir oyuncunun fiziği ve çizimi.
  const aktif = () => HARITALAR[haritaId];
  // Tank görevinin kendi varsayılan kamerası var; orada yapılan seçim öbür haritaların ayarını bozmaz.
  let kameraGorev = null;
  const kameraMod = () => aktif().kamera ? kameraGorev ?? aktif().kamera : oyun.kamera;
  function kameraSec(mod){
    if (!KAMERALAR.includes(mod)) return;
    if (aktif().kamera) kameraGorev = mod; else oyun.kamera = mod;
  }
  // Vuruştan sonra: patlama ve kopan görüntü, sonra yeni drone havada bekler, sonra serbest. Saat durur.
  function patlamaAdim(o, gecen){
    const once = o.patlama;
    o.patlama += gecen;
    if (o.yaris.bitti) return;                 // son hedef: kamera enkazın çevresinde döner
    if (once < OYUN.PATLAMA && o.patlama >= OYUN.PATLAMA) {
      o.ucus.yeniDrone(o.kalkisX, aktif().kapilar[o.yaris.gecilen]);
      o.kameraYon = o.ucus.yon; o.iz.nokta.length = 0;
      efekt('yeniden'); olay('yeniden', {oyuncu: o, gecilen: o.yaris.gecilen});
    }
    if (o.patlama >= OYUN.YENIDEN) o.patlama = null;
  }
  const GERI_SAYIM = 3;                        // sn
  function oyuncuAdim(o, k, gecen){
    const {ucus, yaris} = o;
    // ARM'ın ilk karesi: 3-2-1 başlar. Bu sürede motorlar dönüyor ama drone yerde bekler.
    // Uzaktan yarış: o.bekle = rakipler hazır olana kadar yerde tut, o.devam = yarış ortasında yeniden ARM (geri sayımsız sürer).
    if (k.arm && !o.armOnce && !o.bekle) {
      o.armOnce = true;
      o.geriSayim = (oyun.geriSayim || o.uzak) && !o.devam ? GERI_SAYIM : 0;
      o.sonGeri = -1;
      if (!o.geriSayim && !o.devam) olay('geri', {n: 0, oyuncu: o});
    }
    if (!k.arm) { o.armOnce = false; o.geriSayim = 0; }
    if (o.geriSayim > 0) {
      o.geriSayim = Math.max(0, o.geriSayim - gecen);
      const n = Math.ceil(o.geriSayim);        // 3, 2, 1, sonra 0 (BAŞLA)
      if (n !== o.sonGeri) { o.sonGeri = n; efekt('geri', n); olay('geri', {n, oyuncu: o}); }
    }
    const donuk = o.patlama !== null;          // vuruş sonrası: fizik ve saat durur
    if (donuk) patlamaAdim(o, gecen);
    const bekliyor = donuk || o.geriSayim > 0 || !!o.bekle && k.arm;
    if (aktif().hedefli && k.arm && !bekliyor) yaris.basladi = true;
    const kf = bekliyor ? {...k, arm: false, nitro: false} : k;   // fizik için: bekleyen drone yerde durur

    // Yavaş cihazda da fizik aynı çıksın diye uzun kareyi küçük adımlara böl.
    const n = Math.ceil(gecen / 0.02), dt = gecen / n;
    for (let i = 0; i < n && o.patlama === null && !donuk; i++) {
      const once = {x: ucus.x, y: ucus.y + YER, z: ucus.z};
      ucus.adim(kf, dt);
      const simdi = {x: ucus.x, y: ucus.y + YER, z: ucus.z};
      const tur = bekliyor || !k.arm && aktif().hedefli ? null : yaris.adim(once, simdi, dt);
      if (aktif().hedefli && (tur === 'kapi' || tur === 'bitti')) {
        o.vurus[yaris.gecilen - 1] = an + OYUN.KOPMA * 0.6; o.patlama = 0;      // alev, ikinci kamera açılırken büyüsün
         o.sonCarpma = ucus.carpma;      // isabet çarpma cezası değildir
      }
      // Her fizik adımında çarpmaya bak: cezası yarışın saatini değil sonucu etkiler.
      if (ucus.carpma > o.sonCarpma) { o.sonCarpma = ucus.carpma; o.sarsinti = 1; yaris.cezaEkle(); carpmaSesi(); olay('carpma', {oyuncu: o}); }
      if (tur) kapiOlayi(o, tur);
      // Halkalar: turbo nitroyu doldurur, zaman halkası süre verir (süre başlamadan sayılmaz).
      if (!bekliyor && k.arm && !yaris.bitti)
        for (const t of o.toplama.adim(simdi, t => t.tur === 'turbo' || yaris.gecilen > 0)) {
          if (t.tur === 'turbo') ucus.nitroDoldur(OYUN.TURBO_NITRO); else yaris.zamanHalkasi();
          efekt(t.tur);
          olay('topla', {tur: t.tur, oyuncu: o, kalan: yaris.kalan});
        }
    }

    // Belgesel anlatımı: drone vadide ilerledikçe sıradaki cümle.
    const cumle = aktif().anlatim?.[o.anlatimNo];
    if (cumle && k.arm && !bekliyor && !yaris.bitti && ucus.z < cumle.z) { o.anlatimNo++; olay('anlatim', {metin: cumle, oyuncu: o}); }

    // Hayalet için 10 Hz kayıt: ilk kapıdan değil BAŞLA'dan itibaren, tur bitene kadar.
    if (k.arm && !bekliyor && !yaris.bitti) {
      o.tSure += gecen;
      if (o.tSure >= o.kayitT) {
        o.kayit.push([+ucus.x.toFixed(2), +ucus.y.toFixed(2), +ucus.z.toFixed(2), +ucus.yon.toFixed(1), +ucus.pitch.toFixed(1), +ucus.roll.toFixed(1)]);
        o.kayitT += HAYALET_ARALIK;
      }
    }
    hayaletGuncelle(o, !aktif().hedefli && k.arm && !bekliyor && !yaris.bitti);
    yerGolgeGuncelle(o);
    izGuncelle(o, gecen, k.arm && !bekliyor && (ucus.hiz > 1.5 || ucus.nitroAktif), ucus.nitroAktif);

    o.drone.position.set(ucus.x, ucus.y + YER, ucus.z);
    o.drone.rotation.set(ucus.pitch * RAD, -ucus.yon * RAD, -ucus.roll * RAD);
    if (o.patlama !== null && (o.patlama < OYUN.PATLAMA || yaris.bitti)) { o.drone.position.y = -50; o.yerGolge.visible = false; }     // drone patladı
    for (const [pal] of o.pervaneler) pal.disk.visible = k.arm;
    for (const [pal, yonu] of o.pervaneler) if (k.arm) pal.rotation.y += yonu * (12 + k.gaz * 0.4) * gecen;
    const sirada = HARITALAR[haritaId].kapilar[yaris.gecilen];
    o.ok.visible = !!sirada && !(o.patlama !== null && o.patlama < OYUN.PATLAMA);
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
  // Kamera modları (oyun.kamera): 'takip' arkadan, 'fpv' drone'un gözünden (gövdesi gizlenir,
  // gerçek FPV gibi eğimle birlikte yatar), 'tepe' yüksekten bakan geniş görünüm.
  function kameraTek(o, gecen, kamera){
    const H = HARITALAR[haritaId], {ucus} = o, mod = kameraMod();
    o.kameraYon += (ucus.yon - o.kameraYon) * (1 - Math.exp(-gecen / 0.25));
    o.drone.visible = mod !== 'fpv' && mod !== 'bodycam';
    manzara?.bakan?.(o.drone, ucus);
    if (H.hedefli && o.yaris.bitti && !o.yaris.basarisiz && o.patlama !== null) {       // son tank: çevresinde ağır ağır dön
      const h = H.kapilar[H.kapilar.length - 1], a = 0.6 + (sakin ? 0 : o.patlama * 0.16);
      kamera.position.set(h.x + Math.sin(a) * 15, 5.5, h.z + Math.cos(a) * 15); kamera.up.set(0, 1, 0); kamera.lookAt(h.x, 2.6, h.z);
      return;
    }
    if (H.hedefli && o.patlama !== null && o.patlama > OYUN.KOPMA && o.patlama < OYUN.PATLAMA) {       // ikinci kamera: geldiği yönden tanka bakar
      const h = H.kapilar[o.yaris.gecilen - 1], u = 13.5 - (sakin ? 0 : o.patlama * 0.8), sa = Math.sin((ucus.yon - 24) * RAD), ca = Math.cos((ucus.yon - 24) * RAD);
      kamera.position.set(h.x - sa * u, 5.2, h.z + ca * u); kamera.up.set(0, 1, 0); kamera.lookAt(h.x, 3.4, h.z);
      const g = sakin ? 0 : 0.03 * Math.exp(-(o.patlama - OYUN.KOPMA) * 3);            // patlama sarsıntısı
      kamera.rotateX(g * Math.sin(an * 80)); kamera.rotateZ(g * Math.sin(an * 61));
      return;
    }
    if (mod === 'bodycam') {
      // Mercek 8° yukarı bakar (gerçek FPV drone'larda da öyle takılır): öne yatınca ufuk kaybolmasın. Motor titreşimi hızla artar.
      kamera.position.set(...salondaTut(H, [ucus.x, ucus.y + YER + 0.08, ucus.z]));
      kamera.up.set(0, 1, 0);
      kamera.quaternion.setFromEuler(new THREE.Euler(ucus.pitch * RAD, -ucus.yon * RAD, -ucus.roll * RAD, 'YXZ'));
      kamera.rotateX(8 * RAD);
      o.sarsinti = Math.max(0, o.sarsinti - gecen * 2.2);
      const g = sakin ? 0 : (ucus.y > 0.05 ? 0.0022 + Math.min(ucus.hiz, 14) * 0.00045 : 0) + (ucus.nitroAktif ? 0.004 : 0) + o.sarsinti * 0.06;
      kamera.rotateX(g * (Math.sin(an * 91) + Math.sin(an * 57 + 1))); kamera.rotateY(g * Math.sin(an * 73 + 2)); kamera.rotateZ(g * Math.sin(an * 49));
      return;
    }
    if (mod === 'fpv') {
      // Kamera drone'la aynı yöne bakar (drone da -Z'ye bakar): gövdenin dönüşünü olduğu gibi al.
      kamera.position.set(...salondaTut(H, [ucus.x, ucus.y + YER + 0.08, ucus.z]));
      kamera.up.set(0, 1, 0);
      kamera.quaternion.copy(o.drone.quaternion);
      return;
    }
    const s = Math.sin(o.kameraYon * RAD), c = Math.cos(o.kameraYon * RAD);
    if (mod === 'tepe') {
      kamera.position.set(...salondaTut(H, [ucus.x - s * 5, ucus.y + (H.kapali ? H.tavan - 0.4 : 16), ucus.z + c * 5]));
      kamera.up.set(0, 1, 0);
      kamera.lookAt(ucus.x + s * 4, ucus.y, ucus.z - c * 4);
      return;
    }
    const geri = H.kapali ? 3.2 : 4.5;
    kamera.position.set(...salondaTut(H, [ucus.x - s * geri, ucus.y + (H.kapali ? 1.4 : 2) + ucus.pitch * 0.02, ucus.z + c * geri]));
    const yatis = -ucus.roll * RAD * 0.35;
    kamera.up.set(Math.sin(yatis) * c, Math.cos(yatis), Math.sin(yatis) * s);
    kamera.lookAt(ucus.x + s * 3, ucus.y + 0.6, ucus.z - c * 3);
  }

  // Toplanabilir halkaları dönerken göster: alınanlar kaybolur. kimin: yalnızca o oyuncuya göre.
  function halkalariGoster(kimin, gecen){
    topMeshler.forEach((m, i) => {
      m.visible = kimin ? !kimin.toplama.alindi.has(i) : oyuncular.some(o => !o.toplama.alindi.has(i));
      m.rotation.y += gecen * 2.2;
    });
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
  // Kimse yokken (bilgisayarda telefon beklenirken) pistin tanıtım çekimi: kamera ağır ağır sağa sola süzülür.
  // Sağda katılma levhası durduğu için biraz sağa bakar: ilk kapı ekranın boş kalan solunda görünür.
  const sakin = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function kameraVitrin(kamera){
    const H = HARITALAR[haritaId];
    // Tanıtım planları olan haritada planlar ağır ağır, sırayla döner.
    if (H.tanitim && !sakin) return void planCek(kamera, H.tanitim, performance.now() / 2200 % H.tanitim.reduce((a, p) => a + p.sure, 0));
    const a = sakin ? 0 : Math.sin(performance.now() / 7000) * 0.35;
    kamera.position.set(...salondaTut(H, [Math.sin(a) * 9, 2.6, H.kapali ? 4 : 7]));
    kamera.up.set(0, 1, 0);
    kamera.lookAt(kamera.aspect > 1 ? 4.5 : 0, 2.4, -10);
  }

  // Tanıtım planlarının t. saniyesi: kamera planın başından sonuna süzülür, plan bitince öbürüne kesilir.
  // Planlar bittiyse false döner.
  function planCek(kamera, planlar, t){
    for (const {sure, bas, son} of planlar) {
      if (t >= sure) { t -= sure; continue; }
      const o = t / sure, u = o * (0.6 + 0.4 * o * (3 - 2 * o)), k = n => bas[n] + (son[n] - bas[n]) * u;
      kamera.position.set(k(0), k(1), k(2)); kamera.up.set(0, 1, 0); kamera.lookAt(k(3), k(4), k(5));
      return true;
    }
    return false;
  }
  // Harita açılınca bir kez oynar. ARM olunca hemen kesilir.
  let tanitimT = null;
  function tanitimAdim(gecen, ucuyor){
    const T = aktif().tanitim;
    if (tanitimT === null || !T || ucuyor) { tanitimT = null; return false; }
    tanitimT += Math.min(gecen, 0.1);
    oyuncular[0].drone.visible = true;
    if (planCek(kamera, T, tanitimT)) return true;
    tanitimT = null;
    return false;
  }

  // Bodycam görüntüsü yalnız tek drone'da (bölünmüş ekranda düz FPV). Parazit uzaklıkla artar, vuruşta görüntü kopar.
  const bodycam = bodycamKur(cizici);
  let bodycamHazir = 0, parazit = 0;
  const bodycamda = () => oyuncular.length === 1 && kameraMod() === 'bodycam' && tanitimT === null &&
    !(aktif().hedefli && oyuncular[0].yaris.bitti && !oyuncular[0].yaris.basarisiz);
  function bodycamCiz(gecen){
    const acik = bodycamda();
    if (!acik && bodycamHazir > 1) return;
    bodycamHazir++;                            // ilk iki karede kapalıyken de çiz: gölgelendirici uçarken derlenmesin
    const o = oyuncular[0], p = o?.patlama ?? null;
    parazit = !o ? 0 : 0.04 + Math.min(0.2, Math.max(0, Math.hypot(o.ucus.x, o.ucus.z) - 50) / 600) +
      (Math.sin(an * 1.7) * Math.sin(an * 0.61 + 2) > 0.72 ? 0.18 : 0) + (o.sarsinti || 0) * 0.35;
    if (p !== null) parazit = p < OYUN.KOPMA ? Math.min(1, 0.6 + p * 5) : p < OYUN.PATLAMA ? Math.max(0.1, 0.8 - (p - OYUN.KOPMA) * 5) : Math.max(parazit, 1 - (p - OYUN.PATLAMA) * 2.5);
    bodycam.ciz(gecen, sakin ? Math.min(parazit, p !== null && p < OYUN.KOPMA ? 0.8 : 0.1) : parazit, acik);
  }

  // liste: [{oyuncu, k}, ...]. k: drone komutu {arm, pitch, roll, gaz, yaw}.
  // gecen: son kareden beri geçen süre (sn).
  function kareCoklu(liste, gecen){
    netlikAyarla(gecen, liste.some(i => i.k?.arm));
    gecen = Math.min(Math.max(gecen, 0), 0.25);
    an += gecen;
    for (const {oyuncu, k} of liste) oyuncuAdim(oyuncu, k, gecen);
    kapilariBoya();
    if (manzara) manzara.guncelle(gecen);

    // Ses: en yüksek gazdaki açık motor duyulsun.
    const sesli = liste.filter(x => x.k.arm).sort((a, b) => b.k.gaz - a.k.gaz)[0];
    sesGuncelle(sesli ? sesli.k : {arm: false, gaz: 0}, sesli ? sesli.oyuncu.ucus.hiz : 0, liste.some(x => x.oyuncu.ucus.nitroAktif));
    halkalariGoster(null, gecen);

    // Güneş drone'ların tepesinde: gölge her birinin yerdeki konumunu gösterir.
    if (oyuncular.length) {
      let mx = 0, mz = 0, yay = 0;
      for (const {ucus} of oyuncular) { mx += ucus.x / oyuncular.length; mz += ucus.z / oyuncular.length; }
      for (const {ucus} of oyuncular) yay = Math.max(yay, Math.hypot(ucus.x - mx, ucus.z - mz));
      const kenar = Math.max(manzara ? 26 : 5, Math.ceil(yay + (manzara ? 20 : 4))), g = gunes.shadow.camera;
      if (g.right !== kenar) { g.left = g.bottom = -kenar; g.right = g.top = kenar; g.updateProjectionMatrix(); }
      if (manzara) {
        // Gölge alanı kameranın baktığı yöne kaydırılır ve doku adımına yuvarlanır (gölge titremesin).
        const adim = kenar * 2 / manzara.golge * 8, gy = oyuncular.length === 1 ? oyuncular[0].kameraYon * RAD : 0;
        const ax = Math.round((mx + (oyuncular.length === 1 ? Math.sin(gy) * 14 : 0)) / adim) * adim;
        const az = Math.round((mz - (oyuncular.length === 1 ? Math.cos(gy) * 14 : 0)) / adim) * adim;
        gunes.target.position.set(ax, 0, az);
        gunes.position.copy(manzara.gunesYon).multiplyScalar(80).add(gunes.target.position);
      } else {
        gunes.position.set(mx, 25, mz + 0.01);
        gunes.target.position.set(mx, 0, mz);
      }
    }

    if (bol && oyuncular.length > 1) return bolunmusCiz(gecen);
    for (const o of oyuncular) o.drone.visible = true;      // FPV yalnızca tek drone'da kendi gövdesini gizler
    if (oyuncular.length === 1 && tanitimAdim(gecen, liste.some(i => i.k?.arm))) { /* kamera tanıtım yolunda */ }
    else if (oyuncular.length === 1) kameraTek(oyuncular[0], gecen, kamera);
    else if (oyuncular.length > 1) kameraCoklu(gecen, kamera);
    else kameraVitrin(kamera);
    oranAyarla(kamera, ekranEn, ekranBoy, bodycamda());
    if (isleme) isleme.ciz(sahne, kamera, manzara);
    else cizici.render(sahne, kamera);
    bodycamCiz(gecen);
  }

  // Her oyuncu kendi bölmesinde, kendi drone'unun arkasından görür. Kapılar o oyuncuya
  // göre boyanır ve yalnızca onun oku görünür. 3 oyuncuda boş köşe bütün pisti gösterir.
  function bolunmusCiz(gecen){
    const kutular = bolmeDuzeni(oyuncular.length, ekranEn, ekranBoy);
    const oklar = oyuncular.map(o => o.ok.visible);
    // Her bölme: hazirla() sahneyi o oyuncuya göre ayarlar ve kamerasını döndürür.
    const isler = oyuncular.map((o, i) => ({r: kutular[i], hazirla: () => {
      oyuncular.forEach((x, j) => { x.ok.visible = j === i && oklar[j]; x.drone.visible = true; });
      kapilariBoya(o);
      halkalariGoster(o, 0);
      kameraTek(o, gecen, o.kamera);           // FPV'de kendi drone'unu gizler
      oranAyarla(o.kamera, kutular[i].en, kutular[i].boy);
      return o.kamera;
    }}));
    const topla = () => {
      oyuncular.forEach((x, j) => { x.ok.visible = oklar[j]; x.drone.visible = true; });
      halkalariGoster(null, 0);
    };
    if (oyuncular.length === 3) isler.push({r: kutular[3], hazirla: () => {   // boş köşe: herkesi gösteren ortak kamera
      topla();
      kapilariBoya();
      kameraCoklu(gecen, kamera);
      oranAyarla(kamera, kutular[3].en, kutular[3].boy);
      return kamera;
    }});
    cizici.setScissorTest(false);
    cizici.setClearColor(0x0b1118);
    if (isleme) { isleme.ciz(sahne, null, manzara, isler, cizici.getPixelRatio()); topla(); return; }
    cizici.clear();                          // aradaki boşluklar koyu çizgi olarak kalır
    cizici.setScissorTest(true);
    for (const {r, hazirla} of isler) {
      const kam = hazirla(), y = ekranBoy - r.y - r.boy;      // WebGL'de y aşağıdan sayılır
      cizici.setViewport(r.x, y, r.en, r.boy);
      cizici.setScissor(r.x, y, r.en, r.boy);
      cizici.render(sahne, kam);
    }
    topla();
    cizici.setScissorTest(false);
    cizici.setViewport(0, 0, ekranEn, ekranBoy);
  }

  // Manzara ağır gelirse çözünürlüğü kademe kademe düşür: kumanda gecikmesin.
  // Yine de yetişmiyorsa düşük kaliteye in: çok yavaş çizim sensörü geciktirir, failsafe motoru keser.
  // Yalnızca motorlar kapalıyken (geçiş ekranı kısa süre dondurur) ve kullanıcı kaliteyi eliyle seçmediyse.
  function netlikAyarla(gecen, ucuyor){
    if (!manzara || gecen <= 0) return;
    if (++kareNo > 2 && gecen > 0.12) { agir++; agirSure += Math.min(gecen, 1); } else agir = agirSure = 0;      // ilk kareler: derleme
    const bitik = netlik <= 0.5 && yavas > 1.5;
    if (!ucuyor && !kaliteElle && (bitik || agir >= 3 && agirSure > 0.8)) { kaliteDegis('dusuk'); olay('yavas', {}); return; }
    if (gecen > 0.2 || bitik) return;                                         // 0,2 sn üstü: sekme değişti vb.
    yavas = Math.max(0, yavas + (gecen > 0.030 ? gecen : -gecen * 2));        // 33 kare/sn altı sürerse
    if (yavas > 1.5 && netlik > 0.5) { yavas = 0; netlik = Math.max(0.5, netlik * 0.8); grafikAyarla(false); }
  }

  function kaliteDegis(yeni){
    if (!['dusuk', 'orta', 'yuksek'].includes(yeni) || yeni === kalite) return;
    kalite = yeni; dusuk = kalite === 'dusuk';
    if (MANZARALAR[haritaId]) haritaKur(true);
    grafikAyarla();
  }

  // Tek drone için eski kullanım: kare(k, gecen).
  function kare(k, gecen){ kareCoklu(oyuncular[0] ? [{oyuncu: oyuncular[0], k}] : [], gecen); }

  if (yalniz) oyuncuEkle();
  haritaKur();
  grafikAyarla();
  return {
    kare, kareCoklu, bastan, sesAc,
    // Haritanın tanıtım çekimini başlatır (yoksa ya da kullanıcı az hareket istiyorsa bir şey yapmaz).
    tanitimBaslat() { if (yalniz && !sakin) tanitimT = 0; }, get tanitimda() { return tanitimT !== null && !!aktif().tanitim; },
    oyuncuEkle, oyuncuCikar, rakipEkle, rakipGuncelle, rakipCikar,
    get oyuncular() { return oyuncular.slice(); },
    get ucus() { return oyuncular[0]?.ucus; }, get yaris() { return oyuncular[0]?.yaris; }, get enIyi() { return enIyi; },
    get liste() { return liste.slice(); }, get hayalet() { return !!hayalet; },
    get geriSayim() { return oyuncular[0]?.geriSayim ?? 0; },
    get kamera() { return kameraMod(); }, kameraSec,
    // Bodycam yazıları (kroki.js osdYaz): sıradaki hedefin uzaklığı ve burnun ona göre açısı. Bodycam kapalıysa null.
    get osd() {
      if (!bodycamda()) return null;
      const {ucus, yaris, patlama} = oyuncular[0], h = yaris.bitti ? null : aktif().kapilar[yaris.gecilen];
      return {koptu: patlama !== null && patlama < OYUN.KOPMA, izleme: patlama !== null && patlama < OYUN.PATLAMA, parazit, sure: an, hedefli: !!aktif().hedefli, uzak: h ? Math.hypot(h.x - ucus.x, h.y - ucus.y, h.z - ucus.z) : null,
              aci: h ? ((Math.atan2(h.x - ucus.x, -(h.z - ucus.z)) / RAD - ucus.yon + 540) % 360 + 360) % 360 - 180 : 0};
    },
    // Oyun ayarları: {geriSayim, hayalet, ruzgar (0-2), gercek, kamera ('takip'|'fpv'|'bodycam'|'tepe'), iz}.
    // Fizik ayarları (rüzgâr, gerçek itki) bir sonraki turda geçerli olsun diye yalnızca motor kapalıyken uygulanır.
    ayarla(yeni) {
      Object.assign(oyun, Object.fromEntries(Object.entries(yeni).filter(([k, v]) => k in oyun && v !== undefined)));
      if (!KAMERALAR.includes(oyun.kamera)) oyun.kamera = 'takip';
      for (const o of oyuncular) { o.ucus.gercek = !!oyun.gercek; o.ucus.ruzgarKat = oyun.ruzgar; }
    },
    // Drone çeşidi ve rengi (tek oyuncuda 0. oyuncu). Yalnızca motorlar kapalıyken.
    droneDegis(secim, o = oyuncular[0]) { if (o) droneDegis(o, secim); },
    kameraDegis() {
      kameraSec(KAMERALAR[(KAMERALAR.indexOf(kameraMod()) + 1) % KAMERALAR.length]);
      return kameraMod();
    },
    get harita() { return haritaId; }, get ses() { return !!ses; }, get kalite() { return kalite; },
    haritaSec(id) { if (HARITALAR[id] && id !== haritaId) { haritaId = id; haritaKur(); grafikAyarla(); } },
    // 'dusuk', 'orta' ya da 'yuksek'. Uçarken de değişebilir: yarış sürer, yalnızca görüntü yenilenir.
    kaliteSec(yeni) { kaliteElle = true; kaliteDegis(yeni); },
    // Bölünmüş ekran (çok oyuncuda her oyuncuya ayrı görüntü).
    bolunmus(acik) { bol = !!acik; },
    get bol() { return bol; },
    bolmeler() { return bol && oyuncular.length > 1 ? bolmeDuzeni(oyuncular.length, ekranEn, ekranBoy) : null; },
  };
}
