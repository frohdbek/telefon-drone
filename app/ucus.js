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
  sisli:     {gok: [0x7d96a8, 0xdfe6ea], sis: [0xdfe6ea, 25, 190], zemin: 0x3f7a3c, hemi: [0xf0f4f6, 0x3a5a38, 1.7], gunes: [0xffffff, 1.2], kapiIsik: 1.3},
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

// Çay tarlası (Rize): alçak çay sıraları, uzakta tepeler, sisli hava, denizden hafif rüzgâr.
// Kapılar sıraların (1 m) rahatça üstünde.
HARITALAR.cay = (() => {
  const kapilar = yolUret(5, 10, {aralik: 14, donus: 35, merkezden: 40, yMin: 3.1, yMax: 4});
  const engeller = [];
  for (let z = -90; z <= 14; z += 3.4) for (let x = -60; x < 60; x += 28) {
    const cx = x + 12;
    if (Math.abs(cx) < 16 && Math.abs(z) < 12) continue;       // kalkış alanı açık kalsın
    engeller.push({x: cx, z: Math.round(z * 10) / 10, en: 24, derin: 1.6, y: 0, boy: 1, gorsel: 'cay'});
  }
  const dekor = [];
  const r = rastgele(8);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + r() * 0.3, uzak = 130 + r() * 30;
    dekor.push({tur: 'tepe', x: Math.round(Math.cos(a) * uzak), z: Math.round(Math.sin(a) * uzak), r: 40 + r() * 25, h: 25 + r() * 30});
  }
  return {
    ad: {tr: 'Çay tarlası', en: 'Tea fields'},
    aciklama: {tr: 'Rize tarzı çay sıraları üstünde sisli sabah', en: 'A misty morning above rows of tea bushes'},
    tema: 'sisli', zeminRenk: 0x3f7a3c, tavan: 12, alan: {xMin: -90, xMax: 90, zMin: -110, zMax: 40},
    ruzgar: 0.8, ruzgarYon: 200,
    kapilar, engeller, dekor, toplanabilir: araToplanabilir(kapilar),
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
  }

  // Bitiş süresi: gerçek süre − bonus + ceza. Süre HUD'da ham gösterilir, sıralama bunu kullanır.
  get sonuc() { return Math.max(0, this.sure - this.bonus + this.ceza); }

  cezaEkle(sn = OYUN.CARPMA_CEZA) { if (this.gecilen > 0 && !this.bitti) this.ceza += sn; }

  // Zaman halkası: zamana karşı turda kalan süreye, öbürlerinde bonusa.
  zamanHalkasi() {
    if (this.bitti) return;
    if (this.kalan !== null) this.kalan += OYUN.ZAMAN_BONUS;
    else this.bonus += OYUN.ZAMAN_BONUS_YARIS;
  }

  // Olay olduysa 'kapi', 'bitti' ya da 'sure' (zaman doldu) döner.
  adim(once, simdi, dt) {
    if (this.bitti) return null;
    if (this.gecilen > 0) {
      this.sure += dt;
      if (this.kalan !== null) {
        this.kalan -= dt;
        if (this.kalan <= 0) { this.kalan = 0; this.bitti = this.basarisiz = true; return 'sure'; }
      }
    }
    const sapma = kapiSapma(this.kapilar[this.gecilen], once, simdi);
    if (sapma === null) return null;
    if (this.kalan !== null && this.gecilen > 0) {
      const Z = this.harita.zaman;
      // azalan: her kapı bir öncekinden biraz az süre verir (en az 3 sn).
      this.kalan += Z.azalan ? Math.max(3, Z.kapiBasina - 0.2 * (this.gecilen - 1)) : Z.kapiBasina;
    }
    // Kapının ilk geçişinde süre yeni başlıyor: bonus yalnızca süre işlerken anlamlı.
    this.sonHassas = sapma <= OYUN.HASSAS;
    if (this.sonHassas) { this.hassas++; if (this.gecilen > 0) this.bonus += OYUN.HASSAS_BONUS; }
    this.gecilen++;
    this.bitti = this.gecilen === this.kapilar.length;
    return this.bitti ? 'bitti' : 'kapi';
  }
}

if (typeof module !== 'undefined') module.exports = {UCUS, OYUN, PROFILLER, TEMALAR, HARITALAR, KAPILAR, KAPI_EN, KAPI_BOY, Ucus, Yaris, Toplama,
                                                      kapidanGecti, kapiSapma, rastgele, yolUret, yolaUzaklik, gunlukHarita, bugunTohumu};
