"""Adım 5: Tek eksenli PID simülasyonu.
Ortasından dönen bir çubuk ve iki ucunda birer motor var.
Çalıştır:  py pid_sim.py
"""
import math, random, time
from collections import deque

DT = 1 / 500            # saniye. Gerçek drone'da da döngü en az 500 Hz olacak.
GAZ = 50.0              # iki motorun ortak gücü (%)
MOTOR_GECIKME = 0.05    # saniye. Motor istenen hıza anında çıkamaz.
MOTOR_ETKI = 20.0       # motorlar arası her %1 fark kaç derece/sn² ivme yapar
SURTUNME = 0.3          # havanın dönüşü yavaşlatması
GYRO_GURULTU = 1.5      # derece/sn. Gerçek sensör de biraz titrer.
MAKS_ACI = 60.0         # çubuk burada takoza çarpar
MAKS_I = 15.0           # I en fazla bu kadar (%) güç ekleyebilir


class PID:
    """ESP32'ye taşıyacağımız kısım bu. Gerisi sadece simülasyon."""

    def __init__(self, kp, ki, kd):
        self.kp, self.ki, self.kd = kp, ki, kd
        self.i = 0.0

    def hesapla(self, hedef, aci, donus_hizi, dt):
        hata = hedef - aci
        p = self.kp * hata                      # hata büyükse güçlü düzelt
        # I: kalan hatayı zamanla biriktirir. Sınır koymazsak çubuk takılıyken
        # sonsuza kadar birikir, serbest kalınca hedefi çok aşardı.
        self.i += self.ki * hata * dt
        self.i = max(-MAKS_I, min(MAKS_I, self.i))
        if self.ki == 0:
            self.i = 0.0
        d = -self.kd * donus_hizi               # hızlı dönüyorsa frenle
        return p + self.i + d


class Cubuk:
    """Fizik. Artı açı = sağ uç aşağıda (telefondaki roll ile aynı yön)."""

    def __init__(self, tohum=None):
        self.rasgele = random.Random(tohum)
        self.aci = self.hiz = 0.0
        self.sol = self.sag = GAZ               # motorların o anki gücü (%)
        self.sag_verim = 1.0                    # 0.9 = sağ motor %10 zayıf

    def gyro(self):
        return self.hiz + self.rasgele.gauss(0, GYRO_GURULTU)

    def adim(self, duzeltme, dt):
        # Sağa yatmak için sol motor hızlanır, sağ motor yavaşlar.
        sol_istek = max(0.0, min(100.0, GAZ + duzeltme))
        sag_istek = max(0.0, min(100.0, GAZ - duzeltme))
        k = 1 - math.exp(-dt / MOTOR_GECIKME)
        self.sol += (sol_istek - self.sol) * k
        self.sag += (sag_istek - self.sag) * k
        ivme = MOTOR_ETKI * (self.sol - self.sag * self.sag_verim) - SURTUNME * self.hiz
        self.hiz += ivme * dt
        self.aci += self.hiz * dt
        if abs(self.aci) > MAKS_ACI:
            self.aci = math.copysign(MAKS_ACI, self.aci)
            self.hiz = 0.0


# Düğme adı, P, I, D, sağ motor zayıf mı, ne görmelisin
DERSLER = [
    ("1) Sadece P", 0.8, 0.0, 0.0, False,
     "Hedefe gider ama hep aşar. Sallanma giderek büyür: fren yok."),
    ("2) P + D", 0.8, 0.0, 0.16, False,
     "D frenliyor: biraz aşıp hedefte duruyor."),
    ("3) Zayıf motor", 0.8, 0.0, 0.16, True,
     "Sağ motor %10 zayıf. Çubuk sallanmıyor ama hedefin birkaç derece yanında kalıyor."),
    ("4) P + I + D", 0.8, 0.8, 0.16, True,
     "Aynı zayıf motor. I kalan hatayı birkaç saniyede kapatıyor."),
    ("5) Fazla I", 0.8, 6.0, 0.16, True,
     "I çok büyük: düzeltmeye geç kalıyor ve sallanma geri geliyor."),
    ("6) Optimize", 2.1, 2.6, 0.36, True,
     "pid_ayarla.py'nin bulduğu ayar. Aynı zayıf motor, 4. derse göre daha az aşma."),
]


def pencere():
    import tkinter as tk
    kok = tk.Tk()
    kok.title("PID simülasyonu")
    kok.configure(bg="#16202c")
    kok.resizable(False, False)
    G, Y1, Y2, SURE = 900, 250, 230, 6.0        # genişlik, yükseklikler, grafik süresi
    YAZI = {"bg": "#16202c", "fg": "#eeeeee", "font": ("Segoe UI", 11)}

    ust = tk.Canvas(kok, width=G, height=Y1, bg="#1d2a38", highlightthickness=0)
    ust.pack(padx=12, pady=(12, 6))
    grafik = tk.Canvas(kok, width=G, height=Y2, bg="#101820", highlightthickness=0)
    grafik.pack(padx=12, pady=6)
    aciklama = tk.Label(kok, wraplength=G, **YAZI)
    aciklama.pack(pady=4)

    ders_satiri = tk.Frame(kok, bg="#16202c")
    ders_satiri.pack(pady=4)
    ayar = tk.Frame(kok, bg="#16202c")
    ayar.pack(pady=4)

    def kaydirici(sutun, ad, alt, ust_sinir, adim):
        tk.Label(ayar, text=ad, **YAZI).grid(row=0, column=sutun)
        k = tk.Scale(ayar, from_=alt, to=ust_sinir, resolution=adim, orient="horizontal",
                     length=210, troughcolor="#34506a", highlightthickness=0, **YAZI)
        k.grid(row=1, column=sutun, padx=6)
        return k

    kp = kaydirici(0, "P (düzelt)", 0, 4, 0.05)
    ki = kaydirici(1, "I (kalan hatayı kapat)", 0, 8, 0.1)
    kd = kaydirici(2, "D (frenle)", 0, 0.6, 0.01)
    hedef = kaydirici(3, "Hedef açı", -30, 30, 1)
    zayif = tk.BooleanVar()

    d = {}                                      # simülasyonun o anki hali

    def sifirla():
        d.update(cubuk=Cubuk(), pid=PID(0, 0, 0), t=0.0, gecmis=deque(),
                 onceki=time.perf_counter(), birikim=0.0)

    def ders_sec(ders):
        _, p, i, dd, z, yazi = ders
        kp.set(p); ki.set(i); kd.set(dd); zayif.set(z); hedef.set(20)
        aciklama.config(text=yazi)
        sifirla()

    def durt():
        d["cubuk"].hiz += 150

    DUGME = {"font": ("Segoe UI", 11), "bg": "#335577", "fg": "white", "relief": "flat", "padx": 10, "pady": 5}
    for ders in DERSLER:
        tk.Button(ders_satiri, text=ders[0], command=lambda x=ders: ders_sec(x), **DUGME).pack(side="left", padx=4)
    alt_satir = tk.Frame(kok, bg="#16202c")
    alt_satir.pack(pady=(4, 12))
    tk.Button(alt_satir, text="Çubuğu dürt", command=durt, **DUGME).pack(side="left", padx=6)
    tk.Button(alt_satir, text="Baştan başlat", command=sifirla, **DUGME).pack(side="left", padx=6)
    tk.Checkbutton(alt_satir, text="Sağ motor %10 zayıf", variable=zayif, selectcolor="#335577",
                   activebackground="#16202c", activeforeground="white", **YAZI).pack(side="left", padx=6)

    def ciz():
        c = d["cubuk"]
        ust.delete("all")
        mx, my, r = G / 2, 125, 190
        def uc(aci, uzunluk):                   # ekranda y aşağı doğru büyür
            a = math.radians(aci)
            return uzunluk * math.cos(a), uzunluk * math.sin(a)
        hx, hy = uc(hedef.get(), r + 30)
        ust.create_line(mx - hx, my - hy, mx + hx, my + hy, fill="#ffbb55", dash=(6, 6), width=2)
        ust.create_polygon(mx, my, mx - 22, Y1, mx + 22, Y1, fill="#445566")
        x, y = uc(c.aci, r)
        ust.create_line(mx - x, my - y, mx + x, my + y, fill="#dddddd", width=10)
        ust.create_oval(mx - 8, my - 8, mx + 8, my + 8, fill="#ff6644", outline="")
        a = math.radians(c.aci)
        for yon, guc in ((-1, c.sol), (1, c.sag * c.sag_verim)):     # itki okları
            ox, oy = mx + yon * x, my + yon * y
            ust.create_line(ox, oy, ox + math.sin(a) * guc, oy - math.cos(a) * guc,
                            fill="#66ccff", width=5, arrow="last")
        ust.create_text(14, 14, anchor="nw", fill="#eeeeee", font=("Segoe UI", 12),
                        text=f"Açı: {c.aci:.1f}°\nHedef: {hedef.get()}°\nHata: {hedef.get() - c.aci:.1f}°")
        ust.create_text(G - 14, 14, anchor="ne", fill="#66ccff", font=("Segoe UI", 12), justify="right",
                        text=f"Sol motor komutu: %{c.sol:.0f}\nSağ motor komutu: %{c.sag:.0f}")

        grafik.delete("all")
        gy = lambda aci: Y2 / 2 - aci / MAKS_ACI * (Y2 / 2 - 8)
        for aci in (-40, -20, 0, 20, 40):
            grafik.create_line(40, gy(aci), G, gy(aci), fill="#2a3a4a")
            grafik.create_text(34, gy(aci), text=f"{aci}°", fill="#8899aa", anchor="e")
        bas = max(0.0, d["t"] - SURE)
        gx = lambda t: 40 + (t - bas) / SURE * (G - 40)
        if len(d["gecmis"]) > 1:
            grafik.create_line([n for t, _, h in d["gecmis"] for n in (gx(t), gy(h))], fill="#ffbb55", dash=(6, 4), width=2)
            grafik.create_line([n for t, a, _ in d["gecmis"] for n in (gx(t), gy(a))], fill="#66ff99", width=2)
        grafik.create_text(G - 10, 10, anchor="ne", fill="#8899aa", text="yeşil: açı   sarı: hedef   (son 6 saniye)")

    def dongu():
        simdi = time.perf_counter()
        # Pencere takılırsa geçen süreyi sınırla, yoksa simülasyon ileri zıplar.
        d["birikim"] += min(simdi - d["onceki"], 0.1)
        d["onceki"] = simdi
        c, pid = d["cubuk"], d["pid"]
        pid.kp, pid.ki, pid.kd = kp.get(), ki.get(), kd.get()
        c.sag_verim = 0.9 if zayif.get() else 1.0
        h = hedef.get()
        while d["birikim"] >= DT:
            c.adim(pid.hesapla(h, c.aci, c.gyro(), DT), DT)
            d["birikim"] -= DT
            d["t"] += DT
        d["gecmis"].append((d["t"], c.aci, h))
        while d["gecmis"][0][0] < d["t"] - SURE:
            d["gecmis"].popleft()
        ciz()
        kok.after(20, dongu)

    ders_sec(DERSLER[0])
    dongu()
    return kok, ders_sec


if __name__ == "__main__":
    pencere()[0].mainloop()
