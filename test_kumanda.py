"""Kumanda mantiginin testleri (telefon gerekmez).  Calistir:  py test_kumanda.py
Zamani elle verdigimiz icin 1 saniyelik kopma bile aninda denenir."""
import sys
import unittest

import server

sys.stdout.reconfigure(errors="replace")
DUZ = dict(b=0, g=0, a=100, gaz=0, yaw=0, ara=20)


class Telefon:
    """Saniyede 50 paket yollayan sahte telefon."""

    def __init__(self, **ek):
        self.K, self.t, self.d = server.Kumanda(), 100.0, dict(DUZ, **ek)
        self.K.paket(self, self.d, self.t)

    def yolla(self, sure=1.0, **ek):
        self.d.update(ek)
        for _ in range(round(sure / 0.02)):
            self.t += 0.02
            self.K.paket(self, self.d, self.t)
        return self.K.komut(self.t)

    def arm(self):
        self.K.arm_iste(self, self.t)
        return self.K.arm

    def sus(self, sure):
        self.t += sure
        return self.K.komut(self.t)


class ArmVeFailsafe(unittest.TestCase):
    def ucan(self):
        f = Telefon()
        self.assertTrue(f.arm())
        k = f.yolla(b=20, g=-20, gaz=60, yaw=1)
        self.assertTrue(k["arm"] and k["pitch"] > 10 and k["gaz"] == 60 and k["yaw"] == 90)
        return f

    def test_gaz_varken_arm_olmaz(self):
        f = Telefon(gaz=10)
        self.assertFalse(f.arm())

    def test_arm_degilken_gaz_ve_donus_sifir(self):
        k = Telefon().yolla(gaz=50, a=50)
        self.assertEqual((k["gaz"], k["yaw"]), (0, 0))

    def test_kisa_kesintide_duz_durur_sonra_surer(self):
        f = self.ucan()
        k = f.sus(0.4)
        self.assertTrue(k["arm"])
        self.assertEqual((k["pitch"], k["roll"], k["yaw"], k["gaz"]), (0, 0, 0, 60))
        self.assertFalse(f.K.paket(object(), DUZ, f.t))     # baska telefon giremez
        self.assertGreater(f.yolla()["pitch"], 10)

    def test_bir_saniyede_keser_ve_kapali_kalir(self):
        f = self.ucan()
        f.sus(0.5)
        k = f.sus(0.51)
        self.assertEqual((k["arm"], k["gaz"], k["yaw"]), (False, 0, 0))
        self.assertFalse(f.yolla()["arm"])

    def test_cok_gec_gelen_paket_motoru_acik_birakmaz(self):
        f = self.ucan()
        f.t += 1.5
        self.assertFalse(f.yolla(0.02)["arm"])

    def test_bozuk_paket_hicbir_seyi_degistirmez(self):
        f = self.ucan()
        once = f.K.komut(f.t)
        for a in (float("nan"), "x", [1]):
            with self.assertRaises((ValueError, TypeError)):
                f.K.paket(f, dict(f.d, a=a), f.t)
        self.assertEqual(f.K.komut(f.t), once)


class TelefonuCevirerekDonus(unittest.TestCase):
    """Tarayicida a (alpha) telefon SOLA donunce artar."""

    def armli(self, a=100):
        f = Telefon(a=a)
        self.assertTrue(f.arm())
        return f

    def test_arm_anindaki_yon_sifirdir(self):
        self.assertEqual(self.armli(a=237).yolla()["yaw"], 0)

    def test_saga_sola_ve_merkeze_donus(self):
        f = self.armli()
        self.assertGreater(f.yolla(a=70)["yaw"], 0)         # saga
        self.assertEqual(f.yolla(a=100)["yaw"], 0)
        self.assertLess(f.yolla(a=130)["yaw"], 0)           # sola

    def test_olu_bolge_ve_ust_sinir(self):
        f = self.armli()
        self.assertEqual(f.yolla(a=100 - server.YON_OLU)["yaw"], 0)
        self.assertEqual(f.yolla(a=100 - server.YON_MAKS - 20)["yaw"], server.YAW_HIZI)

    def test_360_sinirindan_gecerken_ziplamaz(self):
        f = self.armli(a=10)
        self.assertGreater(f.yolla(a=340)["yaw"], 0)        # 10 -> 340: 30 derece saga

    def test_180_dereceyi_gecince_ters_donmez(self):
        f = self.armli(a=100)
        for a in (50, 0, 310, 260):                         # toplam 200 derece saga
            k = f.yolla(a=a)
        self.assertEqual(k["yaw"], server.YAW_HIZI)

    def test_egmek_tek_basina_dondurmez(self):
        f = self.armli()
        self.assertEqual(f.yolla(b=30, g=30)["yaw"], 0)

    def test_telefon_yana_devrilince_yon_ziplamaz(self):
        # gamma 90'i gecince tarayici ayni durusu (a+180, 180-b, g-180) diye yazar.
        f = self.armli()
        f.yolla(b=5, g=89)
        self.assertEqual(f.yolla(a=280, b=175, g=-89)["yaw"], 0)

    def test_yedek_dugme_oncelikli(self):
        f = self.armli()
        self.assertEqual(f.yolla(a=40, yaw=-1)["yaw"], -server.YAW_HIZI)

    def test_yon_sensoru_yoksa_dugme_calisir(self):
        f = Telefon(a=None)
        self.assertTrue(f.arm())
        self.assertEqual(f.yolla()["yaw"], 0)
        self.assertEqual(f.yolla(yaw=1)["yaw"], server.YAW_HIZI)

    def test_yeniden_arm_yonu_yeniden_sifirlar(self):
        f = self.armli()
        self.assertGreater(f.yolla(a=60)["yaw"], 0)
        f.K.durdur("deneme")
        self.assertTrue(f.arm())
        self.assertEqual(f.yolla()["yaw"], 0)


class DuzTutarakArm(unittest.TestCase):
    def tut(self, f, sure, b=0.0, titreme=0.3):
        """Telefonu elde tutar: aci surekli biraz oynar."""
        for i in range(round(sure / 0.02)):
            k = f.yolla(0.02, b=b + titreme * (i // 10 % 2), g=0)
        return k

    def hazir(self):
        f = Telefon()
        self.tut(f, 0.5, b=40)
        return f

    def test_egip_iki_saniye_duz_tutunca_acilir(self):
        f = self.hazir()
        k = self.tut(f, 1.9)
        self.assertFalse(k["arm"])
        self.assertIn("düz tut", k["neden"])
        k = self.tut(f, 0.2)
        self.assertEqual((k["arm"], k["gaz"]), (True, 0))

    def test_once_egilmediyse_acilmaz(self):
        self.assertFalse(self.tut(Telefon(), 5)["arm"])

    def test_masadaki_telefon_acilmaz(self):
        f = self.hazir()
        self.assertFalse(self.tut(f, 10, titreme=0.05)["arm"])
        f.yolla(0.02, b=2)                                  # masaya bir kez carpildi
        self.assertFalse(self.tut(f, 5, titreme=0.05)["arm"])

    def test_arada_egilirse_bastan_sayar(self):
        f = self.hazir()
        self.tut(f, 1.5)
        self.tut(f, 0.1, b=12)
        self.assertFalse(self.tut(f, 1.5)["arm"])

    def test_veri_kesilirse_bastan_sayar(self):
        f = self.hazir()
        self.tut(f, 1.5)
        f.sus(0.6)
        self.assertFalse(self.tut(f, 1.5)["arm"])

    def test_gaz_varken_acilmaz(self):
        f = self.hazir()
        f.d["gaz"] = 10
        self.assertFalse(self.tut(f, 5)["arm"])

    def test_durunca_hareketle_arm_kapanir_dugmeyle_geri_acilir(self):
        f = self.hazir()
        self.assertTrue(self.tut(f, 2.1)["arm"])
        f.K.durdur("deneme")
        for _ in range(3):                                  # elde evirip cevirme
            self.tut(f, 1, b=40)
            k = self.tut(f, 4)
            self.assertEqual((k["arm"], k["hareket_arm"]), (False, False))
        f.K.hareket_arm = True
        self.assertFalse(self.tut(f, 4)["arm"])             # once egilmeli
        self.tut(f, 0.5, b=40)
        self.assertTrue(self.tut(f, 2.1)["arm"])

    def test_hareketle_arm_kapaliyken_dugme_calisir(self):
        f = Telefon()
        f.K.hareket_arm = False
        self.assertTrue(f.arm())

    def test_failsafe_sonrasi_kendiliginden_acilmaz(self):
        f = self.hazir()
        self.assertTrue(self.tut(f, 2.1)["arm"])
        self.assertFalse(f.sus(1.1)["arm"])
        self.assertFalse(self.tut(f, 10)["arm"])


class EgriVeOlcek(unittest.TestCase):
    """test_kumanda.js ile ayni sayilar: iki surum ayni kalmali."""

    def egimde(self, b, **ayar):
        eski = (server.EGRI, server.OLCEK)
        server.EGRI, server.OLCEK = ayar.get("EGRI", 1.0), ayar.get("OLCEK", 1.0)
        try:
            return Telefon().yolla(b=b)["pitch"]
        finally:
            server.EGRI, server.OLCEK = eski

    def test_egri(self):
        self.assertAlmostEqual(self.egimde(15), 13.33, delta=0.1)
        self.assertAlmostEqual(self.egimde(15, EGRI=2.0), 5.93, delta=0.1)
        self.assertAlmostEqual(self.egimde(45, EGRI=2.0), 30, delta=0.01)

    def test_olcek(self):
        self.assertAlmostEqual(self.egimde(20, OLCEK=1.5), 30, delta=0.01)
        self.assertLessEqual(self.egimde(40, OLCEK=1.5), server.MAKS_ACI)


if __name__ == "__main__":
    unittest.main()
