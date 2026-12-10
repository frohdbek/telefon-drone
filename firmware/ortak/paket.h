// Eldiven <-> drone ESP-NOW mesajları. İki program da bu dosyayı kullanır: biçim değişirse
// SURUM'u artır, eski sürümle gelen mesaj yok sayılır (yanlış yorumlanıp motor dönmesin).
#pragma once
#include <stdint.h>

namespace paket {

constexpr uint32_t ANAHTAR = 0x54445231;   // "TDR1": başka ESP-NOW cihazlarının mesajı karışmasın
constexpr uint8_t SURUM = 1;
constexpr uint8_t KANAL = 1;               // Wi-Fi kanalı: ikisi aynı kanalda olmalı

// Eldivenden drone'a, saniyede 50 kez.
struct __attribute__((packed)) Komut {
  uint32_t anahtar;
  uint8_t surum;
  uint8_t arm;           // 1: motorlar açık olsun. Drone yine de kendi kurallarına bakar.
  uint16_t sira;         // her mesajda +1; drone eskiyi/tekrarı atar
  int16_t pitch;         // istenen açı, derece x100 (+ = öne eğil)
  int16_t roll;          // istenen açı, derece x100 (+ = sağa yat)
  int16_t yaw;           // istenen dönüş hızı, derece/sn x10 (+ = sağa dön)
  uint16_t gaz;          // 0..1000 (= %0..%100)
};

// Drone'un ARM'ı reddetme / kesme nedenleri (eldiven ekranında gösterilir).
enum Neden : uint8_t {
  HAZIR = 0,             // ARM bekleniyor
  ACIK = 1,              // motorlar açık
  JUMPER_YOK = 2,        // ARM jumper'ı takılı değil
  GAZ_SIFIR_DEGIL = 3,   // ARM için gaz 0 olmalı
  ONCE_KAPAT = 4,        // kopmadan/durdurmadan sonra eldiven önce ARM'ı kapatmalı
  FAILSAFE = 5,          // 300 ms mesaj gelmedi, motorlar kesildi
  DEVRILDI = 6,          // açı 60 dereceyi geçti, motorlar kesildi
  DUSUK_PIL = 7,         // pil kritik, motorlar kesildi
  SENSOR_YOK = 8,        // MPU6050 cevap vermiyor
  KALIBRASYON = 9,       // açılışta jiroskop ölçülüyor, drone kıpırdamamalı
};

// Drone'dan eldivene, saniyede 10 kez.
struct __attribute__((packed)) Durum {
  uint32_t anahtar;
  uint8_t surum;
  uint8_t arm;
  uint8_t neden;         // Neden
  uint8_t bos;
  uint16_t pil_mV;       // pil voltajı (milivolt)
  uint16_t son_sira;     // drone'un kabul ettiği son komutun sırası
};

}  // namespace paket
