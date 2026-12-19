"""Adim 1: Telefon egim verisini bilgisayara al.
Adim 2: Veriyi temizle (aci siniri, yumusatma, olu bolge).
Adim 3: ARM, gaz, yaw ve bilgisayarda sanal pist.
Calistir:  py server.py
Telefonda ve bilgisayarda ekranda yazan https adreslerini ac.
"""
import asyncio, datetime, ipaddress, json, math, os, shutil, socket, ssl, subprocess, sys, time
from pathlib import Path
from aiohttp import web, WSMsgType

PORT = 8443
HERE = Path(__file__).parent
UYGULAMA = HERE / "app"

# --- Adim 2 ayarlari: bunlarla oynayip farki gorebilirsin ---
MAKS_ACI = 30.0    # derece. Komut bunu asla gecmez.
OLU_BOLGE = 3.0    # derece. Bundan kucuk egim 0 sayilir.
YUMUSATMA = 0.10   # saniye. Buyurse daha sakin ama daha gecikmeli olur.
EGRI = 1.0         # 1 = dogrusal. 1'den buyukse ortada yumusak, ucta sert (ustel): acemi icin.
OLCEK = 1.0        # Egim bununla carpilir: rahat egim araligi kucuk olan biri 1'den buyuk yapar.

# --- Adim 3 ayarlari ---
# Iki asamali failsafe. Neden: kisa bir Wi-Fi takilmasi drone'u dusurmesin,
# ama gercek kopmada motorlar yine dursun.
DUZLE = 0.3        # saniye. Bu kadar veri gelmezse drone duz durur, gaz ayni kalir.
KES = 1.0          # saniye. Bu kadar veri gelmezse motorlar kesilir.
YAW_HIZI = 90.0    # derece/saniye. En yuksek donus hizi (dugme hep bunu kullanir).

# --- Telefonu cevirerek donus: ARM anindaki yon sifirdir ---
YON_OLU = 10.0     # derece. Bundan az cevirme donus sayilmaz.
YON_MAKS = 45.0    # derece. Bu kadar cevirince donus en yuksek hiza ulasir.


# --- Duz tutarak ARM ---
DUZ_SURE = 2       # saniye. Telefon bu kadar duz tutulunca motorlar acilir.
DUZ_ACI = 8.0      # derece. Bundan az egim "duz" sayilir.
ONCE_EGIK = 15.0   # derece. Duz tutmadan once telefon bu kadar egilmis olmali.
EL_TITREME = 0.2   # derece. Eldeki telefon her saniye en az bu kadar oynar, masadaki oynamaz.


def olay(yazi):
    """Onemli olaylari saatiyle yazar."""
    print(f"\n[{time.strftime('%H:%M:%S')}] {yazi}", flush=True)


def egim_coz(b, g):
    """Tarayicinin acilarini (beta, gamma) ziplamayan pitch ve roll'a cevirir.
    Neden: telefon yana 90 dereceyi gecince gamma +90'dan -90'a atlar ve drone
    aniden ters yone yatardi. Yukari yonu hesaplayinca bu atlama kaybolur."""
    b, g = math.radians(b), math.radians(g)
    saga, one, yukari = math.cos(b) * math.sin(g), math.sin(b), math.cos(b) * math.cos(g)
    yatay = math.hypot(saga, one)
    if yatay < 1e-9:
        return 0.0, 0.0
    toplam = math.degrees(math.atan2(yatay, yukari))    # duzden toplam sapma
    return toplam * one / yatay, toplam * saga / yatay


def yon_coz(a, b):
    """Telefonun ust kenarinin baktigi yon (derece, sola donunce artar).
    Telefon neredeyse dikse yon belirsizdir, None doner."""
    a, kb = math.radians(a), math.cos(math.radians(b))
    if abs(kb) < 0.3:
        return None
    return math.degrees(math.atan2(math.sin(a) * kb, math.cos(a) * kb))


def yon_donus(sapma):
    """Sifir yonunden sapmayi donus hizina cevirir (saga +)."""
    oran = (abs(sapma) - YON_OLU) / (YON_MAKS - YON_OLU)
    return math.copysign(max(0.0, min(1.0, oran)) * YAW_HIZI, sapma)


def sinirla(aci):
    return max(-MAKS_ACI, min(MAKS_ACI, aci))


def olu_bolge(aci):
    """Kucuk egimi 0 yapar. Kalani 0..MAKS_ACI arasina yayar.
    Neden yayiyoruz: yoksa komut 3 derecede 0'dan 3'e aniden ziplardi."""
    if abs(aci) <= OLU_BOLGE:
        return 0.0
    oran = (abs(aci) - OLU_BOLGE) / (MAKS_ACI - OLU_BOLGE)
    return math.copysign(oran ** EGRI * MAKS_ACI, aci)


class Eksen:
    """Tek eksenin (pitch veya roll) filtresi. Onceki degeri hatirlar."""

    def __init__(self):
        self.deger = None
        self.zaman = None

    def guncelle(self, ham, simdi):
        hedef = sinirla(ham)
        if self.deger is None:
            self.deger = hedef          # ilk olcum: yumusatacak gecmis yok
        else:
            # Yeni olcume dogru bir miktar yaklas. Miktar gecen sureye bagli,
            # cunku telefon verisi hep ayni hizda gelmiyor.
            k = 1 - math.exp(-(simdi - self.zaman) / YUMUSATMA)
            self.deger += k * (hedef - self.deger)
        self.zaman = simdi
        return olu_bolge(self.deger)


class Kumanda:
    """Telefondan gelen her seyi toplar, drone'a gidecek son komutu uretir.
    ARM karari burada verilir, telefonda degil: telefon donarsa ya da
    baglanti koparsa motorlari yine de kesebilmemiz gerekir."""

    def __init__(self):
        self.sahip = None               # kumandayi elinde tutan baglanti
        self.son = 0.0                  # son paketin zamani
        self.arm = False
        self.neden = "Telefon bekleniyor"
        self.kesildi = False            # veri kesildi, donmesi bekleniyor
        self.hareket_arm = True         # duz tutarak ARM acik mi?
        self.olcum_sifirla(0.0)
        self.sifirla()

    def olcum_sifirla(self, simdi):
        self.arm_zamani = simdi
        self.en_uzun = 0.0              # ARM'liyken iki paket arasi en uzun bosluk
        self.uzun_sayisi = 0            # 100 ms'yi gecen bosluk sayisi

    def sifirla(self):
        self.eksen_p, self.eksen_r = Eksen(), Eksen()
        self.pitch = self.roll = self.gaz = self.yaw = 0.0
        self.yon = None                 # telefonun son yonu
        self.sapma = 0.0                # ARM anindan beri ne kadar cevrildi (saga +)
        self.egildi = False             # duz tutmadan once egildi mi?
        self.duz = None                 # duz tutmanin basladigi zaman

    def durdur(self, neden):
        if self.arm:
            olay(f"MOTORLAR DURDU: {neden} | ARM suresi {self.son - self.arm_zamani:.1f} sn,"
                 f" en uzun bosluk {self.en_uzun * 1000:.0f} ms,"
                 f" 100 ms ustu {self.uzun_sayisi} kez")
            # Neden kapatiyoruz: durdurduktan sonra telefonu elde evirip cevirmek
            # motorlari yeniden aciyordu. Telefondaki dugmeyle geri acilir.
            self.hareket_arm = False
        self.arm = False
        self.neden = neden

    def canli(self, simdi):
        # Motorlar aciksa KES dolmadan baska bir baglanti kumandayi alamaz.
        sinir = KES if self.arm else DUZLE
        return self.sahip is not None and simdi - self.son <= sinir

    def kontrol(self, simdi):
        if not self.arm or simdi - self.son <= DUZLE:
            return
        if not self.kesildi:
            olay("VERI YOK: drone duz tutuluyor, gaz ayni")
            self.kesildi = True
        if not self.canli(simdi):
            self.durdur("Telefondan veri kesildi (failsafe)")

    def paket(self, kim, d, simdi):
        """Yeni olcum. Baska bir telefon/sekme kumandadaysa False doner."""
        # Once hepsini oku: paket bozuksa hicbir sey degismeden hata versin.
        b, g, gaz, yaw = (float(d[ad]) for ad in ("b", "g", "gaz", "yaw"))
        if not all(map(math.isfinite, (b, g, gaz, yaw))):
            raise ValueError("sayi degil")
        a = d.get("a")                  # yon sensoru yoksa bos gelir
        if a is not None:
            a = float(a)
            if not math.isfinite(a):
                raise ValueError("sayi degil")
        ara = float(d.get("ara", -1))   # telefonun kendi olctugu duraklama (ms)
        self.kontrol(simdi)             # once bak: bu paket cok mu gec geldi?
        if kim is not self.sahip:
            if self.canli(simdi):
                return False
            self.sahip = kim
            self.sifirla()
            self.neden = "Hazır, ARM bekleniyor"
        bosluk = simdi - self.son
        if self.kesildi:
            # Telefon da durakladiysa sorun telefonda, duraklamadiysa yoldadir.
            olay(f"VERI GERI GELDI: kesinti {bosluk * 1000:.0f} ms,"
                 f" telefonun kendi duraklamasi {ara:.0f} ms")
            self.kesildi = False
            if self.arm:
                # Drone su an duz. Eski egime ziplamasin, 0'dan yumusakca donsun.
                for eksen in (self.eksen_p, self.eksen_r):
                    eksen.deger, eksen.zaman = 0.0, simdi
        if self.arm:
            self.en_uzun = max(self.en_uzun, bosluk)
            self.uzun_sayisi += bosluk > 0.1
        self.son = simdi
        ham_pitch, ham_roll = egim_coz(b, g)
        self.pitch = self.eksen_p.guncelle(ham_pitch * OLCEK, simdi)
        self.roll = self.eksen_r.guncelle(ham_roll * OLCEK, simdi)
        self.gaz = max(0.0, min(100.0, gaz))
        yon = None if a is None else yon_coz(a, b)
        if yon is not None:
            if self.yon is not None:
                # Farklari topluyoruz: 359'dan 0'a gecis ya da yarim turdan
                # fazla cevirme donusu aniden ters yone atlatmasin.
                self.sapma -= (yon - self.yon + 180) % 360 - 180
            self.yon = yon
        if yaw:                         # yedek dugme basiliysa o gecerli
            self.yaw = max(-1.0, min(1.0, yaw)) * YAW_HIZI
        else:
            self.yaw = 0.0 if yon is None else yon_donus(self.sapma)
        self.duz_tutma(kim, b, g, math.hypot(ham_pitch, ham_roll), bosluk, simdi)
        return True

    def duz_tutma(self, kim, b, g, egim, bosluk, simdi):
        """Telefon 2 saniye duz tutulursa ARM ister. Yanlislikla acilmasin diye:
        durunca kapanir, once egilmesini ister, masadaki telefonu saymaz."""
        if self.arm or not self.hareket_arm:
            self.duz, self.egildi = None, False
            return
        if egim > ONCE_EGIK:
            self.egildi = True
        if egim > DUZ_ACI or not self.egildi or bosluk > DUZLE:
            self.duz = None
            return
        if self.duz is None:
            self.duz, self.duz_saniye, self.duz_olcum = simdi, 0, []
        self.duz_olcum.append((b, g))
        if simdi - self.duz < self.duz_saniye + 1:
            return
        # Bir saniye daha doldu: bu saniyede telefon elde miydi?
        oynama = max(max(x) - min(x) for x in zip(*self.duz_olcum))
        self.duz_saniye += 1
        self.duz_olcum = [(b, g)]
        if oynama < EL_TITREME:
            self.duz = None             # masada duruyor, bastan say
        elif self.duz_saniye >= DUZ_SURE:
            self.duz, self.egildi = None, False
            self.arm_iste(kim, simdi, "duz tutma")

    def arm_iste(self, kim, simdi, nasil="dugme"):
        self.kontrol(simdi)
        if kim is not self.sahip or not self.canli(simdi):
            if not self.arm:
                self.neden = "ARM olmadı: bu telefondan veri gelmiyor"
        elif self.gaz > 0:
            if not self.arm:
                self.neden = "ARM olmadı: önce gazı 0 yap"
        else:
            if not self.arm:
                self.olcum_sifirla(simdi)
                self.sapma = self.yaw = 0.0     # su anki yon artik sifir
                olay(f"ARM: motorlar acik ({nasil})")
            self.arm = True
            self.neden = "Motorlar açık"

    def komut(self, simdi):
        """Drone'a gidecek komut. ARM degilse gaz ve donus her zaman 0."""
        self.kontrol(simdi)
        duz = self.arm and self.kesildi     # 1. asama: veri yok, duz dur
        neden = self.neden
        if duz:
            neden = "Sinyal yok, düz tutuluyor"
        elif self.duz is not None and self.canli(simdi):
            neden = f"ARM için düz tut: {max(0.0, DUZ_SURE - (simdi - self.duz)):.1f} sn"
        return {"arm": self.arm, "neden": neden, "hareket_arm": self.hareket_arm,
                "pitch": 0.0 if duz else round(self.pitch, 2),
                "roll": 0.0 if duz else round(self.roll, 2),
                "gaz": self.gaz if self.arm else 0.0,
                "yaw": round(self.yaw, 1) if self.arm and not duz else 0.0,
                "sapma": round(self.sapma, 1) if self.arm else 0.0}


KUMANDA = Kumanda()


def yerel_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def sertifika_gecerli(cert_yol, ip):
    """Sertifika bu IP icin mi uretilmis ve suresi dolmamis mi?
    Neden: baska bir agda (ornegin telefonun hotspot'u) uretilen sertifika
    eski IP'yi tasir; Chrome uyarisi o zaman gereksiz yere ag degisince de cikar."""
    from cryptography import x509
    try:
        cert = x509.load_pem_x509_certificate(cert_yol.read_bytes())
        adresler = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
        ipler = adresler.get_values_for_type(x509.IPAddress)
        bitis = cert.not_valid_after_utc
    except (ValueError, x509.ExtensionNotFound):
        return False                    # bozuk ya da eksik: yenisini uret
    return (ipaddress.ip_address(ip) in ipler
            and bitis > datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7))


def sertifika_uret(ip):
    cert_yol, key_yol = HERE / "cert.pem", HERE / "key.pem"
    if cert_yol.exists() and key_yol.exists() and sertifika_gecerli(cert_yol, ip):
        return cert_yol, key_yol
    print(f"Sertifika {ip} icin yeniden uretiliyor (telefonda bir kez yine 'Devam et' demen gerekebilir).")
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    isim = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "telefon-drone")])
    simdi = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(isim).issuer_name(isim)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(simdi - datetime.timedelta(days=1))
        .not_valid_after(simdi + datetime.timedelta(days=365))
        .add_extension(x509.SubjectAlternativeName([
            x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.ip_address(ip)),
        ]), critical=False)
        .sign(key, hashes.SHA256())
    )
    key_yol.write_bytes(key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption()))
    cert_yol.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    return cert_yol, key_yol


def sayfa(dosya):
    async def ver(request):
        return web.Response(text=(HERE / dosya).read_text(encoding="utf-8"),
                            content_type="text/html",
                            headers={"Cache-Control": "no-store"})
    return ver


async def uygulamaya_git(request):
    raise web.HTTPFound("/app/")       # sondaki / olmazsa sayfadaki goreli yollar bozulur


def betik(dosya):
    async def ver(request):
        return web.FileResponse(dosya, headers={
            "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache"})
    return ver


def adb_yonlendir(adb):
    """USB'deki telefonlarin 8443 kapisini bu bilgisayara baglar (adb reverse)."""
    def calistir(*arg):
        return subprocess.run([adb, *arg], capture_output=True, text=True, timeout=10,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    kapi = f"tcp:{PORT}"
    for satir in calistir("devices").splitlines()[1:]:
        parca = satir.split()
        if len(parca) == 2 and parca[1] == "device":
            if kapi not in calistir("-s", parca[0], "reverse", "--list"):
                calistir("-s", parca[0], "reverse", kapi, kapi)
                print("\nUSB telefon yonlendirildi.")


async def usb_bekcisi(app):
    """Kablo cikip takilinca yonlendirme silinir; burada kendiliginden yenilenir."""
    adb = shutil.which("adb") or os.path.expandvars(
        r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")

    async def dongu():
        while True:
            try:
                await asyncio.to_thread(adb_yonlendir, adb)
            except (OSError, subprocess.SubprocessError):
                pass                    # telefon o an cikmis olabilir, yine dene
            await asyncio.sleep(2)

    gorev = asyncio.create_task(dongu()) if os.path.exists(adb) else None
    yield
    if gorev:
        gorev.cancel()


async def yayinla(ws, hz):
    """Guncel komutu saniyede hz kez karsi tarafa yollar."""
    try:
        while not ws.closed:
            await ws.send_json(KUMANDA.komut(time.perf_counter()))
            await asyncio.sleep(1 / hz)
    except ConnectionError:
        pass                            # karsi taraf gitti


async def ws_isle(request):
    """Telefon baglantisi: olcum alir, ARM durumunu geri bildirir."""
    ws = web.WebSocketResponse(heartbeat=5)     # cevap vermeyen baglantiyi kapat
    await ws.prepare(request)
    olay("Telefon baglandi.")
    gorev = asyncio.create_task(yayinla(ws, 10))
    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            simdi = time.perf_counter()
            try:
                d = json.loads(msg.data)
                tip = d.get("tip")
                kabul = tip is None and KUMANDA.paket(ws, d, simdi)
                if tip == "kamera":     # sadece kayit
                    olay("KAMERA: " + ascii(str(d["yazi"])[:200]))
                if tip == "hareket":    # sadece kayit: esikleri ayarlamak icin
                    ad = {1: "GAZ +", -1: "GAZ -"}.get(d["yon"], "sayilmadi")
                    olay(f"EL HAREKETI: {ad} | tepe {float(d['tepe']):.1f} m/s2,"
                         f" hiz {float(d['hiz']):.2f} m/s, gaz {float(d['gaz']):.0f}")
            except (ValueError, KeyError, TypeError, AttributeError):
                continue                # bozuk paket: yok say, baglantiyi koparma
            if tip == "arm":
                KUMANDA.arm_iste(ws, simdi)
            elif tip == "hareket_arm" and KUMANDA.sahip is ws:
                KUMANDA.hareket_arm = d.get("acik") is True
            elif tip == "dur":
                KUMANDA.durdur("ACİL DURDURMA: telefon sallandı" if d.get("salla")
                               else "Sayfa arka plana alındı" if d.get("arka")
                               else "Durduruldu, ARM bekleniyor")
            elif kabul:
                k = KUMANDA.komut(simdi)
                h = d.get("h")          # kameranin olctugu yukseklik (cm)
                h = f"{h:.0f}" if isinstance(h, (int, float)) else "-"
                print(f"\r{'ARM' if k['arm'] else '---'}"
                      f" HAM p={d['b']:6.1f} r={d['g']:6.1f}"
                      f" | KOMUT p={k['pitch']:5.1f} r={k['roll']:5.1f}"
                      f" gaz={k['gaz']:3.0f} yaw={k['yaw']:4.0f} sapma={k['sapma']:5.0f} h={h:>4} ",
                      end="", flush=True)
    finally:
        gorev.cancel()
        if KUMANDA.sahip is ws:
            KUMANDA.durdur("Telefon ayrıldı")
            KUMANDA.sahip = None
        olay("Telefon ayrildi.")
    return ws


async def izle(request):
    """Sanal drone sayfasinin baglantisi: sadece komutlari dinler."""
    ws = web.WebSocketResponse(heartbeat=5)
    await ws.prepare(request)
    gorev = asyncio.create_task(yayinla(ws, 50))
    try:
        async for _ in ws:
            pass
    finally:
        gorev.cancel()
    return ws


def main():
    sys.stdout.reconfigure(errors="replace")   # Turkce harf yazdirirken cokmesin
    ip = yerel_ip()
    cert, key = sertifika_uret(ip)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)
    app = web.Application()
    app.cleanup_ctx.append(usb_bekcisi)
    app.add_routes([
        web.get("/", sayfa("telefon.html")), web.get("/ws", ws_isle),
        web.get("/drone", sayfa("drone.html")), web.get("/izle", izle),
        web.get("/baglanti.js", betik(HERE / "baglanti.js")),
        # Ortak kodlar app/ klasorunde: tek cihaz uygulamasi da bunlari kullanir.
        *(web.get(f"/{ad}", betik(UYGULAMA / ad)) for ad in
          ("three.module.min.js", "hareket.js", "pid.js", "ucus.js", "pist.js", "kumanda.js")),
        # Tek cihaz uygulamasi (sunucusuz da calisir): https://<IP>:8443/app/
        web.get("/app", uygulamaya_git),
        web.get("/app/", sayfa(UYGULAMA / "index.html")),
        web.static("/app", UYGULAMA),
    ])
    print(f"Telefonda su adresi ac:  https://{ip}:{PORT}")
    print(f"Bilgisayarda sanal pist:  https://localhost:{PORT}/drone")
    print(f"Tek cihaz modu (telefonda):  https://{ip}:{PORT}/app/")
    print(f"Iki cihaz modu (bilgisayarda, QR'i telefonla okut):  https://{ip}:{PORT}/app/ekran.html")
    print("(Sertifika uyarisi cikarsa: Gelismis -> Devam et)")
    web.run_app(app, host="0.0.0.0", port=PORT, ssl_context=ctx, print=None)


if __name__ == "__main__":
    main()
