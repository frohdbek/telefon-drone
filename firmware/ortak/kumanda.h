// Eldivenin kumanda mantığı: app/kumanda.js ve app/hareket.js'nin C++ karşılığı.
// Eşikler telefonla denenmiş değerlerle aynı; birini değiştirirsen ötekine de bak.
// Arduino'ya bağlı değil: bilgisayarda test edilir (firmware/test/test_mantik.cpp).
// Zaman: kumanda saniye (float), hareket tanıma milisaniye (telefondaki gibi).
#pragma once
#include <math.h>
#include <stdint.h>

namespace kumanda {

constexpr float DERECE = 57.29578f;

struct Ayar {
  float MAKS_ACI = 30, OLU_BOLGE = 3, YUMUSATMA = 0.10f;
  float YAW_HIZI = 90, YON_OLU = 10, YON_MAKS = 45;
  float DUZ_SURE = 2, DUZ_ACI = 8, ONCE_EGIK = 15, EL_TITREME = 0.2f;
  float BAGLANTI = 1.0f;        // sn. Drone'dan bu kadar haber yoksa ARM verilmez / kesilir.
  float GAZ_ADIM = 5;           // %. Her el hareketi gazı bu kadar değiştirir.
};

struct Hareket {               // hareket.js HAREKET
  float BASLA = 3, HIZ = 0.7f, SAKIN = 2, SAKIN_SURE = 100;
  float SALLA_IVME = 15, SALLA_SURE = 1000, TERS_BEKLE = 800;
  int SALLA_SAYI = 5;
};

inline float sinirla(float x, float a, float b) { return x < a ? a : (x > b ? b : x); }
inline float isaret(float x) { return (x > 0) - (x < 0); }

// Yukarı yönden (sensörün kendi eksenlerinde, birim vektör) zıplamayan pitch ve roll.
// egimCoz'un aynısı: telefonda beta/gamma'dan bulunan saga/one/yukari burada doğrudan
// ivmeölçerden gelir. Eksenler: x = ileri (parmaklar), y = sol, z = yukarı (el sırtı).
// Öne eğince x aşağı bakar ve yukarı yönün x bileşeni eksiye düşer: one = -ux.
inline void egimCoz(float ux, float uy, float uz, float& pitch, float& roll) {
  float one = -ux, saga = uy, yukari = uz;
  float yatay = sqrtf(saga * saga + one * one);
  if (yatay < 1e-9f) { pitch = roll = 0; return; }
  float toplam = atan2f(yatay, yukari) * DERECE;
  pitch = toplam * one / yatay;
  roll = toplam * saga / yatay;
}

inline float yonDonus(float sapma, const Ayar& A) {
  float oran = sinirla((fabsf(sapma) - A.YON_OLU) / (A.YON_MAKS - A.YON_OLU), 0, 1);
  return isaret(sapma) * oran * A.YAW_HIZI;
}

inline float oluBolge(float aci, const Ayar& A) {
  if (fabsf(aci) <= A.OLU_BOLGE) return 0;
  return isaret(aci) * (fabsf(aci) - A.OLU_BOLGE) / (A.MAKS_ACI - A.OLU_BOLGE) * A.MAKS_ACI;
}

struct Eksen {
  bool ilk = true;
  float deger = 0, zaman = 0;
  float guncelle(float ham, float simdi, const Ayar& A) {
    float hedef = sinirla(ham, -A.MAKS_ACI, A.MAKS_ACI);
    if (ilk) { deger = hedef; ilk = false; }
    else deger += (1 - expf(-(simdi - zaman) / A.YUMUSATMA)) * (hedef - deger);
    zaman = simdi;
    return oluBolge(deger, A);
  }
};

// Eldivenin kararları. Telefondaki Kumanda'dan farkı: failsafe'i drone uygular (eldiven
// kendi sensörünü kaybederse zaten mesaj yollamaz); gaz ve yaw burada üretilir.
class Kumanda {
 public:
  explicit Kumanda(const Ayar& a) : A(a) {}

  bool arm = false;
  bool hareketArm = true;       // düz tutarak ARM açık mı (durdurunca kapanır)
  const char* neden = "Hazir, ARM bekleniyor";
  float pitch = 0, roll = 0, yaw = 0, gaz = 0, sapma = 0;

  // Yeni ölçüm: ham pitch/roll (derece), yukarı eksen etrafında dönüş hızı (derece/sn,
  // sola +), simdi (sn).
  void olcum(float hamPitch, float hamRoll, float dikeyDonus, float simdi) {
    float bosluk = ilkOlcum ? 0 : simdi - son;
    ilkOlcum = false;
    son = simdi;
    pitch = eksenP.guncelle(hamPitch, simdi, A);
    roll = eksenR.guncelle(hamRoll, simdi, A);
    if (arm) sapma -= dikeyDonus * bosluk;          // sağa +
    yaw = arm ? yonDonus(sapma, A) : 0;
    duzTutma(hamPitch, hamRoll, sqrtf(hamPitch * hamPitch + hamRoll * hamRoll), bosluk, simdi);
  }

  // Drone'dan haber geldi (bağlantı canlı).
  void droneHaberi(float simdi) { sonDrone = simdi; droneVar = true; }
  bool bagli(float simdi) const { return droneVar && simdi - sonDrone <= A.BAGLANTI; }

  void gazDegistir(int yon) { if (arm) gaz = sinirla(gaz + yon * A.GAZ_ADIM, 0, 100); }
  void gazAyarla(float g) { if (arm) gaz = sinirla(g, 0, 100); }   // potla gaz

  void armIste(float simdi) {
    if (arm) return;
    if (!bagli(simdi)) { neden = "ARM olmadi: drone yok"; return; }
    if (gaz > 0) { neden = "ARM olmadi: gaz 0 degil"; return; }
    arm = true;
    sapma = yaw = 0;                                // şu anki yön artık sıfır
    neden = "Motorlar acik";
  }

  void durdur(const char* n) {
    // Durdurduktan sonra eldiveni elde çevirmek motorları yeniden açmasın.
    if (arm) hareketArm = false;
    arm = false;
    gaz = 0;
    neden = n;
  }

  // Bağlantı koptuysa durdur (drone zaten 300 ms'de kesti).
  void kontrol(float simdi) { if (arm && !bagli(simdi)) durdur("Drone ile baglanti koptu"); }

  // Telefondaki duzTutma'nın aynısı: önce eğ, sonra 2 sn düz ve elde tut.
  void duzTutma(float p, float r, float egim, float bosluk, float simdi) {
    if (arm || !hareketArm) { duzVar = false; egildi = false; return; }
    if (egim > A.ONCE_EGIK) egildi = true;
    if (egim > A.DUZ_ACI || !egildi || bosluk > 0.3f) { duzVar = false; return; }
    if (!duzVar) { duzVar = true; duzBas = simdi; duzSaniye = 0; minP = maxP = p; minR = maxR = r; }
    minP = fminf(minP, p); maxP = fmaxf(maxP, p); minR = fminf(minR, r); maxR = fmaxf(maxR, r);
    if (simdi - duzBas < duzSaniye + 1) return;
    float oynama = fmaxf(maxP - minP, maxR - minR);  // bu saniyede el oynadı mı?
    duzSaniye++;
    minP = maxP = p; minR = maxR = r;
    if (oynama < A.EL_TITREME) duzVar = false;       // masada duruyor: baştan say
    else if (duzSaniye >= A.DUZ_SURE) { duzVar = false; egildi = false; armIste(simdi); }
  }

  // ARM için düz tutma sürüyorsa kalan saniye, yoksa -1.
  float duzKalan(float simdi) const { return duzVar ? fmaxf(0, A.DUZ_SURE - (simdi - duzBas)) : -1; }

 private:
  const Ayar& A;
  Eksen eksenP, eksenR;
  bool ilkOlcum = true, droneVar = false, duzVar = false, egildi = false;
  float son = 0, sonDrone = 0, duzBas = 0, duzSaniye = 0, minP = 0, maxP = 0, minR = 0, maxR = 0;
};

// hareket.js GazHareketi: eli hızlıca yukarı/aşağı çekmek. a: dikey ivme (m/s², yukarı +),
// t: ms. Hareket bitince yon döner (+1 yukarı, -1 aşağı, 0 sayılmadı); bitmediyse 2.
class GazHareketi {
 public:
  explicit GazHareketi(const Hareket& h) : H(h) {}
  static constexpr int SURUYOR = 2;

  int olc(float a, float t) {
    float dt = ilk ? 0 : fminf(t - onceki, 50) / 1000;
    ilk = false;
    onceki = t;
    if (durum == BEKLE) {
      if (fabsf(a) > H.SAKIN) sakinVar = false;
      else if (!sakinVar) { sakinVar = true; sakinden = t; }
      else if (t - sakinden >= H.SAKIN_SURE) durum = HAZIR;
      return SURUYOR;
    }
    if (durum == HAZIR) {
      if (fabsf(a) < H.BASLA) return SURUYOR;
      durum = ITME;
      yonu = isaret(a);
      hiz = 0;
    }
    hiz += a * yonu * dt;
    bool yeterli = hiz >= H.HIZ;
    if (!yeterli && a * yonu > 0) return SURUYOR;    // itme sürüyor
    durum = BEKLE;
    sakinVar = false;
    bool donus = yonu == -sonYon && t - sonZaman < H.TERS_BEKLE;   // el geri dönüyor
    int yon = yeterli && !donus ? (int)yonu : 0;
    if (yon) { sonYon = yon; sonZaman = t; }
    return yon;
  }

 private:
  const Hareket& H;
  enum { BEKLE, HAZIR, ITME } durum = BEKLE;
  bool ilk = true, sakinVar = false;
  float onceki = 0, sakinden = 0, yonu = 0, hiz = 0, sonZaman = -1e9f;
  int sonYon = 0;
};

// hareket.js Sallama: 1 sn içinde 5 ters yönlü sert darbe = acil durdurma.
// x,y,z: yer çekimsiz ivme (m/s²), t: ms.
class Sallama {
 public:
  explicit Sallama(const Hareket& h) : H(h) {}
  bool olc(float x, float y, float z, float t) {
    if (sqrtf(x * x + y * y + z * z) < H.SALLA_IVME) return false;
    int k = 0;                                      // SALLA_SURE'den eski darbeleri at
    for (int i = 0; i < n; i++) if (t - zaman[i] <= H.SALLA_SURE) zaman[k++] = zaman[i];
    n = k;
    if (n && sx * x + sy * y + sz * z >= 0) return false;   // aynı darbenin devamı
    sx = x; sy = y; sz = z;
    if (n < 8) zaman[n++] = t;
    if (n < H.SALLA_SAYI) return false;
    n = 0;
    return true;
  }

 private:
  const Hareket& H;
  float zaman[8] = {0};
  int n = 0;
  float sx = 0, sy = 0, sz = 0;
};

// Jiroskopla yukarı yönü izler, ivmeölçerle yavaşça düzeltir (tamamlayıcı filtre).
// Neden yalnız ivmeölçer değil: el hareketi (gaz çekme) ivmeölçeri saptırır, eğim zıplardı.
// u: yukarı yön (sensör ekseninde, birim). g: derece/sn. a: ivme (g cinsinden). dt: sn.
struct YukariYon {
  float ux = 0, uy = 0, uz = 1;
  bool ilk = true;
  float GUVEN = 0.02f;           // her adımda ivmeölçere bu kadar yaklaş

  void guncelle(float gx, float gy, float gz, float ax, float ay, float az, float dt) {
    float boy = sqrtf(ax * ax + ay * ay + az * az);
    if (ilk && boy > 0.5f) { ux = ax / boy; uy = ay / boy; uz = az / boy; ilk = false; return; }
    // Sensör w hızıyla dönerken sabit bir yön sensöre göre -w x u hızıyla döner.
    float wx = gx / DERECE, wy = gy / DERECE, wz = gz / DERECE;
    float nx = ux - (wy * uz - wz * uy) * dt;
    float ny = uy - (wz * ux - wx * uz) * dt;
    float nz = uz - (wx * uy - wy * ux) * dt;
    // İvme yaklaşık 1 g ise (el sakin) ona doğru biraz düzelt.
    if (boy > 0.8f && boy < 1.2f) {
      nx += GUVEN * (ax / boy - nx); ny += GUVEN * (ay / boy - ny); nz += GUVEN * (az / boy - nz);
    }
    float n = sqrtf(nx * nx + ny * ny + nz * nz);
    ux = nx / n; uy = ny / n; uz = nz / n;
  }
};

}  // namespace kumanda
