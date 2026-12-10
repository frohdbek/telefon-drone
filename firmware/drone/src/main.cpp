// Drone kartı yazılımı: MPU6050 -> açı -> PID -> 4 motor (20 kHz PWM), komut eldivenden ESP-NOW ile.
// Karar mantığı (PID, karıştırma, ARM/failsafe) ../ortak/drone_mantik.h içinde ve bilgisayarda test edildi.
// BU DOSYADAKİ DONANIM KISMI (pinler, sensör yönü, PWM, ESP-NOW) DONANIMDA DOĞRULANMADI.
//
// İlk deneme PERVANESİZ yapılmalı. Sırası:
//  1. Seri ekranı aç (py -m platformio device monitor). Drone'u eğ: burnu aşağı -> pitch +,
//     sağ taraf aşağı -> roll +. Ters çıkarsa aşağıdaki EKSEN ayarlarını değiştir.
//  2. ARM jumper'ı takmadan eldivenle ARM dene: "jumper yok" demeli, motor dönmemeli.
//  3. Pervanesiz, jumper takılı: düşük gazda her motorun döndüğünü ve eğince doğru motorların
//     hızlandığını kontrol et. Eldiveni kapatınca 0,3 sn içinde motorlar durmalı.
#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include "paket.h"
#include "drone_mantik.h"

// ---------------- pinler (hardware/drone_karti şeması) ----------------
const int MOTOR_PIN[4] = {0, 6, 3, 10};  // M1..M4 (karıştırıcıdaki sıra, drone_mantik.h)
const int SDA_PIN = 4, SCL_PIN = 5;
const int PIL_PIN = 1;                    // 100k/100k bölücü: pin voltajı = pil / 2
const int ARM_JUMPER_PIN = 7;             // takılıyken GND'ye çeker (LOW = motorlara izin var)
const float PIL_BOLUCU = 2.0f;

// ---------------- PWM ----------------
// 20 kHz: insan kulağı duymaz (düşük frekansta motorlar vızıldar). 80 MHz / 20 kHz = 4000
// adım, yani en fazla 11 bit; 10 bit (1024 kademe) yeterli.
const uint32_t PWM_HZ = 20000;
const int PWM_BIT = 10;
const int PWM_MAKS = (1 << PWM_BIT) - 1;

// ---------------- sensör ----------------
// MPU6050 kartın ALT yüzünde: x ekseni etrafında 180 derece dönük, y ve z işaret değiştirir.
// Eksenlerin drone'un önüne göre yönü montajda belli olacak: seri ekranda kontrol et.
const float EKSEN_X = 1, EKSEN_Y = -1, EKSEN_Z = -1;
const uint8_t MPU = 0x68;
const float IVME_LSB = 4096.0f;           // ±8 g aralığı
const float JIRO_LSB = 65.5f;             // ±500 derece/sn aralığı
const float ACI_GUVEN = 0.02f;            // tamamlayıcı filtre: her adımda ivmeölçere bu kadar yaklaş

const uint32_t DONGU_US = 2000;           // 500 Hz
const float DERECE = 57.29578f;

drone::Ayar ayar;
drone::Guvenlik guvenlik(ayar);
drone::PID pidP(ayar.KP, ayar.KI, ayar.KD, ayar.MAKS_I);
drone::PID pidR(ayar.KP, ayar.KI, ayar.KD, ayar.MAKS_I);

float pitch = 0, roll = 0;               // derece (+ = burun aşağı, + = sağa yatık)
float jiroSapma[3] = {0, 0, 0};           // açılışta ölçülen jiroskop sıfır hatası
float pil_mV = 0;
paket::Komut komut{};                     // en son kabul edilen komut

// ESP-NOW alıcısı Wi-Fi görevinde çalışır; döngüyle çakışmasın diye kilitli kopya.
portMUX_TYPE kilit = portMUX_INITIALIZER_UNLOCKED;
paket::Komut gelen{};
volatile bool yeniVar = false;
uint8_t eldivenMac[6];
bool eslesti = false;                     // ilk geçerli eldivene kilitlenir (yeniden başlatana kadar)

// ---------------- MPU6050 ----------------
bool mpuYaz(uint8_t reg, uint8_t deger) {
  Wire.beginTransmission(MPU);
  Wire.write(reg); Wire.write(deger);
  return Wire.endTransmission() == 0;
}

// İvme (g) ve dönüş hızı (derece/sn), drone eksenlerinde.
bool mpuOku(float a[3], float g[3]) {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(MPU, (uint8_t)14) != 14) return false;
  int16_t h[7];
  for (int i = 0; i < 7; i++) h[i] = (Wire.read() << 8) | Wire.read();
  const float yon[3] = {EKSEN_X, EKSEN_Y, EKSEN_Z};
  for (int i = 0; i < 3; i++) {
    a[i] = yon[i] * h[i] / IVME_LSB;
    g[i] = yon[i] * h[i + 4] / JIRO_LSB;   // h[3] sıcaklık
  }
  return true;
}

bool mpuBaslat() {
  return mpuYaz(0x6B, 0x00)      // uykudan uyandır
      && mpuYaz(0x1A, 0x03)      // DLPF ~44 Hz: motor titreşimini süzer (CLAUDE.md: DLPF açık)
      && mpuYaz(0x1B, 0x08)      // jiroskop ±500 derece/sn
      && mpuYaz(0x1C, 0x10);     // ivme ±8 g
}

// Jiroskobun durağanken gösterdiği değer sıfır sayılır. Drone kıpırdarsa baştan ölçer.
void jiroKalibre() {
  for (;;) {
    float top[3] = {0, 0, 0}, enAz = 1e9, enCok = -1e9, a[3] = {0, 0, 1}, g[3];
    const int N = 1000;
    int n = 0;
    for (int i = 0; i < N; i++) {
      if (mpuOku(a, g)) {
        for (int k = 0; k < 3; k++) top[k] += g[k];
        enAz = fminf(enAz, g[0] + g[1] + g[2]); enCok = fmaxf(enCok, g[0] + g[1] + g[2]);
        n++;
      }
      delay(2);
    }
    if (n > N / 2 && enCok - enAz < 6) {          // kıpırdamadı
      for (int k = 0; k < 3; k++) jiroSapma[k] = top[k] / n;
      float ilk = atan2f(-a[0], a[2]) * DERECE;
      pitch = ilk; roll = atan2f(a[1], a[2]) * DERECE;
      return;
    }
    Serial.println("Kalibrasyon: drone kipirdadi, tekrar olculuyor");
  }
}

// ---------------- motorlar ----------------
void motorlariYaz(const float m[4]) {
  for (int k = 0; k < 4; k++) ledcWrite(k, (uint32_t)(m[k] / 100.0f * PWM_MAKS));
}

// ---------------- ESP-NOW ----------------
void alindi(const uint8_t* mac, const uint8_t* veri, int boy) {
  if (boy != sizeof(paket::Komut)) return;
  paket::Komut k;
  memcpy(&k, veri, sizeof k);
  if (k.anahtar != paket::ANAHTAR || k.surum != paket::SURUM) return;
  portENTER_CRITICAL(&kilit);
  if (!eslesti) { memcpy(eldivenMac, mac, 6); eslesti = true; }
  if (memcmp(mac, eldivenMac, 6) == 0) { gelen = k; yeniVar = true; }
  portEXIT_CRITICAL(&kilit);
}

bool eldivenEklendi = false;
void durumYolla() {
  if (!eslesti) return;
  if (!eldivenEklendi) {
    esp_now_peer_info_t p{};
    memcpy(p.peer_addr, eldivenMac, 6);
    p.channel = paket::KANAL;
    p.ifidx = WIFI_IF_STA;
    p.encrypt = false;
    eldivenEklendi = esp_now_add_peer(&p) == ESP_OK;
    if (!eldivenEklendi) return;
  }
  paket::Durum d{};
  d.anahtar = paket::ANAHTAR; d.surum = paket::SURUM;
  d.arm = guvenlik.arm; d.neden = guvenlik.neden;
  d.pil_mV = (uint16_t)pil_mV; d.son_sira = guvenlik.sonSira;
  esp_now_send(eldivenMac, (const uint8_t*)&d, sizeof d);
}

// ---------------- kurulum ----------------
void setup() {
  // Önce motorları kapat: açılışta pinler boşta kalırsa 100k direnç zaten gate'i GND'de tutar.
  for (int k = 0; k < 4; k++) {
    ledcSetup(k, PWM_HZ, PWM_BIT);
    ledcAttachPin(MOTOR_PIN[k], k);
    ledcWrite(k, 0);
  }
  pinMode(ARM_JUMPER_PIN, INPUT_PULLUP);
  analogReadResolution(12);
  Serial.begin(115200);

  Wire.begin(SDA_PIN, SCL_PIN, 400000);
  if (!mpuBaslat()) {
    guvenlik.neden = paket::SENSOR_YOK;
    Serial.println("HATA: MPU6050 cevap vermiyor (kablolar, 0x68 adresi?)");
  }

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  esp_wifi_set_channel(paket::KANAL, WIFI_SECOND_CHAN_NONE);
  if (esp_now_init() != ESP_OK) Serial.println("HATA: ESP-NOW baslamadi");
  esp_now_register_recv_cb(alindi);
  Serial.print("Drone MAC: "); Serial.println(WiFi.macAddress());

  if (guvenlik.neden != paket::SENSOR_YOK) {
    Serial.println("Kalibrasyon: drone'u kipirdatma (2 sn)");
    jiroKalibre();
    guvenlik.sensorHazir = true;
    guvenlik.neden = paket::HAZIR;
  }
}

// ---------------- döngü (500 Hz) ----------------
uint32_t oncekiUs = 0, sonDurum = 0, sonPil = 0, sonYazi = 0;

void loop() {
  uint32_t simdiUs = micros();
  if (simdiUs - oncekiUs < DONGU_US) return;
  float dt = (simdiUs - oncekiUs) / 1e6f;
  if (dt > 0.02f) dt = 0.02f;                       // ilk tur ya da takılma
  oncekiUs = simdiUs;
  uint32_t simdi = millis();
  bool jumper = digitalRead(ARM_JUMPER_PIN) == LOW;

  // Yeni komut
  if (yeniVar) {
    paket::Komut k;
    portENTER_CRITICAL(&kilit);
    k = gelen; yeniVar = false;
    portEXIT_CRITICAL(&kilit);
    if (guvenlik.mesaj(k, simdi, jumper)) komut = k;
  }

  // Açı: jiroskopu topla, ivmeölçerle yavaşça düzelt (tamamlayıcı filtre).
  float a[3], g[3];
  bool okundu = guvenlik.sensorHazir && mpuOku(a, g);
  if (okundu) {
    for (int k = 0; k < 3; k++) g[k] -= jiroSapma[k];
    pitch += g[1] * dt;                             // y ekseni (sol) etrafında + = burun aşağı
    roll += g[0] * dt;                              // x ekseni (ileri) etrafında + = sağ aşağı
    float boy = sqrtf(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    if (boy > 0.8f && boy < 1.2f) {                 // yalnızca ivme ~1 g iken (titreşim/manevra değil)
      pitch += ACI_GUVEN * (atan2f(-a[0], a[2]) * DERECE - pitch);
      roll += ACI_GUVEN * (atan2f(a[1], a[2]) * DERECE - roll);
    }
  } else if (guvenlik.arm) {
    guvenlik.kes(paket::SENSOR_YOK);                // sensörü kaybettik: uçmaya devam edemeyiz
  }

  guvenlik.kontrol(simdi, pitch, roll);

  float m[4] = {0, 0, 0, 0};
  if (guvenlik.arm) {
    float gaz = komut.gaz / 10.0f;
    bool iAcik = gaz > ayar.I_GAZ_ALTI;
    float p = drone::sinirla(pidP.hesapla(komut.pitch / 100.0f, pitch, g[1], dt, iAcik),
                             -ayar.MAKS_DUZELTME, ayar.MAKS_DUZELTME);
    float r = drone::sinirla(pidR.hesapla(komut.roll / 100.0f, roll, g[0], dt, iAcik),
                             -ayar.MAKS_DUZELTME, ayar.MAKS_DUZELTME);
    float yawHizi = -g[2];                          // z (yukarı) etrafında + = sola; sağa + istiyoruz
    float y = drone::sinirla(ayar.YAW_KP * (komut.yaw / 10.0f - yawHizi), -ayar.MAKS_YAW, ayar.MAKS_YAW);
    drone::karistir(gaz, p, r, y, m);
  } else {
    pidP.sifirla(); pidR.sifirla();
  }
  motorlariYaz(m);

  // Pil: 20 Hz ölç, yumuşat.
  if (simdi - sonPil >= 50) {
    sonPil = simdi;
    float olcum = analogReadMilliVolts(PIL_PIN) * PIL_BOLUCU;
    pil_mV = pil_mV == 0 ? olcum : pil_mV + 0.1f * (olcum - pil_mV);
  }
  if (simdi - sonDurum >= 100) { sonDurum = simdi; durumYolla(); }
  if (simdi - sonYazi >= 200) {
    sonYazi = simdi;
    Serial.printf("arm=%d neden=%d pitch=%6.1f roll=%6.1f pil=%4.0fmV jumper=%d\n",
                  guvenlik.arm, guvenlik.neden, pitch, roll, pil_mV, jumper);
  }
}
