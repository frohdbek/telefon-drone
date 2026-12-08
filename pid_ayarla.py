"""PID katsayılarını otomatik arar (pid_sim.py'deki çubuk için).
Çalıştır:  py pid_ayarla.py      (yarım dakika kadar sürebilir)

Yöntem: çok sayıda P, I, D üçlüsü dene, her birine ceza puanı ver,
en düşük cezalıyı seç, sonra onun etrafında küçük adımlarla iyileştir.
"""
import random
from collections import deque
import pid_sim as s

HEDEF, SURE, DURTME = 20.0, 6.0, 3.0    # derece, saniye, dürtme anı (saniye)

# Penceredeki simülasyon fazla kusursuz: sensör anında ve temiz ölçüyor.
# Bunları eklemeyince arama P'yi sonuna kadar açtı; gerçekte bu tehlikeli olur.
# İkisi de tahmin, gerçek drone'da ölçülmeli.
SENSOR_GECIKME = 0.010      # saniye (MPU6050 filtresi + hesap süresi)
TITRESIM = 8.0              # derece/sn (motor ve pervane titreşimi)

# (motor gücü çarpanı, motor gecikmesi, sağ motor verimi)
# Neden birden çok durum? Gerçek motoru tam bilmiyoruz. Tek duruma göre
# ayarlarsak, motor biraz farklı çıkınca drone sallanabilir.
DURUMLAR = [(1.0, 0.05, 1.0), (1.0, 0.05, 0.9), (1.3, 0.06, 0.9), (0.7, 0.05, 0.9), (1.0, 0.07, 1.0)]


def dene(kp, ki, kd, durum, tohum=1):
    """Bir uçuşu oynatır; açıların ve düzeltmelerin listesini verir."""
    guc, gecikme, verim = durum
    eski = s.MOTOR_ETKI, s.MOTOR_GECIKME
    s.MOTOR_ETKI, s.MOTOR_GECIKME = eski[0] * guc, gecikme
    try:
        cubuk, pid = s.Cubuk(tohum), s.PID(kp, ki, kd)
        cubuk.sag_verim = verim
        acilar, duzeltmeler = [], []
        adim = round(SENSOR_GECIKME / s.DT)
        olcumler = deque([(0.0, 0.0)] * adim)   # yoldaki, henüz ulaşmamış ölçümler
        for n in range(round(SURE / s.DT)):
            if n == round(DURTME / s.DT):
                cubuk.hiz += 150
            olcumler.append((cubuk.aci, cubuk.hiz + cubuk.rasgele.gauss(0, TITRESIM)))
            u = pid.hesapla(HEDEF, *olcumler.popleft(), s.DT)
            cubuk.adim(u, s.DT)
            acilar.append(cubuk.aci)
            duzeltmeler.append(u)
        return acilar, duzeltmeler
    finally:
        s.MOTOR_ETKI, s.MOTOR_GECIKME = eski


def olc(acilar):
    """Dürtmeden önceki kısım: (aşma, oturma süresi, kalan hata)."""
    ilk = acilar[:round(DURTME / s.DT)]
    asma = max(0.0, max(ilk) - HEDEF)
    disarida = [n for n, a in enumerate(ilk) if abs(a - HEDEF) > 1]     # ±1° bandı
    oturma = (disarida[-1] + 1) * s.DT if disarida else 0.0
    son = ilk[-round(0.5 / s.DT):]
    return asma, oturma, sum(son) / len(son) - HEDEF


def ceza(kp, ki, kd):
    toplam = 0.0
    for durum in DURUMLAR:
        acilar, u = dene(kp, ki, kd, durum)
        hata = sum(abs(a - HEDEF) for a in acilar) * s.DT       # hedeften uzak geçen süre
        titreme = sum(abs(b - a) for a, b in zip(u, u[1:])) / len(u)    # motoru yoran titreme
        asma, _, kalan = olc(acilar)
        toplam += hata + 0.3 * asma + 5 * abs(kalan) + 2 * titreme
    return toplam / len(DURUMLAR)


def ara(deneme=400, tohum=1):
    r = random.Random(tohum)
    adim = (0.05, 0.1, 0.01)            # kaydırıcıların adımları
    ust = (80, 80, 60)                  # kaydırıcıların sonu (adım sayısı)
    bellek = {}

    def puan(n):
        if n not in bellek:
            bellek[n] = ceza(*(a * k for a, k in zip(adim, n)))
        return bellek[n]

    # 1) Her yere bak  2) En iyinin komşularına geç, iyileşme bitince dur
    en_iyi = min((tuple(r.randint(0, m) for m in ust) for _ in range(deneme)), key=puan)
    for boy in (8, 4, 2, 1):
        while True:
            komsu = [tuple(max(0, min(ust[j], n + (yon * boy if i == j else 0))) for j, n in enumerate(en_iyi))
                     for i in range(3) for yon in (-1, 1)]
            aday = min(komsu, key=puan)
            if puan(aday) >= puan(en_iyi):
                break
            en_iyi = aday
    return tuple(round(a * k, 2) for a, k in zip(adim, en_iyi)), puan(en_iyi), len(bellek)


if __name__ == "__main__":
    print("Aranıyor...")
    bulunan, puani, sayi = ara()
    eski = (0.8, 0.8, 0.16)
    print(f"{sayi} ayar denendi. En iyisi: P={bulunan[0]} I={bulunan[1]} D={bulunan[2]}")
    print(f"Ceza puanı: eski {ceza(*eski):.1f} -> yeni {puani:.1f}\n")
    for ad, k in (("Eski", eski), ("Yeni", bulunan)):
        for durum in DURUMLAR:
            asma, oturma, kalan = olc(dene(*k, durum)[0])
            sure = f"{oturma:.2f} sn" if oturma < DURTME else "oturmadı"
            print(f"{ad}: güç x{durum[0]} gecikme {durum[1]} sağ motor {durum[2]:.0%}"
                  f" | aşma {asma:4.1f}° | oturma {sure} | kalan hata {kalan:+.1f}°")
