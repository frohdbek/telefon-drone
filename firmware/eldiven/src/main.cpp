// Eldiven yazılımı: el hareketini okur, telefondaki kurallarla komuta çevirir, ESP-NOW ile drone'a yollar.
// Kumanda ve hareket tanıma mantığı ../ortak/kumanda.h içinde ve bilgisayarda test edildi
// (eşikler app/kumanda.js ve app/hareket.js ile aynı, telefonla denenmişti).
// BU DOSYADAKİ DONANIM KISMI (pinler, sensör yönü, OLED, ESP-NOW) DONANIMDA DOĞRULANMADI.
//
// Kontroller (telefondakiyle aynı):
//   Eğim: elin öne/yana eğimi = drone'un hedef açısı (en fazla 30 derece).
//   Yaw: eli yatayda çevirmek; ARM anındaki yön sıfır, sapma dönüş HIZI verir.
//   Gaz: eli hızlıca yukarı/aşağı çekmek, her hareket %5 (ya da POT_VAR ile potansiyometre).
//   ARM: eli eğ, sonra 2 sn düz tut ya da ARM düğmesi. Drone'a bağlı değilken ARM yok.
//   Acil durdurma: DURDUR düğmesi ya da eli sertçe sallamak.
#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "paket.h"
#include "kumanda.h"

// ---------------- pinler (hardware/eldiven şeması) ----------------
const int SDA_PIN = 4, SCL_PIN = 5;
const int ARM_PIN = 3;                    // düğme GND'ye çeker (LOW = basılı), dahili pull-up
const int DURDUR_PIN = 7;
const int GAZ_PIN = 1;                    // isteğe bağlı potansiyometre
const bool POT_VAR = false;               // true: gaz potla; false: el hareketiyle (telefondaki gibi)

// ---------------- sensör ----------------
// Varsayım: MPU6050 elin sırtında, x = parmaklara doğru, y = sola, z = yukarı.
// Farklı takılırsa işaretleri değiştir; seri ekranda "öne eğince pitch +" olmalı.
const float EKSEN_X = 1, EKSEN_Y = 1, EKSEN_Z = 1;
const uint8_t MPU = 0x68;
const float IVME_LSB = 4096.0f;           // ±8 g (sallama 15 m/s²'yi rahat ölçsün)
const float JIRO_LSB = 65.5f;             // ±500 derece/sn
const float G = 9.81f;
const uint32_t DONGU_US = 5000;           // 200 Hz

Adafruit_SSD1306 ekran(128, 64, &Wire, -1);
bool ekranVar = false;

kumanda::Ayar ayar;
kumanda::Hareket hareketAyar;
kumanda::Kumanda kum(ayar);
kumanda::GazHareketi gazHareketi(hareketAyar);
kumanda::Sallama sallama(hareketAyar);
kumanda::YukariYon yukari;
float jiroSapma[3] = {0, 0, 0};

const uint8_t YAYIN[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};   // drone ilk eldivene kilitlenir
uint16_t sira = 0;

// Drone'dan gelen son durum (Wi-Fi görevinde yazılır).
portMUX_TYPE kilit = portMUX_INITIALIZER_UNLOCKED;
paket::Durum droneDurum{};
volatile bool durumYeni = false;
paket::Durum sonDurum{};
float armZamani = 0;

const char* NEDEN[] = {"Hazir", "Motorlar acik", "ARM jumper yok", "Once gazi 0 yap", "Once ARM kapat",
                       "Sinyal kesildi", "Devrildi", "Dusuk pil", "Sensor yok", "Kalibrasyon"};

// ---------------- MPU6050 ----------------
bool mpuYaz(uint8_t reg, uint8_t deger) {
  Wire.beginTransmission(MPU);
  Wire.write(reg); Wire.write(deger);
  return Wire.endTransmission() == 0;
}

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
    g[i] = yon[i] * h[i + 4] / JIRO_LSB - jiroSapma[i];
  }
  return true;
}

bool mpuBaslat() {
  return mpuYaz(0x6B, 0x00) && mpuYaz(0x1A, 0x03) && mpuYaz(0x1B, 0x08) && mpuYaz(0x1C, 0x10);
}

// Açılışta eldiven masada dururken jiroskobun sıfır hatasını ölç (yaw kaymasın).
void jiroKalibre() {
  float top[3] = {0, 0, 0}, a[3], g[3];
  int n = 0;
  for (int i = 0; i < 500; i++) {
    if (mpuOku(a, g)) { for (int k = 0; k < 3; k++) top[k] += g[k]; n++; }
    delay(2);
  }
  if (n) for (int k = 0; k < 3; k++) jiroSapma[k] = top[k] / n;
}

// ---------------- ESP-NOW ----------------
void alindi(const uint8_t* mac, const uint8_t* veri, int boy) {
  if (boy != sizeof(paket::Durum)) return;
  paket::Durum d;
  memcpy(&d, veri, sizeof d);
  if (d.anahtar != paket::ANAHTAR || d.surum != paket::SURUM) return;
  portENTER_CRITICAL(&kilit);
  droneDurum = d; durumYeni = true;
  portEXIT_CRITICAL(&kilit);
}

void komutYolla() {
  paket::Komut k{};
  k.anahtar = paket::ANAHTAR; k.surum = paket::SURUM;
  k.sira = ++sira;
  k.arm = kum.arm;
  k.pitch = (int16_t)lroundf(kum.pitch * 100);
  k.roll = (int16_t)lroundf(kum.roll * 100);
  k.yaw = (int16_t)lroundf(kum.yaw * 10);
  k.gaz = kum.arm ? (uint16_t)lroundf(kum.gaz * 10) : 0;   // ARM değilse gaz hep 0
  esp_now_send(YAYIN, (const uint8_t*)&k, sizeof k);
}

// ---------------- ekran ----------------
void ekranYaz(float simdi) {
  if (!ekranVar) return;
  ekran.clearDisplay();
  ekran.setTextColor(SSD1306_WHITE);
  ekran.setTextSize(2);
  ekran.setCursor(0, 0);
  ekran.print(kum.arm ? "ARM ACIK" : "KAPALI");
  ekran.setTextSize(1);
  ekran.setCursor(0, 20);
  ekran.printf("Gaz %%%d  %s", (int)kum.gaz, POT_VAR ? "(pot)" : "");
  ekran.setCursor(0, 31);
  if (kum.bagli(simdi)) ekran.printf("Drone bagli  Pil %.2fV", sonDurum.pil_mV / 1000.0f);
  else ekran.print("Drone yok");
  ekran.setCursor(0, 42);
  float kalan = kum.duzKalan(simdi);
  if (kalan >= 0) ekran.printf("ARM icin duz tut %.1f", kalan);
  else ekran.print(kum.neden);
  ekran.setCursor(0, 53);
  if (!kum.hareketArm && !kum.arm) ekran.print("Hareketle ARM kapali");
  else if (kum.bagli(simdi) && sonDurum.pil_mV && sonDurum.pil_mV < 3300) ekran.print("PIL DUSUK: indir");
  ekran.display();
}

// ---------------- kurulum ----------------
void setup() {
  pinMode(ARM_PIN, INPUT_PULLUP);
  pinMode(DURDUR_PIN, INPUT_PULLUP);
  Serial.begin(115200);
  Wire.begin(SDA_PIN, SCL_PIN, 400000);

  ekranVar = ekran.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (ekranVar) {
    ekran.clearDisplay(); ekran.setTextColor(SSD1306_WHITE); ekran.setTextSize(1);
    ekran.setCursor(0, 0); ekran.print("Kalibrasyon:\neldiveni kipirdatma");
    ekran.display();
  } else {
    Serial.println("OLED bulunamadi (0x3C), ekransiz devam");
  }
  if (!mpuBaslat()) Serial.println("HATA: MPU6050 cevap vermiyor");
  jiroKalibre();

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  esp_wifi_set_channel(paket::KANAL, WIFI_SECOND_CHAN_NONE);
  if (esp_now_init() != ESP_OK) Serial.println("HATA: ESP-NOW baslamadi");
  esp_now_register_recv_cb(alindi);
  esp_now_peer_info_t p{};
  memcpy(p.peer_addr, YAYIN, 6);
  p.channel = paket::KANAL; p.ifidx = WIFI_IF_STA; p.encrypt = false;
  esp_now_add_peer(&p);
  Serial.print("Eldiven MAC: "); Serial.println(WiFi.macAddress());
}

// ---------------- döngü (200 Hz) ----------------
uint32_t oncekiUs = 0, sonKomut = 0, sonEkran = 0, sonYazi = 0;
bool armOnceki = false;

void loop() {
  uint32_t simdiUs = micros();
  if (simdiUs - oncekiUs < DONGU_US) return;
  float dt = fminf((simdiUs - oncekiUs) / 1e6f, 0.05f);
  oncekiUs = simdiUs;
  uint32_t ms = millis();
  float simdi = ms / 1000.0f;

  // Drone'dan haber
  if (durumYeni) {
    portENTER_CRITICAL(&kilit);
    sonDurum = droneDurum; durumYeni = false;
    portEXIT_CRITICAL(&kilit);
    kum.droneHaberi(simdi);
    // Drone motorları kendisi kestiyse (failsafe, devrilme, jumper) eldiven de dursun,
    // yoksa eldiven "açık" yollamayı sürdürür ve drone bunu reddeder. ARM'dan hemen sonra
    // drone'un cevabı yolda olabilir: yarım saniye bekle.
    if (kum.arm && !sonDurum.arm && simdi - armZamani > 0.5f)
      kum.durdur(sonDurum.neden < sizeof(NEDEN) / sizeof(NEDEN[0]) ? NEDEN[sonDurum.neden] : "Drone durdu");
  }
  kum.kontrol(simdi);

  // Sensör
  float a[3], g[3];
  if (mpuOku(a, g)) {
    yukari.guncelle(g[0], g[1], g[2], a[0], a[1], a[2], dt);
    float p, r;
    kumanda::egimCoz(yukari.ux, yukari.uy, yukari.uz, p, r);
    float dikeyDonus = g[0] * yukari.ux + g[1] * yukari.uy + g[2] * yukari.uz;   // sola +
    kum.olcum(p, r, dikeyDonus, simdi);
    // Yer çekimsiz ivme (m/s²) ve dikey bileşeni
    float lx = (a[0] - yukari.ux) * G, ly = (a[1] - yukari.uy) * G, lz = (a[2] - yukari.uz) * G;
    float dikey = lx * yukari.ux + ly * yukari.uy + lz * yukari.uz;
    if (sallama.olc(lx, ly, lz, ms) && kum.arm) kum.durdur("Sallama: acil durdurma");
    if (!POT_VAR) {
      int yon = gazHareketi.olc(dikey, ms);
      if (yon == 1 || yon == -1) kum.gazDegistir(yon);
    }
  } else if (kum.arm) {
    kum.durdur("Sensor hatasi");
  }
  if (POT_VAR) kum.gazAyarla(analogRead(GAZ_PIN) / 4095.0f * 100);

  // Düğmeler: DURDUR basıldığı anda; ARM bırakılınca değil basılınca (tek sefer).
  if (digitalRead(DURDUR_PIN) == LOW && kum.arm) kum.durdur("DURDUR dugmesi");
  bool armBasili = digitalRead(ARM_PIN) == LOW;
  if (armBasili && !armOnceki) { kum.hareketArm = true; kum.armIste(simdi); }
  armOnceki = armBasili;

  static bool oncekiArm = false;
  if (kum.arm && !oncekiArm) armZamani = simdi;
  oncekiArm = kum.arm;

  if (ms - sonKomut >= 20) { sonKomut = ms; komutYolla(); }          // 50 Hz
  if (ms - sonEkran >= 200) { sonEkran = ms; ekranYaz(simdi); }       // 5 Hz
  if (ms - sonYazi >= 200) {
    sonYazi = ms;
    Serial.printf("arm=%d gaz=%3.0f pitch=%6.1f roll=%6.1f yaw=%6.1f drone=%d %s\n",
                  kum.arm, kum.gaz, kum.pitch, kum.roll, kum.yaw, kum.bagli(simdi), kum.neden);
  }
}
