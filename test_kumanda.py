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


if __name__ == "__main__":
    unittest.main()
