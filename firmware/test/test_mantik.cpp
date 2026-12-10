// Firmware mantığının bilgisayarda testi (ESP32 gerekmez).
// Çalıştırma: g++ -std=c++17 -O1 -I../ortak test_mantik.cpp -o test_mantik && ./test_mantik
#include <stdio.h>
#include <math.h>
#include "drone_mantik.h"
#include "kumanda.h"

static int gecen = 0, kalan = 0;
#define KONTROL(kosul, ad) do { if (kosul) gecen++; else { kalan++; printf("KALDI: %s (satir %d)\n", ad, __LINE__); } } while (0)
static bool yakin(float a, float b, float t = 0.05f) { return fabsf(a - b) <= t; }

static paket::Komut komut(uint16_t sira, bool arm, uint16_t gaz = 0) {
  paket::Komut k{};
  k.anahtar = paket::ANAHTAR; k.surum = paket::SURUM; k.sira = sira; k.arm = arm; k.gaz = gaz;
  return k;
}

static void drone_guvenlik() {
  drone::Ayar ayar;
  drone::Guvenlik g(ayar);
  uint16_t s = 0;
  g.mesaj(komut(++s, true), 0, true);
  KONTROL(!g.arm && g.neden == paket::KALIBRASYON, "sensor hazir degilken ARM yok");
  g.sensorHazir = true; g.neden = paket::HAZIR;
  g.mesaj(komut(++s, true), 10, true);
  KONTROL(!g.arm && g.neden == paket::ONCE_KAPAT, "acilista once kapali gorulmeli");
  g.mesaj(komut(++s, false), 20, true);
  g.mesaj(komut(++s, true, 50), 30, true);
  KONTROL(!g.arm && g.neden == paket::GAZ_SIFIR_DEGIL, "gaz 0 degilse ARM yok");
  g.mesaj(komut(++s, true), 40, false);
  KONTROL(!g.arm && g.neden == paket::JUMPER_YOK, "jumper yoksa ARM yok");
  g.mesaj(komut(++s, true), 50, true);
  KONTROL(g.arm && g.neden == paket::ACIK, "kosullar tamsa ARM");

  // Eski / tekrar mesaj atılır.
  KONTROL(!g.mesaj(komut(s, false), 60, true) && g.arm, "ayni sira tekrar atilir");
  KONTROL(!g.mesaj(komut(s - 3, false), 60, true) && g.arm, "eski sira atilir");

  // Failsafe: 300 ms mesaj yok.
  g.kontrol(50 + 300, 0, 0);
  KONTROL(g.arm, "300 ms dolmadan kesilmez");
  g.kontrol(50 + 301, 0, 0);
  KONTROL(!g.arm && g.neden == paket::FAILSAFE, "300 ms sonra failsafe");
  g.mesaj(komut(++s, true), 400, true);
  KONTROL(!g.arm && g.neden == paket::ONCE_KAPAT, "baglanti donunce kendiliginden ARM yok");
  g.mesaj(komut(++s, false), 410, true);
  g.mesaj(komut(++s, true), 420, true);
  KONTROL(g.arm, "kapat-ac ile yeniden ARM");

  g.kontrol(430, 61, 0);
  KONTROL(!g.arm && g.neden == paket::DEVRILDI, "60 derece ustu devrilme");
  g.mesaj(komut(++s, false), 440, true);
  g.mesaj(komut(++s, true), 450, true);
  g.mesaj(komut(++s, true), 460, false);
  KONTROL(!g.arm && g.neden == paket::JUMPER_YOK, "ucarken jumper cikarsa kes");
  g.mesaj(komut(++s, false), 470, true);
  g.mesaj(komut(++s, true), 480, true);
  g.mesaj(komut(++s, false), 490, true);
  KONTROL(!g.arm && g.neden == paket::HAZIR, "eldiven kapali deyince durur");

  paket::Komut bozuk = komut(++s, true);
  bozuk.anahtar = 1;
  KONTROL(!g.mesaj(bozuk, 500, true), "yanlis anahtar yok sayilir");
  bozuk = komut(++s, true); bozuk.surum = 99;
  KONTROL(!g.mesaj(bozuk, 500, true), "yanlis surum yok sayilir");

  // Eldiven yeniden başladı (sıra 1'e döndü), 1 sn'den uzun aradan sonra kabul edilir.
  KONTROL(g.mesaj(komut(1, false), 3000, true), "uzun kopmadan sonra sira sifirlanabilir");
}

static void drone_karistirici() {
  float m[4];
  drone::karistir(50, 10, 0, 0, m);
  KONTROL(m[2] > m[0] && m[3] > m[1], "pitch+ (ileri): arka motorlar hizlanir");
  drone::karistir(50, 0, 10, 0, m);
  KONTROL(m[0] > m[1] && m[2] > m[3], "roll+ (saga): sol motorlar hizlanir");
  drone::karistir(50, 0, 0, 10, m);
  KONTROL(m[1] > m[0] && m[2] > m[3], "yaw+ (saga): saat tersi pervaneler hizlanir");
  drone::karistir(95, 0, 20, 0, m);
  KONTROL(m[0] == 100 && m[1] == 75, "cikti 0..100 arasinda kalir");
  drone::karistir(0, 0, 0, 0, m);
  KONTROL(m[0] == 0 && m[1] == 0 && m[2] == 0 && m[3] == 0, "gaz 0 duzeltme 0: motorlar durur");
}

static void drone_pid() {
  drone::PID p(2.1f, 2.6f, 0.36f, 15);
  KONTROL(yakin(p.hesapla(10, 0, 0, 0.002f, false), 21), "P: 10 derece hata -> %21");
  KONTROL(yakin(p.hesapla(0, 0, 100, 0.002f, false), -36), "D: donus hizini frenler");
  for (int i = 0; i < 10000; i++) p.hesapla(10, 0, 0, 0.002f, true);
  KONTROL(yakin(p.i, 15), "I 15'te sinirlanir");
}

static void eldiven_egim() {
  kumanda::Ayar A;
  float p, r, t = 20 / kumanda::DERECE;
  kumanda::egimCoz(0, 0, 1, p, r);
  KONTROL(yakin(p, 0) && yakin(r, 0), "duz el: 0,0");
  kumanda::egimCoz(-sinf(t), 0, cosf(t), p, r);
  KONTROL(yakin(p, 20) && yakin(r, 0), "one 20 derece egik");
  kumanda::egimCoz(0, sinf(t), cosf(t), p, r);
  KONTROL(yakin(p, 0) && yakin(r, 20), "saga 20 derece egik");
  kumanda::egimCoz(0, 1, -0.01f, p, r);
  KONTROL(r > 90, "yana 90'i gecince ziplamaz (roll 90 ustu)");
  // kumanda.js ile aynı değerler
  KONTROL(yakin(kumanda::oluBolge(3, A), 0) && yakin(kumanda::oluBolge(30, A), 30) && yakin(kumanda::oluBolge(-16.5f, A), -15),
          "olu bolge kumanda.js ile ayni");
  KONTROL(yakin(kumanda::yonDonus(10, A), 0) && yakin(kumanda::yonDonus(27.5f, A), 45) && yakin(kumanda::yonDonus(-60, A), -90),
          "yon donus kumanda.js ile ayni");
}

// 50 Hz ölçüm, elde hafif titreme.
static void tut(kumanda::Kumanda& k, float& t, float sure, float p, float titreme, bool drone = true) {
  for (float bitis = t + sure; t < bitis; t += 0.02f) {
    if (drone) k.droneHaberi(t);
    k.olcum(p + titreme * sinf(t * 70), 0, 0, t);
  }
}

static void eldiven_arm() {
  kumanda::Ayar A;
  {
    kumanda::Kumanda k(A); float t = 0;
    tut(k, t, 0.5f, 20, 0.3f); tut(k, t, 2.2f, 0, 0.3f);
    KONTROL(k.arm, "egip 2 sn duz tutunca ARM");
  }
  {
    kumanda::Kumanda k(A); float t = 0;
    tut(k, t, 2.5f, 0, 0.3f);
    KONTROL(!k.arm, "once egmeden ARM yok");
  }
  {
    kumanda::Kumanda k(A); float t = 0;
    tut(k, t, 0.5f, 20, 0.3f); tut(k, t, 2.2f, 0, 0);
    KONTROL(!k.arm, "masadaki (titremeyen) eldiven ARM olmaz");
  }
  {
    kumanda::Kumanda k(A); float t = 0;
    tut(k, t, 0.5f, 20, 0.3f, false); tut(k, t, 2.2f, 0, 0.3f, false);
    KONTROL(!k.arm, "drone yokken ARM yok");
  }
  {
    kumanda::Kumanda k(A); float t = 0;
    tut(k, t, 0.5f, 20, 0.3f); tut(k, t, 2.2f, 0, 0.3f);
    k.durdur("test");
    tut(k, t, 0.5f, 20, 0.3f); tut(k, t, 2.2f, 0, 0.3f);
    KONTROL(!k.arm && !k.hareketArm, "durdurduktan sonra hareketle yeniden ARM yok");
    k.armIste(t);
    KONTROL(k.arm, "dugmeyle yeniden ARM");
    k.gazDegistir(+1); k.gazDegistir(+1);
    KONTROL(yakin(k.gaz, 10), "iki hareket = %10 gaz");
    k.kontrol(t + 1.5f);
    KONTROL(!k.arm && k.gaz == 0, "drone haberi 1 sn gelmezse durur ve gaz 0");
  }
  {
    kumanda::Kumanda k(A); float t = 0;
    k.droneHaberi(0); k.olcum(0, 0, 0, 0); k.armIste(0);
    // ARM'lıyken sola 30 derece/sn ile 1 sn dön: sapma -30, dönüş hızı negatif (sola).
    for (int i = 1; i <= 50; i++) { t = i * 0.02f; k.droneHaberi(t); k.olcum(0, 0, 30, t); }
    KONTROL(yakin(k.sapma, -30, 0.7f) && k.yaw < 0, "sola cevirince sola donus");
  }
}

static void eldiven_hareket() {
  kumanda::Hareket H;
  {
    kumanda::GazHareketi g(H);
    int sonuc = kumanda::GazHareketi::SURUYOR;
    float t = 0;
    for (; t < 200; t += 5) g.olc(0, t);                       // el sakin
    for (float b = t; t < b + 150; t += 5) { int s = g.olc(8, t); if (s != 2) sonuc = s; }
    for (float b = t; t < b + 150; t += 5) { int s = g.olc(-8, t); if (s != 2 && sonuc == 2) sonuc = s; }
    KONTROL(sonuc == 1, "hizli yukari cekis = +1");
  }
  {
    kumanda::GazHareketi g(H);
    int sonuc = 2; float t = 0;
    for (; t < 200; t += 5) g.olc(0, t);
    for (float b = t; t < b + 20; t += 5) { int s = g.olc(10, t); if (s != 2) sonuc = s; }  // kısa darbe
    for (float b = t; t < b + 100; t += 5) { int s = g.olc(0, t); if (s != 2 && sonuc == 2) sonuc = s; }
    KONTROL(sonuc == 0, "kisa darbe (dokunma) sayilmaz");
  }
  {
    kumanda::Sallama s(H);
    bool durdu = false;
    for (int i = 0; i < 5; i++) durdu = s.olc(i % 2 ? -20.f : 20.f, 0, 0, i * 150.f) || durdu;
    KONTROL(durdu, "1 sn'de 5 ters darbe = acil durdurma");
  }
  {
    kumanda::Sallama s(H);
    bool durdu = false;
    for (int i = 0; i < 5; i++) durdu = s.olc(20, 0, 0, i * 150.f) || durdu;
    KONTROL(!durdu, "ayni yone darbeler sallama degil");
  }
  {
    kumanda::Sallama s(H);
    bool durdu = false;
    for (int i = 0; i < 5; i++) durdu = s.olc(i % 2 ? -20.f : 20.f, 0, 0, i * 400.f) || durdu;
    KONTROL(!durdu, "yavas darbeler sallama degil");
  }
}

static void yukari_yon() {
  kumanda::YukariYon u;
  float t = 20 / kumanda::DERECE;
  for (int i = 0; i < 500; i++) u.guncelle(0, 0, 0, -sinf(t), 0, cosf(t), 0.005f);
  float p, r;
  kumanda::egimCoz(u.ux, u.uy, u.uz, p, r);
  KONTROL(yakin(p, 20, 0.5f), "sabit eldiven: ivmeolcer egimini bulur");
  // Düzden başla, y ekseni etrafında 1 sn boyunca 20 derece/sn dön (öne eğilme yönü).
  kumanda::YukariYon v;
  v.guncelle(0, 0, 0, 0, 0, 1, 0.005f);
  v.GUVEN = 0;                                           // yalnız jiroskop
  for (int i = 0; i < 200; i++) v.guncelle(0, 20, 0, 0, 0, 1, 0.005f);
  kumanda::egimCoz(v.ux, v.uy, v.uz, p, r);
  // y (sol) ekseni etrafında + dönüş: x (ileri) aşağı iner = öne eğilme, pitch +.
  KONTROL(yakin(p, 20, 0.5f) && yakin(r, 0, 0.5f), "jiroskop donusunu dogru yonde izler");
}

int main() {
  drone_guvenlik();
  drone_karistirici();
  drone_pid();
  eldiven_egim();
  eldiven_arm();
  eldiven_hareket();
  yukari_yon();
  printf("%d gecti, %d kaldi\n", gecen, kalan);
  return kalan ? 1 : 0;
}
