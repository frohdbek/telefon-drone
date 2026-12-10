// Drone'un karar mantığı: PID, motor karıştırma, ARM/failsafe kuralları.
// Arduino'ya bağlı değil: bilgisayarda test edilir (firmware/test/test_mantik.cpp).
// PID katsayıları pid_sim.py / app/pid.js simülasyonundan; GERÇEK DRONE'DA YENİDEN AYARLANACAK.
#pragma once
#include <math.h>
#include <stdint.h>
#include "paket.h"

namespace drone {

struct Ayar {
  // Açı PID'i (pitch ve roll). Çıktı: motorlar arası fark, % cinsinden.
  float KP = 2.1f, KI = 2.6f, KD = 0.36f;
  float MAKS_I = 15;          // %. I birikip taşmasın.
  float MAKS_DUZELTME = 50;   // %. Bir eksenin düzeltmesi bundan büyük olamaz.
  // Yaw: açı değil dönüş HIZI kontrolü (eldiven hız ister). Basit P.
  float YAW_KP = 0.15f;       // % / (derece/sn)
  float MAKS_YAW = 20;        // %
  float I_GAZ_ALTI = 10;      // %. Gaz bunun altındayken I biriktirme (yerdeyken şişmesin).
  // Güvenlik
  uint32_t FAILSAFE_MS = 300; // Bu kadar mesaj gelmezse motorlar kesilir.
  float DEVRILME = 60;        // derece. Bunu geçen açı = kaza; motorlar kesilir.
  uint16_t DUSUK_PIL_mV = 3300;  // Altında uyarı (motor kesilmez: havada kesmek düşürür).
};

// pid.js'deki PID'in aynısı (I sınırı dahil). hedef/aci derece, donusHizi derece/sn.
struct PID {
  float kp, ki, kd, maks_i, i = 0;
  PID(float p, float i_, float d, float mi) : kp(p), ki(i_), kd(d), maks_i(mi) {}
  void sifirla() { i = 0; }
  float hesapla(float hedef, float aci, float donusHizi, float dt, bool iAcik) {
    float hata = hedef - aci;
    float p = kp * hata;                          // hata büyükse güçlü düzelt
    if (iAcik) {                                  // kalan hatayı zamanla biriktir, sınırla
      i += ki * hata * dt;
      if (i > maks_i) i = maks_i;
      if (i < -maks_i) i = -maks_i;
    }
    float d = -kd * donusHizi;                    // hızlı dönüyorsa frenle
    return p + i + d;
  }
};

inline float sinirla(float x, float a, float b) { return x < a ? a : (x > b ? b : x); }

// X düzeni karıştırıcı. Motorlar (yukarıdan bakınca):
//   M1 sol-ön (saat yönü)     M2 sağ-ön (saat tersi)
//   M3 sol-arka (saat tersi)  M4 sağ-arka (saat yönü)
// p > 0: burnu aşağı (ileri git) -> arka motorlar hızlanır.
// r > 0: sağa yat -> sol motorlar hızlanır.
// y > 0: sağa (saat yönüne) dön -> saat TERSİ dönen pervaneler hızlanır (tepki torku).
// Hangi fiziksel motorun M1 olduğu montajda belirlenir; yön tersse işaret burada değişir.
// gaz ve çıktılar %0..100.
inline void karistir(float gaz, float p, float r, float y, float m[4]) {
  m[0] = gaz - p + r - y;
  m[1] = gaz - p - r + y;
  m[2] = gaz + p + r + y;
  m[3] = gaz + p - r - y;
  for (int k = 0; k < 4; k++) m[k] = sinirla(m[k], 0, 100);
}

// ARM ve failsafe kararları. Kurallar (PROJE_GOREVLERI.md bölüm 3):
//  - ARM olmadan motor yok. ARM için: jumper takılı, gaz 0, sensör hazır.
//  - ~300 ms mesaj gelmezse motorlar kesilir.
//  - Yeniden bağlanınca kendiliğinden ARM olmaz: eldiven önce "kapalı" yollamalı.
//  - Açı 60 dereceyi geçerse (devrilme) motorlar kesilir.
class Guvenlik {
 public:
  explicit Guvenlik(const Ayar& a) : ayar(a) {}

  bool arm = false;
  paket::Neden neden = paket::KALIBRASYON;
  uint16_t sonSira = 0;
  bool mesajVar = false;
  bool sensorHazir = false;      // MPU6050 cevap verdi ve jiroskop ölçüldü

  // Geçerli bir komut geldi. jumper: ARM jumper'ı takılı mı. Kabul edildiyse true.
  bool mesaj(const paket::Komut& k, uint32_t simdi, bool jumper) {
    if (k.anahtar != paket::ANAHTAR || k.surum != paket::SURUM) return false;
    // Sıra: eski ya da tekrar mesajı at. Uzun kopmadan sonra eldiven yeniden başlamış
    // olabilir (sıra 0'dan başlar): o zaman her sırayı kabul et.
    bool taze = !mesajVar || simdi - sonMesaj > 1000 || (int16_t)(k.sira - sonSira) > 0;
    if (!taze) return false;
    mesajVar = true;
    sonMesaj = simdi;
    sonSira = k.sira;

    if (!k.arm) {
      if (arm) kes(paket::HAZIR);
      kapaliGordu = true;
      if (neden != paket::KALIBRASYON && neden != paket::SENSOR_YOK) neden = jumper ? paket::HAZIR : paket::JUMPER_YOK;
      return true;
    }
    if (arm) {
      if (!jumper) kes(paket::JUMPER_YOK);
      return true;
    }
    // ARM isteği
    if (!sensorHazir) neden = paket::KALIBRASYON;
    else if (!kapaliGordu) neden = paket::ONCE_KAPAT;
    else if (!jumper) neden = paket::JUMPER_YOK;
    else if (k.gaz != 0) neden = paket::GAZ_SIFIR_DEGIL;
    else { arm = true; neden = paket::ACIK; }
    return true;
  }

  // Her döngüde: mesaj kesildi mi, drone devrildi mi?
  void kontrol(uint32_t simdi, float pitch, float roll) {
    if (!arm) return;
    if (simdi - sonMesaj > ayar.FAILSAFE_MS) kes(paket::FAILSAFE);
    else if (fabsf(pitch) > ayar.DEVRILME || fabsf(roll) > ayar.DEVRILME) kes(paket::DEVRILDI);
  }

  void kes(paket::Neden n) {
    arm = false;
    neden = n;
    if (n != paket::HAZIR) kapaliGordu = false;   // kendiliğinden yeniden açılmasın
  }

 private:
  const Ayar& ayar;
  uint32_t sonMesaj = 0;
  bool kapaliGordu = false;      // açılıştan / kesmeden sonra "ARM kapalı" mesajı görüldü mü
};

}  // namespace drone
