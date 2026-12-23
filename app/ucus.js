// Pistin çizimsiz kısmı: haritalar, drone'un hareketi, engeller, kapılar, sayaç ve süre.
// Birimler metre, saniye, derece. Yer y = 0. Başlangıçta burun -z yönüne bakar.
// Açı kontrolü için önce pid.js yüklenmeli (DonenEksen).

const UCUS = {
  YERCEKIMI: 9.8,
  SURTUNME: 0.9,       // 1/sn. Hava direnci. Büyürse drone yavaşlar, kontrol kolaylaşır.
  TIRMANMA: 4,         // m/sn. %100 gazda tırmanma, %0 gazda alçalma hızı.
  DIKEY_SURE: 0.35,    // sn. Dikey hızın gaza uyma yavaşlığı.
  ASILI: 2.5,          // %50 gaza bu kadar yakınken yükseklik sabit kalır.
  YARICAP: 0.5,        // m. Çarpışma için drone'un kaba boyu.
  TAVAN: 12, SINIR: 60,
};
const RAD = Math.PI / 180;
// Tarayıcıda pid.js önceden yüklenir; Node'daki testlerde burada alınır.
const PidEksen = typeof DonenEksen !== 'undefined' ? DonenEksen : require('./pid.js').DonenEksen;
const KAPI_EN = 3.4, KAPI_BOY = 2.8;     // varsayılan açıklık

// --- Oyun kuralları (eğlence katmanı) ---
const OYUN = {
  NITRO_HARCA: 35,      // %/sn. Nitro basılıyken bu kadar azalır (yaklaşık 3 sn yeter).
  NITRO_DOLUM: 10,      // %/sn. Basılı değilken bu kadar dolar.
  NITRO_KILIT: 20,      // %. Nitro bitince bu kadar dolana kadar yeniden basılamaz (art arda basma hilesi olmasın).
  NITRO_GUC: 0.9,       // Eğimden gelen ivme nitroda (1 + bu kadar × profil gücü) katına çıkar.
  HASSAS: 0.4,          // Kapının ortasına bu orandan yakın geçersen "hassas geçiş" (0 = tam orta, 1 = kenar).
  HASSAS_BONUS: 0.3,    // sn. Hassas geçişin süre bonusu.
  CARPMA_CEZA: 0.5,     // sn. Her çarpmanın süre cezası.
  TOPLA_YARICAP: 1.8,   // m. Toplanabilire bu kadar yaklaşınca alınır.
  TURBO_NITRO: 60,      // %. Turbo halkası nitroyu bu kadar doldurur.
  ZAMAN_BONUS: 3,       // sn. Zaman halkası: zamana karşı turlarda kalan süreye eklenir.
  ZAMAN_BONUS_YARIS: 0.5,   // sn. Öbür turlarda son süreden düşer.
  // Hedefli görev (tank): vurunca drone da gider, sıradaki drone kalkış noktasının üstünden sürer.
  VURUS_PAY: 0.3,       // m. Tankın kutusuna drone yarıçapı + bu kadar yaklaşmak isabettir (çarpma sayılmadan önce).
  KOPMA: 0.35,          // sn. Vuruş anında görüntü kopar.
  PATLAMA: 2.4,         // sn. Kopmadan bu ana kadar ikinci kamera patlamayı dışarıdan gösterir.
  YENIDEN: 3.8,         // sn. Vuruştan yeni drone'un serbest kalmasına kadar (saat bu arada durur).
  YENIDEN_Y: 6,         // m. Yeni drone'un başladığı yükseklik.
};

// Drone çeşitleri: yalnızca sayı farkı. Fizik aynı, katsayılar değişir.
//   tirmanma: m/sn en yüksek tırmanma    dikeySure: sn, dikey hızın gaza uyma yavaşlığı
//   aci: eğim çarpanı (1,15 = aynı eğimde daha çok yatar)   tepki: açı kontrolünün gücü
//   surtunme: hava direnci   nitro: nitro gücü çarpanı   olcek: çizimdeki büyüklük
const PROFILLER = {
  tracker: {ad: {tr: 'Tracker HD', en: 'Tracker HD'}, aciklama: {tr: 'Orijinal drone: dengeli', en: 'The original drone: balanced'},
            tirmanma: 4, dikeySure: 0.35, aci: 1, tepki: 1, surtunme: 0.9, nitro: 1, olcek: 1},
  yaris: {ad: {tr: 'Yarış', en: 'Racer'}, aciklama: {tr: 'Hızlı ve çevik ama titrek', en: 'Fast and agile, but twitchy'},
          tirmanma: 5.5, dikeySure: 0.22, aci: 1.15, tepki: 1.2, surtunme: 0.75, nitro: 1.3, olcek: 0.85},
  kamera: {ad: {tr: 'Kamera', en: 'Camera'}, aciklama: {tr: 'Yavaş ve çok kararlı: acemiye uygun', en: 'Slow and very stable: good for beginners'},
           tirmanma: 3.2, dikeySure: 0.5, aci: 0.8, tepki: 0.85, surtunme: 1.1, nitro: 0.8, olcek: 1},
  kargo: {ad: {tr: 'Kargo', en: 'Cargo'}, aciklama: {tr: 'Ağır: geç kalkar, geç durur', en: 'Heavy: slow to start, slow to stop'},
          tirmanma: 2.8, dikeySure: 0.65, aci: 0.75, tepki: 0.75, surtunme: 1.0, nitro: 0.6, olcek: 1.25},
};

// Tohumlu rastgele sayı (mulberry32): aynı tohum her cihazda aynı diziyi verir.
function rastgele(tohum) {
  let a = tohum >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Kıvrılan bir kapı yolu üretir. Her kapı öncekinden `aralik` metre ileride, yön en çok
// `donus` derece değişir. Merkezden çok uzaklaşırsa yol merkeze doğru kıvrılır ki alanda kalsın.
function yolUret(tohum, n, {aralik = 12, donus = 40, yMin = 2, yMax = 3.6, merkezden = 70, ilkAralik = 10, aralikArtis = 0} = {}) {
  const r = rastgele(tohum), kapilar = [];
  let x = 0, z = 0, yon = 0, y = (yMin + yMax) / 2;
  const yuvarla = v => Math.round(v * 10) / 10;
  for (let i = 0; i < n; i++) {
    if (Math.hypot(x, z) > merkezden) {
      const merkez = Math.atan2(-x, z) / RAD;             // merkeze doğru yön
      const fark = ((merkez - yon + 540) % 360 + 360) % 360 - 180;
      yon += Math.max(-donus, Math.min(donus, fark));
    } else yon += (r() * 2 - 1) * donus;
    yon = ((yon % 360) + 360) % 360;
    const adim = i === 0 ? ilkAralik : aralik + aralikArtis * i;
    x += Math.sin(yon * RAD) * adim; z -= Math.cos(yon * RAD) * adim;
    y = Math.max(yMin, Math.min(yMax, y + (r() - 0.5) * 1.4));
    kapilar.push({x: yuvarla(x), y: yuvarla(y), z: yuvarla(z), yon: Math.round(yon)});
  }
  return kapilar;
}

// Her iki kapının arasına (düz çizginin ortasına) sırayla turbo ve zaman halkası koyar.
function araToplanabilir(kapilar) {
  const liste = [];
  for (let i = 0; i + 1 < kapilar.length; i++) {
    const a = kapilar[i], b = kapilar[i + 1];
    liste.push({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, tur: i % 2 ? 'zaman' : 'turbo'});
  }
  return liste;
}

// Bir noktanın (x, z) kapı yolu çizgilerine uzaklığı (başlangıç noktası dahil).
function yolaUzaklik(kapilar, x, z) {
  let en = Infinity, p = {x: 0, z: 0};
  for (const k of kapilar) {
    const dx = k.x - p.x, dz = k.z - p.z, uz = dx * dx + dz * dz;
    const o = uz ? Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / uz)) : 0;
    en = Math.min(en, Math.hypot(x - (p.x + dx * o), z - (p.z + dz * o)));
    p = k;
  }
  return en;
}

// Tema: gökyüzü (üst, ufuk), sis, zemin, ışıklar. Her harita bir tema adı seçer.
const TEMALAR = {
  gun:       {gok: [0x3f7fc4, 0xcfe3f2], sis: [0xcfe3f2, 60, 200], zemin: 0x4f7a4a, hemi: [0xe6f2ff, 0x4a5a40, 1.8], gunes: [0xffffff, 2], kapiIsik: 1},
  gunbatimi: {gok: [0x343a78, 0xf0a060], sis: [0xe3a070, 50, 190], zemin: 0x5d6b3c, hemi: [0xffd7b0, 0x4a4030, 1.3], gunes: [0xffa860, 1.6], kapiIsik: 1.4},
  gece:      {gok: [0x02050d, 0x15233f], sis: [0x0a1020, 25, 110], zemin: 0x1f2d20, hemi: [0x8aa0d8, 0x101810, 0.45], gunes: [0x9db4ff, 0.3], kapiIsik: 3, yildiz: true},
  orman:     {gok: [0x4a7d9c, 0xbcd6c6], sis: [0xb4d0bd, 30, 120], zemin: 0x2f5c2f, hemi: [0xe0f0e0, 0x35502f, 1.6], gunes: [0xfff2d0, 1.7], kapiIsik: 1.2},
  kanyon:    {gok: [0x2c6fa8, 0xf2dcb8], sis: [0xf0d6b0, 60, 220], zemin: 0xb5835a, hemi: [0xfff0d8, 0x7a5638, 1.7], gunes: [0xfff0c8, 2.1], kapiIsik: 1.2},
  karaorman: {gok: [0x5b86a8, 0xc6d6cf], sis: [0x9fb8ae, 25, 170], zemin: 0x26402a, hemi: [0xdcebe6, 0x22331f, 1.4], gunes: [0xfff0cc, 1.7], kapiIsik: 1.4},
  poligon:   {gok: [0x5d7386, 0xc9c2ae], sis: [0xbdb8a6, 40, 210], zemin: 0x6b6644, hemi: [0xdfe3e0, 0x4a4430, 1.5], gunes: [0xffe6c0, 1.6], kapiIsik: 1.4},
  salon:     {gok: [0x2b2723, 0x2b2723], sis: [0x2b2723, 20, 60], zemin: 0x8a7a66, hemi: [0xe6f2ff, 0x4a5a40, 1.3], gunes: [0xffffff, 2], kapiIsik: 1},
};

// Kapılar: yon = geçiş yönü (0 = ileri (-z), 90 = sağ (+x)), y = açıklığın ortası.
// Engeller: kutu. x, z ortası; en (x boyu), derin (z boyu), boy (yükseklik), y = alt yüzü.
// alan: uçulabilen bölge. kapali: duvarları çizilir.
// zaman: zamana karşı yarış. Süre ilk kapıda başlar, her kapı süre ekler, biterse tur biter.
const HARITALAR = {
  egitim: {
    ad: {tr: 'Eğitim', en: 'Training'},
    aciklama: {tr: 'Geniş ve alçak kapılar, yumuşak dönüşler', en: 'Wide, low gates and gentle turns'},
    tavan: 12, alan: {xMin: -60, xMax: 60, zMin: -60, zMax: 60},
    kapilar: [
      {x: 0,  y: 2.2, z: -12, yon: 0,   en: 6, boy: 4},
      {x: 0,  y: 2.2, z: -26, yon: 0,   en: 6, boy: 4},
      {x: 8,  y: 2.5, z: -38, yon: 45,  en: 6, boy: 4},
      {x: 22, y: 2.5, z: -42, yon: 90,  en: 6, boy: 4},
    ],
    engeller: [],
  },
  yaris: {
    ad: {tr: 'Kapı yarışı', en: 'Gate race'},
    aciklama: {tr: '8 kapılık açık hava turu', en: '8-gate outdoor lap'},
    tavan: 12, alan: {xMin: -60, xMax: 60, zMin: -60, zMax: 60},
    kapilar: [
      {x: 0,  y: 2,   z: -10, yon: 0},
      {x: 0,  y: 2.4, z: -22, yon: 0},
      {x: 8,  y: 2.8, z: -33, yon: 50},
      {x: 20, y: 2.8, z: -36, yon: 95},
      {x: 31, y: 3.4, z: -27, yon: 155},
      {x: 32, y: 2.6, z: -12, yon: 180},
      {x: 25, y: 2.2, z: 2,   yon: 220},
      {x: 11, y: 2,   z: 8,   yon: 265},
    ],
    engeller: [],
  },
  kapali: {
    ad: {tr: 'Kapalı salon', en: 'Indoor hall'},
    aciklama: {tr: 'Dar kapılar, duvar ve direkler; çarpınca durursun', en: 'Narrow gates, walls and pillars; crashing stops you'},
    tavan: 5, kapali: true, alan: {xMin: -9, xMax: 9, zMin: -36, zMax: 4},
    kapilar: [
      {x: 4.5,  y: 1.6, z: -6,  yon: 0,   en: 2.8, boy: 2.2},
      {x: 4.5,  y: 2.4, z: -16, yon: 0,   en: 2.8, boy: 2.2},
      {x: 4.5,  y: 1.6, z: -25, yon: 0,   en: 2.8, boy: 2.2},
      {x: 0,    y: 2.2, z: -32, yon: 270, en: 2.8, boy: 2.2},
      {x: -4.5, y: 2,   z: -22, yon: 180, en: 2.8, boy: 2.2},
      {x: -4.5, y: 1.6, z: -10, yon: 180, en: 2.8, boy: 2.2},
    ],
    engeller: [
      {x: 0,    z: -17,  en: 0.4, derin: 22, y: 0, boy: 5},     // ortadaki ayırıcı duvar
      {x: 7.6,  z: -11,  en: 1,   derin: 1,  y: 0, boy: 5},     // direkler
      {x: 1.6,  z: -20.5, en: 1,  derin: 1,  y: 0, boy: 5},
      {x: -7.6, z: -16,  en: 1,   derin: 1,  y: 0, boy: 5},
      {x: -1.6, z: -27,  en: 1,   derin: 1,  y: 0, boy: 5},
      {x: 4.5,  z: -20.5, en: 4,  derin: 0.4, y: 3.4, boy: 1.6}, // tavandan sarkan kiriş: altından geç
    ],
  },
  zaman: {
    ad: {tr: 'Zamana karşı', en: 'Time attack'},
    aciklama: {tr: '15 sn ile başla, her kapı +8 sn. Süre biterse tur biter', en: 'Start with 15 s, each gate +8 s. Run out and the lap ends'},
    tavan: 12, alan: {xMin: -40, xMax: 40, zMin: -110, zMax: 20},
    zaman: {baslangic: 15, kapiBasina: 8},   // otomatik pilotla seçildi, gerçek oyunla ayarlanacak
    kapilar: [
      {x: 0,  y: 2,   z: -10, yon: 0},
      {x: 6,  y: 2.5, z: -22, yon: 25},
      {x: -4, y: 3,   z: -34, yon: 335},
      {x: 6,  y: 2.5, z: -46, yon: 25},
      {x: -4, y: 2,   z: -58, yon: 335},
      {x: 6,  y: 3.5, z: -70, yon: 25},
      {x: -4, y: 2.5, z: -82, yon: 335},
      {x: 2,  y: 2,   z: -94, yon: 0},
    ],
    engeller: [],
  },
};
HARITALAR.yaris.toplanabilir = araToplanabilir(HARITALAR.yaris.kapilar);
HARITALAR.zaman.toplanabilir = araToplanabilir(HARITALAR.zaman.kapilar);

// --- Üretilen haritalar. Hepsi tohumlu: her cihazda aynı çıkar. ---

// Tank görevi: terk edilmiş atış alanında eski tanklar. Kapı yerine hedef vardır ('hedef: true'; en = x boyu,
// derin = z boyu). Sıradaki hedefe dalınır; geri kalan her kural (süre, sıra, rekor, uzaktan yarış) kapılarla aynı.
HARITALAR.tank = (() => {
  const engeller = [], r = rastgele(77), yuv = v => Math.round(v * 10) / 10;
  const kapilar = [[0, -45, 90], [32, -68, 0], [-36, -76, 90], [48, -104, 90], [-16, -112, 0], [8, -138, 90]].map(([x, z, yon]) =>
    ({x, y: 1.3, z, yon, hedef: true, en: yon === 90 ? 6.4 : 3.4, derin: yon === 90 ? 3.4 : 6.4, boy: 2.6}));
  // Tanklar katıdır: sırası gelmemiş tanka ya da enkaza değen çarpar.
  for (const k of kapilar) engeller.push({x: k.x, z: k.z, en: k.en, derin: k.derin, y: 0, boy: 2.6, gorsel: 'tank'});
  const koy = (gorsel, x, z, en, derin, boy, y = 0) => engeller.push({x: yuv(x), z: yuv(z), en: yuv(en), derin: yuv(derin), y, boy, gorsel});
  // Çatısız yıkık bina: dört duvar, güneyinde ve doğusunda gedik. Duvar boyları farklı.
  const yikik = (x, z, en, derin) => {
    const b = () => yuv(2.5 + r() * 3.5), K = 0.6;
    koy('yikik', x, z - derin / 2, en, K, b()); koy('yikik', x - en / 2, z, K, derin, b());
    koy('yikik', x - en * 0.32, z + derin / 2, en * 0.36, K, b()); koy('yikik', x + en * 0.36, z + derin / 2, en * 0.28, K, b());
    koy('yikik', x + en / 2, z - derin * 0.3, K, derin * 0.4, b());
  };
  yikik(-37, -92, 14, 10); yikik(54, -90, 12, 12); yikik(20, -98, 11, 9); yikik(-40, -48, 10, 12); yikik(-32, -126, 13, 10); yikik(30, -134, 14, 11);
  for (const [x, z, d] of [[9, -56, 0], [12, -56, 0], [-24, -70, 1], [-24, -67, 1], [40, -112, 0], [-9, -122, 1], [18, -146, 1]]) koy('konteyner', x, z, d ? 2.5 : 6, d ? 6 : 2.5, 2.6);
  koy('konteyner', 9.5, -56, 6, 2.5, 2.6, 2.6);
  for (const [x, z, d] of [[-7, -38, 0], [-3.6, -38, 0], [5, -38, 0], [25, -62, 1], [25, -58.6, 1], [38, -76, 0], [-30, -84, 0], [43, -96, 0], [46.4, -96, 0], [-22, -106, 1], [-10, -104, 0], [2, -131, 0], [5.4, -131, 0], [15, -138, 1]])
    koy('beton', x, z, d ? 0.7 : 3, d ? 3 : 0.7, 1);
  for (let d = 0; d < 600 && engeller.length < 118; d++) {
    const x = (r() * 2 - 1) * 84, z = 18 - r() * 186;
    if (Math.hypot(x, z) < 12 || kapilar.some(k => Math.hypot(k.x - x, k.z - z) < 11 || yolaUzaklik([k], x, z) < 5)) continue;
    if (engeller.some(e => Math.abs(e.x - x) < e.en / 2 + 3 && Math.abs(e.z - z) < e.derin / 2 + 3)) continue;
    koy('agac', x, z, 0.8, 0.8, 9);
  }
  return {
    ad: {tr: 'Tank avı', en: 'Tank hunt'},
    aciklama: {tr: 'Bodycam FPV: süre bitmeden 6 hedef tanka dal', en: 'Bodycam FPV: dive into 6 target tanks before time runs out'},
    tema: 'poligon', tavan: 40, alan: {xMin: -90, xMax: 90, zMin: -175, zMax: 25},
    zaman: {baslangic: 45, kapiBasina: 25}, hedefli: true, kamera: 'bodycam',   // hedefli: saat BAŞLA ile işler; kamera: bu haritanın varsayılanı
    kapilar, engeller, toplanabilir: [{x: 16, y: 6, z: -34, tur: 'turbo'}, {x: -18, y: 6, z: -38, tur: 'turbo'}, {x: 10, y: 7, z: -84, tur: 'turbo'}],
  };
})();

HARITALAR.gece = (() => {
  const kapilar = yolUret(7, 10, {aralik: 13, donus: 40, merkezden: 55, yMin: 2, yMax: 3.4});
  // Binalar yolun en az 8 m uzağında, tavandan yüksek (üstünden geçilemez).
  const r = rastgele(41), engeller = [];
  for (let bx = -98; bx <= 118; bx += 24) for (let bz = -136; bz <= 80; bz += 24) {
    const en = 13 + Math.round(r() * 3), derin = 13 + Math.round(r() * 3), boy = 20 + Math.round(r() * r() * 50);
    let bos = Math.hypot(Math.max(Math.abs(bx) - en / 2, 0), Math.max(Math.abs(bz) - derin / 2, 0)) > 12;     // kalkış alanı açık
    for (let i = -1; i <= 1 && bos; i += 0.5) for (let j = -1; j <= 1 && bos; j += 0.5)
      bos = yolaUzaklik(kapilar, bx + i * en / 2, bz + j * derin / 2) > 8;
    if (bos) engeller.push({x: bx, z: bz, en, derin, y: 0, boy, gorsel: 'bina'});
  }
  return {
    ad: {tr: 'Gece turu', en: 'Night run'},
    aciklama: {tr: 'Yağmur sonrası neon şehir; ışıklı kapılar', en: 'Neon city after the rain; glowing gates'},
    tema: 'gece', tavan: 12, alan: {xMin: -120, xMax: 120, zMin: -120, zMax: 120},
    kapilar, engeller, toplanabilir: araToplanabilir(kapilar),
  };
})();

// Orman: ağaçlar yolu daraltır. Rastgele ağaçlar yoldan en az 4,5 m, slalom ağaçları 2 m uzakta
// (drone çarpışması 0,9 m: dümdüz giden çarpmaz, ama sağa sola kıvrılmak daha iyi).
HARITALAR.orman = (() => {
  const kapilar = yolUret(21, 12, {aralik: 12, donus: 35, merkezden: 32, yMin: 2, yMax: 3.4});
  const r = rastgele(99), engeller = [];
  const yuv = v => Math.round(v * 10) / 10;
  const agac = (x, z) => engeller.push({x: yuv(x), z: yuv(z), en: 0.8, derin: 0.8, y: 0, boy: 9, gorsel: 'agac'});
  let p = {x: 0, z: 0}, taraf = 1;
  for (const k of kapilar) {
    const dx = k.x - p.x, dz = k.z - p.z, u = Math.hypot(dx, dz), nx = -dz / u, nz = dx / u;
    for (const oran of [1 / 3, 2 / 3]) {
      agac(p.x + dx * oran + nx * 2 * taraf, p.z + dz * oran + nz * 2 * taraf);
      taraf = -taraf;
    }
    p = k;
  }
  for (let deneme = 0; deneme < 500 && engeller.length < 90; deneme++) {
    const x = (r() * 2 - 1) * 54, z = (r() * 2 - 1) * 54;
    if (Math.hypot(x, z) < 7 || yolaUzaklik(kapilar, x, z) < 4.5) continue;
    if (engeller.some(e => Math.hypot(e.x - x, e.z - z) < 3)) continue;
    agac(x, z);
  }
  return {
    ad: {tr: 'Orman', en: 'Forest'},
    aciklama: {tr: 'Ağaçların arasında slalom', en: 'Slalom between the trees'},
    tema: 'orman', tavan: 14, alan: {xMin: -60, xMax: 60, zMin: -60, zMax: 60},
    kapilar, engeller, toplanabilir: araToplanabilir(kapilar),
  };
})();

// Şehir: sokaklar 20 m genişlikte, binalar 18 m'den yüksek (tavan 16: üstünden geçilemez).
// Köşelerde kapı kavşağın ortasında.
HARITALAR.sehir = (() => {
  const r = rastgele(5), engeller = [];
  for (const bx of [-20, 20, 60, 100]) for (const bz of [20, -20, -60, -100, -140])
    engeller.push({x: bx, z: bz, en: 20, derin: 20, y: 0, boy: Math.round(18 + r() * 14), gorsel: 'bina'});
  // Pistin geçtiği sokaklarda ağaçlar ve park etmiş arabalar (kapı yolunun en az 4,7 m uzağında), solda park.
  const r2 = rastgele(6), yuv = v => Math.round(v * 10) / 10;
  const agac = (x, z) => engeller.push({x: yuv(x), z: yuv(z), en: 1.6, derin: 1.6, y: 0, boy: 6, gorsel: 'agac'});
  for (const b of engeller.slice()) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const sx = b.x + nx * 20, sz = b.z + nz * 20;                    // baktığı sokağın ortası
    if (nx ? sx !== 0 && sx !== 40 : sz !== -40 && sz !== -80) continue;
    for (const u of [-6.5, 6.5]) if (r2() < 0.8) agac(b.x + nx * 12.2 + nz * u, b.z + nz * 12.2 + nx * u);
    if (r2() < 0.65) {
      const u = r2() * 4 - 2;
      engeller.push({x: yuv(b.x + nx * 14.3 + nz * u), z: yuv(b.z + nz * 14.3 + nx * u), en: nx ? 1.8 : 4.4, derin: nx ? 4.4 : 1.8, y: 0, boy: 1.4, gorsel: 'araba'});
    }
  }
  for (let z = -140; z <= 24; z += 13) { agac(-38 - r2() * 3, z + r2() * 4); agac(-56 - r2() * 3, z + r2() * 4); }
  const g = (x, z, yon) => ({x, y: 3, z, yon, en: 5, boy: 3.2});
  return {
    ad: {tr: 'Şehir', en: 'City'},
    aciklama: {tr: 'Binaların arasında sokak sokak, dik dönüşler', en: 'Street by street between buildings, sharp turns'},
    tema: 'gunbatimi', tavan: 16, alan: {xMin: -60, xMax: 110, zMin: -150, zMax: 30},
    kapilar: [g(0, -14, 0), g(0, -28, 0), g(0, -40, 0), g(14, -40, 90), g(28, -40, 90), g(40, -40, 90),
              g(40, -54, 0), g(40, -68, 0), g(40, -80, 0), g(26, -80, 270), g(12, -80, 270), g(0, -80, 270),
              g(0, -94, 0), g(0, -108, 0), g(0, -120, 0)],
    engeller,
  };
})();

// Kanyon: iki yan duvar ve içeri uzanan kayalar, yol S çizerek kıvrılır. Yandan rüzgâr eser.
HARITALAR.kanyon = (() => {
  const kaya = (x, z, en, derin) => ({x, z, en, derin, y: 0, boy: 14, gorsel: 'kaya'});
  const g = (x, z) => ({x, y: 3, z, yon: 0, en: 5, boy: 4});
  const kapilar = [g(0, -12), g(0, -24), g(5.5, -39), g(2, -52), g(-2, -62), g(-5.5, -75), g(-5.5, -90), g(5.5, -111), g(0, -126), g(0, -138)];
  return {
    ad: {tr: 'Kanyon', en: 'Canyon'},
    aciklama: {tr: 'Dar vadi, kayalar ve yandan rüzgâr', en: 'Narrow gorge, rocks and a crosswind'},
    tema: 'kanyon', tavan: 14, alan: {xMin: -40, xMax: 40, zMin: -150, zMax: 12},
    ruzgar: 1, ruzgarYon: 90,
    kapilar, toplanabilir: araToplanabilir(kapilar),
    engeller: [kaya(-12, -69, 2, 162), kaya(12, -69, 2, 162),
               kaya(-6, -39, 12, 18), kaya(6, -75, 12, 18), kaya(-6, -111, 12, 18)],
  };
})();

// Kara Orman: haritaların en büyüğü. Sık ladin ormanından dereye, oradan dar boğaza ve vadinin
// sonundaki dev şelaleye giden yolculuk. Vadinin biçimi (duvarlar, dere, şelaleler) burada bir kez
// tanımlanır; hem çarpışma kutuları hem görüntü (manzara_selale.js) aynı sayılardan üretilir.
HARITALAR.selale = (() => {
  const r = rastgele(41), yuv = v => Math.round(v * 10) / 10;
  // [z, değer] noktalarından yumuşak geçen eğri (z küçüldükçe vadinin içine gidilir).
  const egri = n => z => {
    if (z >= n[0][0]) return n[0][1];
    for (let i = 1; i < n.length; i++) if (z >= n[i][0]) {
      const o = (n[i - 1][0] - z) / (n[i - 1][0] - n[i][0]);
      return n[i - 1][1] + (n[i][1] - n[i - 1][1]) * o * o * (3 - 2 * o);
    }
    return n[n.length - 1][1];
  };
  const BAS = 52, SON = -558, UC0 = 14, UC1 = -520;          // vadinin iki ucu yuvarlak kapanır
  const solD = egri([[0, -52], [-60, -56], [-110, -50], [-150, -36], [-190, -30], [-222, -12], [-250, -9], [-282, -16], [-312, -25], [-342, -50], [-420, -54], [-470, -45], [-520, -44]]);
  const sagD = egri([[0, 52], [-60, 54], [-110, 46], [-150, 36], [-190, 22], [-222, 16], [-250, 18], [-282, 11], [-312, 12], [-342, 40], [-420, 50], [-470, 45], [-520, 42]]);
  const uc = z => z > UC0 ? Math.sqrt(Math.max(0, 1 - ((z - UC0) / (BAS - UC0)) ** 2)) : z < UC1 ? Math.sqrt(Math.max(0, 1 - ((UC1 - z) / (UC1 - SON)) ** 2)) : 1;
  const duvar = (d0, d1) => z => { const a = d0(z), o = (a + d1(z)) / 2; return o + (a - o) * uc(z); };
  const sol = duvar(solD, sagD), sag = duvar(sagD, solD);
  const nehir = egri([[60, 31], [0, 29], [-60, 30], [-112, 17], [-150, 1], [-195, -6], [-240, 5], [-280, 0], [-312, -7], [-362, 11], [-420, 17], [-470, 5], [-520, -1]]);
  const nehirEn = egri([[0, 3.6], [-110, 4], [-150, 6.5], [-195, 4.6], [-280, 4.8], [-362, 7], [-430, 5], [-490, 8], [-522, 22], [-550, 24]]);
  // Kaya duvarların yüksekliği: orman bölümünde yamaç, boğazda ve sonda uçurum. Sağ taraf sonda alçak: güneş şelaleye oradan vurur.
  const tepeSol = egri([[0, 22], [-64, 22], [-120, 25], [-152, 29], [-222, 44], [-262, 47], [-312, 40], [-372, 25], [-440, 33], [-500, 46], [-545, 56]]);
  const tepeSag = egri([[0, 22], [-120, 24], [-226, 43], [-262, 42], [-312, 32], [-372, 25], [-440, 24], [-505, 22], [-538, 25], [-551, 46], [-557, 56]]);
  // Yan derecikler: şelalenin dibinden ana dereye.
  const dereler = [[[-53, -64], [-40, -60], [-24, -65], [-6, -61], [12, -66], [28, -62]], [[-34, -152], [-24, -150], [-12, -153], [-2, -152]], [[44, -374], [32, -372], [20, -375], [12, -376]], [[-50, -440], [-38, -436], [-22, -441], [-4, -436], [14, -438]],
    [[15, -228], [9, -229], [3, -227]], [[-12, -266], [-6, -265], [1, -266]], [[13, -249], [5, -248]], [[-5, -249], [2, -248]]]
    .map((n, i) => ({n, en: [1.3, 3, 3.6, 1.6, 1.5, 1.9, 2.4, 1.8][i]}));
  // Şelaleler: x, z = dudağın ortası; nx, nz = vadinin içine bakan yön.
  const s = (yan, z, en) => ({x: yan < 0 ? sol(z) : sag(z), z, nx: -yan, nz: 0, en, boy: (yan < 0 ? tepeSol : tepeSag)(z) - 0.6});
  const son = (x, en) => { const o = (solD(UC1) + sagD(UC1)) / 2, y = (sagD(UC1) - solD(UC1)) / 2, u = (x - o) / y, z = UC1 - (UC1 - SON) * Math.sqrt(1 - u * u);
    const b = Math.hypot(u / y, (z - UC1) / (UC1 - SON) ** 2); return {x, z, nx: -u / y / b, nz: -(z - UC1) / (UC1 - SON) ** 2 / b, en, boy: (x < o ? tepeSol : tepeSag)(z) - 0.6}; };
  const selaleler = [s(-1, -64, 3), s(-1, -152, 10), s(1, -228, 3.4), s(-1, -266, 5), s(1, -374, 14), s(-1, -440, 4), son(-1, 27), son(-29, 6), son(29, 8)];

  const suUzaklik = (x, z) => {                               // suyun kıyısına uzaklık (içerideyse eksi)
    let en = Math.abs(x - nehir(z)) - nehirEn(z);          // kıyı cetvelle çizilmiş gibi durmasın: aşağıda dalgalandırılır
    for (const {n, en: g} of dereler) for (let i = 1; i < n.length; i++) {
      const [ax, az] = n[i - 1], dx = n[i][0] - ax, dz = n[i][1] - az, o = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      en = Math.min(en, Math.hypot(x - ax - dx * o, z - az - dz * o) - g);
    }
    return en + 0.55 * Math.sin(x * 0.45 + z * 0.31) + 0.4 * Math.sin(z * 0.83 - x * 0.6) + 0.22 * Math.sin(x * 1.9 + z * 1.4);
  };

  // Rota: orman -> dere -> boğaz ve kaya kemer -> yaşlı orman -> şelaleye tırmanış.
  const nokta = [[0, 2.6, -14], [-7, 2.8, -34], [-19, 3, -53], [-23, 2.8, -75], [-11, 3.2, -95], [3, 3, -114], [7, 2.5, -135], [-1, 3.2, -156], [-6, 2.5, -178], [-5, 3, -201],
    [3, 5, -223], [6, 7, -243], [2, 5.6, -265], [-4, 4, -287], [-7, 3, -308], [1, 3.2, -328], [10, 2.6, -347], [-3, 3, -365], [-20, 3.4, -380], [-27, 3, -401], [-15, 3.2, -420],
    [3, 3.2, -434], [14, 4.5, -451], [9, 7, -472], [1, 10, -491], [-1, 13, -511]];
  const kapilar = nokta.map(([x, y, z], i) => {
    const a = nokta[i - 1] || [0, 0, 0], b = nokta[i + 1] || nokta[i];
    return {x, y, z, yon: i ? Math.round((Math.atan2(b[0] - a[0], a[2] - b[2]) / RAD + 360) % 360) : 0, en: 4.4, boy: 3.2};
  });

  const engeller = [], ekle = (x, z, en, derin, y, boy, gorsel) => engeller.push({x: yuv(x), z: yuv(z), en: yuv(en), derin: yuv(derin), y: yuv(y), boy: yuv(boy), gorsel});
  // Vadi duvarları: 6 m'lik dilimler, yuvarlak uçlarda 2 m.
  for (let z = BAS - 1; z > SON;) {
    const adim = z > UC0 || z < UC1 ? 2 : 6, o = z - adim / 2;
    for (const [d, tepe, yan] of [[sol, tepeSol, -1], [sag, tepeSag, 1]]) {
      const ic = (d(z) + d(o) + d(z - adim)) / 3, en = 68 - ic * yan;
      ekle(ic + yan * en / 2, o, en, adim, 0, Math.max(23, tepe(o)), 'duvar');
    }
    z -= adim;
  }
  // Suyun üstüne devrilmiş ulu ladin (altından geçilir), iki ucundaki kayalar, boğazdaki kaya kemer.
  ekle(-5, -190, 25, 1.4, 5.8, 1.4, 'kutuk'); ekle(-15, -190, 5, 5, 0, 5.8, 'tas'); ekle(5.5, -190, 5, 5, 0, 5.8, 'tas');
  ekle(4, -254, 36, 7, 11, 7, 'kemer');
  const bos = (x, z, yol, su) => x > sol(z) + 2.5 && x < sag(z) - 2.5 && Math.hypot(x, z) > 7 && yolaUzaklik(kapilar, x, z) > yol && suUzaklik(x, z) > su;
  const araligi = (x, z, d) => !engeller.some(e => e.gorsel !== 'duvar' && Math.abs(e.x - x) < e.en / 2 + d && Math.abs(e.z - z) < e.derin / 2 + d);
  // Su içen geyikler.
  for (const [x, z] of [[24.5, -100], [21, -330], [26.5, -424]]) ekle(x, z, 0.8, 1.8, 0, 1.7, 'geyik');
  // Dere yatağındaki ve orman içindeki kayalar, yerde yatan kütükler.
  for (let d = 0, n = 0; d < 900 && n < 46; d++) {
    const z = 20 - r() * 530, dere = r() < 0.7, x = dere ? nehir(z) + (r() * 2 - 1) * (nehirEn(z) + 1.5) : sol(z) + r() * (sag(z) - sol(z)), b = 1.2 + r() * r() * 3;
    if (!bos(x, z, 3 + b / 2, dere ? -99 : 1.5) || !araligi(x, z, b / 2 + 0.6)) continue;
    ekle(x, z, b, b * (0.8 + r() * 0.4), 0, b * (0.5 + r() * 0.25), 'tas'); n++;
  }
  for (let d = 0, n = 0; d < 600 && n < 16; d++) {
    const z = 10 - r() * 480, x = sol(z) + r() * (sag(z) - sol(z)), yat = r() < 0.5, b = 5 + r() * 5, k = 0.7 + r() * 0.4;
    if (!bos(x, z, 6.5, 6) || !araligi(x, z, 5)) continue;
    ekle(x, z, yat ? b : k, yat ? k : b, 0, k, 'kutuk'); n++;
  }
  // Ladinler. Gövde çarpar; dallar 9 m'den yukarıda başlar, yumuşaktır. Yolun çevresinde orman sıktır.
  for (let d = 0, n = 0; d < 14000 && n < 640; d++) {
    const z = 48 - r() * 590, x = sol(z) + r() * (sag(z) - sol(z)), u = yolaUzaklik(kapilar, x, z);
    if (!bos(x, z, 3.9, 1.6) || z < -478 && u < 20 || z < -210 && z > -312 && (Math.min(x - sol(z), sag(z) - x) > 6 || r() < 0.6) || !araligi(x, z, u < 22 ? 4 : 5.6)) continue;
    ekle(x, z, 0.8 + r() * r() * 0.8, 0, 0, 24, 'agac'); engeller[engeller.length - 1].derin = engeller[engeller.length - 1].en; n++;
  }
  return {
    ad: {tr: 'Kara Orman', en: 'Black Forest'},
    aciklama: {tr: 'Yabani vadi: karanlık orman, dereler, boğaz ve dev şelale', en: 'A wild valley: dark forest, streams, a gorge and a giant waterfall'},
    tema: 'karaorman', tavan: 20, alan: {xMin: -66, xMax: 66, zMin: -562, zMax: 54},
    vadi: {sol, sag, nehir, nehirEn, tepeSol, tepeSag, dereler, selaleler, suUzaklik, BAS, SON, UC0, UC1},
    // Tanıtım çekimi (yalnız tek oyuncuda, motor kapalıyken): belgesel açılışı gibi kısa planlar.
    // Her plan: süre (sn), kameranın başı ve sonu [x, y, z, baktığı x, y, z].
    tanitim: [
      {sure: 4.5, bas: [2, 45, -150, 2, 27, -290], son: [2, 47, -196, 0, 25, -340]},
      {sure: 4, bas: [13, 2.2, -88, 25, 1.7, -101], son: [17, 1.8, -90.5, 24.5, 1.6, -101]},
      {sure: 5, bas: [10, 6, -486, -5, 20, -556], son: [-5, 13, -500, 0, 26, -556]},
      {sure: 3.5, bas: [-5, 4.2, 10, 0, 2, -14], son: [0, 2.1, 4.5, 0, 0.9, -3]},
    ],
    // Belgesel anlatımı: drone bu z'yi geçince altyazı çıkar.
    anlatim: [
      {z: -8, tr: 'Burada yol yok, iz yok. Güneş, sık ladinlerin arasından yere güçlükle ulaşıyor.', en: 'No roads here, no trails. Sunlight barely reaches the ground between the dense spruces.'},
      {z: -88, tr: 'Suyun sesi yaklaşıyor. Geyikler sabahları su içmek için dere kıyısına iner.', en: 'The sound of water is getting closer. Deer come down to the stream to drink in the morning.'},
      {z: -140, tr: 'Eriyen kar, dağın içinden geçip vadiye dökülüyor.', en: 'Melted snow runs through the mountain and falls into the valley.'},
      {z: -212, tr: 'Su, sert kayayı binlerce yılda oydu. Boğaz burada iyice daralıyor.', en: 'Over thousands of years the water carved the hard rock. Here the gorge closes in.'},
      {z: -335, tr: 'Yaşlı orman. Ladinler 40 metreyi aşabilir, yüzlerce yıl yaşayabilir.', en: 'Old forest. Spruces can grow taller than 40 metres and live for hundreds of years.'},
      {z: -455, tr: 'Vadinin sonu. Bütün suların geldiği yer: 55 metrelik büyük şelale.', en: 'The end of the valley, where all the water comes from: the great 55-metre waterfall.'},
    ],
    kapilar, engeller, toplanabilir: araToplanabilir(kapilar),
  };
})();

// Hayatta kal: süre azalır, her kapı süre ekler ama giderek daha az. Skor = geçilen kapı.
HARITALAR.hayatta = (() => {
  // Kapılar giderek açılır (12 m'den 24 m'ye): süre azalırken yol uzar.
  const kapilar = yolUret(31, 30, {aralik: 12, aralikArtis: 0.4, donus: 40, merkezden: 80, yMin: 2, yMax: 3.6});
  return {
    ad: {tr: 'Hayatta kal', en: 'Survival'},
    aciklama: {tr: 'Süre hep azalır, her kapı daha az süre verir. Kaç kapı geçebilirsin?', en: 'Time keeps running out and each gate gives less. How many gates can you pass?'},
    tavan: 12, alan: {xMin: -130, xMax: 130, zMin: -130, zMax: 130},
    zaman: {baslangic: 25, kapiBasina: 8, azalan: true}, skor: 'kapi',
    kapilar, engeller: [], toplanabilir: araToplanabilir(kapilar),
  };
})();

// Günlük pist: tohum bugünün tarihi. Aynı gün herkes aynı pisti uçar (sunucu gerekmez).
function bugunTohumu(tarih = new Date()) { return tarih.getFullYear() * 10000 + (tarih.getMonth() + 1) * 100 + tarih.getDate(); }
function gunlukHarita(tohum) {
  const kapilar = yolUret(tohum, 8, {aralik: 13, donus: 40, merkezden: 60, yMin: 2, yMax: 3.4});
  const yazi = `${tohum % 100}.${Math.floor(tohum / 100) % 100}.${Math.floor(tohum / 10000)}`;
  return {
    ad: {tr: 'Günlük pist', en: 'Daily track'},
    aciklama: {tr: `${yazi} tarihli pist: bugün herkes aynısını uçar`, en: `Track of ${yazi}: everyone flies the same one today`},
    tema: ['gun', 'gunbatimi', 'gece'][tohum % 3], tavan: 12, alan: {xMin: -120, xMax: 120, zMin: -120, zMax: 120},
    kapilar, engeller: [], toplanabilir: araToplanabilir(kapilar),
  };
}
HARITALAR.gunluk = gunlukHarita(bugunTohumu());

const KAPILAR = HARITALAR.yaris.kapilar;   // eski kod ve testler için

const kapiEn = k => k.en ?? KAPI_EN, kapiBoy = k => k.boy ?? KAPI_BOY;

// Basit fizik: telefonun eğimi hedef açıdır. Drone o açıyı PID ile yakalar (pid.js).
// Eğilen drone, itkisinin yatay parçası yüzünden o yöne hızlanır; düzelince hava
// direnci yavaşlatır. Kolaylık: gaz itki değil tırmanma hızıdır, %50'de asılı kalır.
class Ucus {
  // profil: PROFILLER anahtarı. gercek: gaz tırmanma hızı yerine gerçek itki olsun (zor).
  // ruzgarKat: haritanın rüzgârı bununla çarpılır (0 = rüzgâr yok).
  constructor(harita = HARITALAR.yaris, profil = 'tracker', {gercek = false, ruzgarKat = 1} = {}) {
    this.harita = harita;
    this.profilAd = PROFILLER[profil] ? profil : 'tracker';
    this.profil = PROFILLER[this.profilAd];
    this.gercek = gercek;
    this.ruzgarKat = ruzgarKat;
    this.eksenP = new PidEksen(); this.eksenR = new PidEksen();
    this.eksenP.etki = this.eksenR.etki = this.profil.tepki;
    this.sifirla();
  }

  sifirla() {
    this.x = this.y = this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.yon = this.pitch = this.roll = 0;   // yon sağa +, pitch burun yukarı +, roll sağa +
    this.eksenP.sifirla(); this.eksenR.sifirla();
    this.carpma = 0;                          // kaç kez çarptı (ses ve titreşim için)
    this.nitro = 100; this.nitroAktif = false; this.nitroKilit = false;
    this.t = 0;                               // uçuş süresi (rüzgâr esintisi için)
  }

  // Hedefli görevde yeni drone: kalkış noktasının üstünde, burnu sıradaki hedefe dönük.
  yeniDrone(x, hedef) {
    const {nitro, carpma, t} = this;
    this.sifirla();
    Object.assign(this, {nitro, carpma, t, x, y: OYUN.YENIDEN_Y});
    if (hedef) this.yon = Math.atan2(hedef.x - x, -hedef.z) / RAD;
  }

  get hiz() { return Math.hypot(this.vx, this.vz); }

  nitroDoldur(miktar) { this.nitro = Math.min(100, this.nitro + miktar); if (this.nitro >= OYUN.NITRO_KILIT) this.nitroKilit = false; }

  adim(k, dt) {
    const U = UCUS, H = this.harita, P = this.profil;
    this.t += dt;
    // Yerdeyken eğilip dönemez; ilk yarım metrede yavaş yavaş serbest kalır.
    const serbest = k.arm ? Math.min(1, this.y / 0.5) : 0;
    if (!k.arm && this.y <= 0) { this.eksenP.sifirla(); this.eksenR.sifirla(); }   // yerde düz yatar
    this.pitch = this.eksenP.adim(k.pitch * P.aci * serbest, dt);
    this.roll = this.eksenR.adim(k.roll * P.aci * serbest, dt);
    this.yon += k.yaw * serbest * dt;

    // Nitro: basılıyken eğimden gelen ivme artar, enerji azalır; bitince bir süre kilitli.
    const ister = !!k.nitro && k.arm && serbest >= 1 && !this.nitroKilit && this.nitro > 0;
    this.nitroAktif = ister;
    this.nitro = Math.max(0, Math.min(100, this.nitro + (ister ? -OYUN.NITRO_HARCA : k.nitro ? 0 : OYUN.NITRO_DOLUM) * dt));
    if (this.nitro <= 0) this.nitroKilit = true;
    else if (this.nitroKilit && this.nitro >= OYUN.NITRO_KILIT) this.nitroKilit = false;
    const guc = ister ? 1 + OYUN.NITRO_GUC * P.nitro : 1;

    if (k.arm) {
      const ileri = -U.YERCEKIMI * Math.tan(this.pitch * RAD) * guc;
      const saga = U.YERCEKIMI * Math.tan(this.roll * RAD) * guc;
      const s = Math.sin(this.yon * RAD), c = Math.cos(this.yon * RAD);
      this.vx += (ileri * s + saga * c) * dt;
      this.vz += (-ileri * c + saga * s) * dt;
      const g = k.gaz - 50;
      if (this.gercek) {
        // Gerçek itki: %50 asılı kalır, fazlası yukarı ivme, azı aşağı. Hız kendiliğinden sönmez
        // (hafif direnç var), drone havada kalmak için sürekli ayar ister.
        this.vy += U.YERCEKIMI * g / 50 * (P.tirmanma / 4) * dt;
        this.vy *= Math.exp(-dt * 0.6);
      } else {
        const hedef = Math.abs(g) <= U.ASILI ? 0 : g / 50 * P.tirmanma;
        this.vy += (hedef - this.vy) * (1 - Math.exp(-dt / P.dikeySure));
      }
    } else {
      this.vy -= U.YERCEKIMI * dt;           // motor kapalı: düşer
    }
    // Rüzgâr: havadayken sabit bir yön ve esinti. Telefonu o yöne karşı eğerek dengelenir.
    if (H.ruzgar && this.ruzgarKat > 0 && this.y > 0.05) {
      const e = H.ruzgar * this.ruzgarKat * (1 + 0.5 * Math.sin(this.t * 0.7) + 0.3 * Math.sin(this.t * 1.9 + 1));
      const w = (H.ruzgarYon ?? 90) * RAD;    // rüzgârın gittiği yön (0 = -z, 90 = +x)
      this.vx += Math.sin(w) * e * dt; this.vz -= Math.cos(w) * e * dt;
    }
    const direnc = Math.exp(-dt * (this.y > 0 ? P.surtunme : 8));
    this.vx *= direnc;
    this.vz *= direnc;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    const tavan = H.tavan ?? U.TAVAN;
    if (this.y <= 0) { this.y = 0; this.vy = Math.max(0, this.vy); }
    if (this.y >= tavan - (H.kapali ? U.YARICAP : 0)) { this.y = tavan - (H.kapali ? U.YARICAP : 0); this.vy = Math.min(0, this.vy); }
    this.sinirlar();
    for (const e of H.engeller || []) this.engel(e);
  }

  // Alanın kenarı: kapalı salonda duvar (çarpma), açık havada görünmez sınır.
  sinirlar() {
    const a = this.harita.alan, r = this.harita.kapali ? UCUS.YARICAP : 0;
    for (const [p, v, az, cok] of [['x', 'vx', a.xMin, a.xMax], ['z', 'vz', a.zMin, a.zMax]]) {
      if (this[p] < az + r || this[p] > cok - r) {
        if (this.harita.kapali && Math.abs(this[v]) > 0.5) this.carpma++;
        this[p] = Math.max(az + r, Math.min(cok - r, this[p]));
        this[v] = 0;
      }
    }
  }

  // Kutu engel: drone içine girdiyse en yakın yüzeyden dışarı it, o yöndeki hızı sıfırla.
  engel(e) {
    const r = UCUS.YARICAP;
    const yakin = (d, orta, yari) => Math.max(orta - yari, Math.min(orta + yari, d));
    const cx = yakin(this.x, e.x, e.en / 2), cz = yakin(this.z, e.z, e.derin / 2);
    const cy = yakin(this.y, e.y + e.boy / 2, e.boy / 2);
    const dx = this.x - cx, dy = this.y - cy, dz = this.z - cz;
    const uzak = Math.hypot(dx, dy, dz);
    if (uzak >= r) return;
    if (uzak < 1e-6) {                        // merkez kutunun içinde: en kısa yoldan çık
      const secenek = [
        [e.x - e.en / 2 - r - this.x, 'x', 'vx'], [e.x + e.en / 2 + r - this.x, 'x', 'vx'],
        [e.z - e.derin / 2 - r - this.z, 'z', 'vz'], [e.z + e.derin / 2 + r - this.z, 'z', 'vz']];
      const [fark, p, v] = secenek.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))[0];
      if (Math.abs(this[v]) > 0.5) this.carpma++;
      this[p] += fark; this[v] = 0;
      return;
    }
    const nx = dx / uzak, ny = dy / uzak, nz = dz / uzak;
    this.x = cx + nx * r; this.y = cy + ny * r; this.z = cz + nz * r;
    const icine = this.vx * nx + this.vy * ny + this.vz * nz;   // engele doğru hız
    if (icine < -0.5) this.carpma++;          // sürtünerek kaymak çarpma sayılmaz
    if (icine < 0) { this.vx -= icine * nx; this.vy -= icine * ny; this.vz -= icine * nz; }
  }
}

// Drone bir karede "once" noktasından "simdi" noktasına gitti: kapıdan geçti mi?
// Geçtiyse ortadan ne kadar saptığı: 0 = tam orta, 1 = kenar. Geçmediyse null.
function kapiSapma(kapi, once, simdi) {
  const s = Math.sin(kapi.yon * RAD), c = Math.cos(kapi.yon * RAD);
  const ileri = p => (p.x - kapi.x) * s - (p.z - kapi.z) * c;
  const a = ileri(once), b = ileri(simdi);
  if (!(a < 0 && b >= 0)) return null;       // düzlemi doğru yönde kesmedi
  const o = a / (a - b);
  const x = once.x + (simdi.x - once.x) * o, z = once.z + (simdi.z - once.z) * o;
  const y = once.y + (simdi.y - once.y) * o;
  const yana = (x - kapi.x) * c + (z - kapi.z) * s;
  const sapma = Math.max(Math.abs(yana) / (kapiEn(kapi) / 2), Math.abs(y - kapi.y) / (kapiBoy(kapi) / 2));
  return sapma <= 1 ? sapma : null;
}
// Hedefe (tank) isabet: drone kutunun yüzeyine değdi mi? Tepeden vurduysa 0 (hassas), yandan 1, değmediyse null.
function hedefSapma(k, p) {
  const uz = (d, orta, yari) => Math.max(0, Math.abs(d - orta) - yari);
  const dx = uz(p.x, k.x, k.en / 2), dy = uz(p.y, k.y, k.boy / 2), dz = uz(p.z, k.z, k.derin / 2);
  if (Math.hypot(dx, dy, dz) > UCUS.YARICAP + OYUN.VURUS_PAY) return null;
  return p.y > k.y && dy >= Math.max(dx, dz) ? 0 : 1;
}
const kapidanGecti = (kapi, once, simdi) => kapiSapma(kapi, once, simdi) !== null;

// Toplanabilir halkalar (turbo, zaman). Her oyuncunun kendi kopyası var: biri alınca öbüründe kaybolmaz.
class Toplama {
  constructor(harita) { this.liste = harita.toplanabilir || []; this.sifirla(); }
  sifirla() { this.alindi = new Set(); }
  // Drone p noktasındayken yeni alınanları (tur: 'turbo' | 'zaman') döndürür.
  // izin(t): false dönerse o halka alınmaz, yerinde kalır (ör. süre başlamadan zaman halkası).
  adim(p, izin = () => true) {
    const yeni = [];
    this.liste.forEach((t, i) => {
      if (this.alindi.has(i) || Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) > OYUN.TOPLA_YARICAP || !izin(t)) return;
      this.alindi.add(i);
      yeni.push(t);
    });
    return yeni;
  }
}

// Kapılar sırayla geçilir. Süre 1. kapıda başlar, son kapıda durur.
// Zamana karşı haritada "kalan" süre de tutulur; sıfırlanırsa tur başarısız biter.
class Yaris {
  constructor(harita = HARITALAR.yaris) {
    this.harita = Array.isArray(harita) ? {kapilar: harita} : harita;   // testler kapı listesi verebilir
    this.kapilar = this.harita.kapilar;
    this.sifirla();
  }

  sifirla() {
    this.gecilen = 0; this.sure = 0; this.bitti = false; this.basarisiz = false;
    this.kalan = this.harita.zaman ? this.harita.zaman.baslangic : null;
    this.bonus = 0;        // sn. Hassas geçiş ve zaman halkalarından kazanılan, son süreden düşer.
    this.ceza = 0;         // sn. Çarpmalardan gelen, son süreye eklenir.
    this.hassas = 0;       // kaç kapıdan ortadan geçti
    this.sonHassas = false;
    this.hemen = false;
    this.basladi = false;  // hedefli görev: saat ilk vuruşta değil BAŞLA'da işler (pist.js açar)
  }

  // Bitiş süresi: gerçek süre − bonus + ceza. Süre HUD'da ham gösterilir, sıralama bunu kullanır.
  get sonuc() { return Math.max(0, this.sure - this.bonus + this.ceza); }

  get isliyor() { return this.gecilen > 0 || this.basladi; }

  cezaEkle(sn = OYUN.CARPMA_CEZA) { if (this.isliyor && !this.bitti) this.ceza += sn; }

  // Zaman halkası: zamana karşı turda kalan süreye, öbürlerinde bonusa.
  zamanHalkasi() {
    if (this.bitti) return;
    if (this.kalan !== null) this.kalan += OYUN.ZAMAN_BONUS;
    else this.bonus += OYUN.ZAMAN_BONUS_YARIS;
  }

  // Olay olduysa 'kapi', 'bitti' ya da 'sure' (zaman doldu) döner.
  adim(once, simdi, dt) {
    if (this.bitti) return null;
    if (this.isliyor || this.hemen) this.sure += dt;     // hemen: uzaktan yarışta saat BAŞLA ile işler
    if (this.isliyor) {
      if (this.kalan !== null) {
        this.kalan -= dt;
        if (this.kalan <= 0) { this.kalan = 0; this.bitti = this.basarisiz = true; return 'sure'; }
      }
    }
    const sirada = this.kapilar[this.gecilen], sapma = sirada.hedef ? hedefSapma(sirada, simdi) : kapiSapma(sirada, once, simdi);
    if (sapma === null) return null;
    if (this.kalan !== null && this.isliyor) {
      const Z = this.harita.zaman;
      // azalan: her kapı bir öncekinden biraz az süre verir (en az 3 sn).
      this.kalan += Z.azalan ? Math.max(3, Z.kapiBasina - 0.2 * (this.gecilen - 1)) : Z.kapiBasina;
    }
    // Kapının ilk geçişinde süre yeni başlıyor: bonus yalnızca süre işlerken anlamlı.
    this.sonHassas = sapma <= OYUN.HASSAS;
    if (this.sonHassas) { this.hassas++; if (this.isliyor) this.bonus += OYUN.HASSAS_BONUS; }
    this.gecilen++;
    this.bitti = this.gecilen === this.kapilar.length;
    return this.bitti ? 'bitti' : 'kapi';
  }
}

if (typeof module !== 'undefined') module.exports = {UCUS, OYUN, PROFILLER, TEMALAR, HARITALAR, KAPILAR, KAPI_EN, KAPI_BOY, Ucus, Yaris, Toplama,
                                                      kapidanGecti, kapiSapma, hedefSapma, rastgele, yolUret, yolaUzaklik, gunlukHarita, bugunTohumu};
