# PCB yerleşimi: şemadan bağlantı listesini alır, footprint'leri karta yerleştirir,
# pinleri ağlara bağlar, kart kenarını ve vida deliklerini çizer. YOLLARI ÇİZMEZ.
# Kullanım (KiCad'in kendi Python'u gerekir, pcbnew modülü onda var):
#   "C:\Program Files\KiCad\10.0\bin\python.exe" hardware\pcb_uret.py eldiven
# Neden betik: yerleşim tek tabloda durur; şema değişince kart yeniden üretilir ve
# KiCad'in "şema ile kart aynı mı" denetimi (DRC --schematic-parity) yeniden çalıştırılır.
# Uyarı: var olan .kicad_pcb dosyasının ÜZERİNE YAZAR (elle çizilen yollar gider).
import os, subprocess, sys, tempfile
import pcbnew

KICAD = r"C:\Program Files\KiCad\10.0"
KUTUPHANE = os.path.join(KICAD, "share", "kicad", "footprints")
KLASOR = os.path.dirname(os.path.abspath(__file__))

# ---------------- yerleşim tabloları ----------------
# ref: (x mm, y mm, döndürme derece). Kart sol üst köşesi (0, 0), y aşağı doğru artar.
ELDIVEN = dict(
    kart=(56, 44),
    delikler=[(52.5, 3.5), (52.5, 40.5), (3.5, 40.5), (30, 40.5)],
    yer={
        # SuperMini: USB-C kart kenarında olsun ki kablo takılabilsin.
        'U1': (11, 13.5, 0),
        # GY-521 başlığı yatay (90°: pinler +x yönünde, x 25..43): modülün gövdesi
        # başlığın altına doğru (y 4..20) uzanır, o bölgeye başka parça konmadı.
        'U2': (25, 4, 90),
        # OLED ve gaz potu kabloyla bağlanır (elin üstüne ayrı yerleştirilir).
        'U3': (51, 24, 0),
        'RV1': (3.5, 28, 0),
        'C1': (9, 28, 0),
        # Düğmeler: DURDUR sağda, ARM'dan uzak (yanlışlıkla basılmasın, kolay bulunsun).
        'SW2': (26, 26, 0),
        'SW3': (38, 26, 0),
        'BT1': (13, 38, 0),
        'SW1': (21, 38, 0),
    },
)

# DRONE KARTI (PROTOTİP): orijinal ana kart ~20.5 x 41 mm (25 kuruş çapıyla ölçüldü, ±1 mm).
# Vida delikleri ve motor kablolarının geliş yönü bilinmiyor: delik yok, pedler kenarlarda.
# Üst yüz: SuperMini (üst yarı) + 4 motor sürücü kanalı (alt yarı, 2x2).
# Alt yüz ('B'): GY-521 başlığı SuperMini'nin altında (iki sıranın arasında; uçları üstte
# kısa kesilmeli), C1/C2 ve pil ölçüm bölücüsü.
def _drone_yer():
    yer = {
        'U1': (10.25, 12.95, 0),                  # USB-C üst kenarda
        'U2': (10.25, 3.0, 0, 'B'),               # MPU6050 başlığı, alt yüz
        'C1': (10.25, 27.5, 0, 'B'),
        'SW2': (6.3, 34.6, 0, 'B'),               # ARM jumper (SMD başlık), alt yüz
        'R9': (11.8, 32.4, 0, 'B'), 'R10': (15.6, 32.4, 0, 'B'),
        'C2': (11.8, 34.6, 0, 'B'), 'C3': (15.6, 34.6, 0, 'B'),
        # Alt kenar: pil ve güç anahtarı kabloları (pedler kenardan 0.5 mm içeride).
        'BT1': (1.5, 39.5, 0), 'SW1': (14.8, 39.5, 0),
    }
    # Motor pedleri yan kenarlarda: M1/M2 solda, M3/M4 sağda (her biri + ve - ucu, 4 mm arayla).
    for n, (x, y) in enumerate([(1.4, 24.6), (1.4, 31.6), (19.1, 24.6), (19.1, 31.6)], 1):
        yer[f'M{n}'] = (x, y, -90)
    # Kanal hücreleri (7.45 x 7.6 mm): MOSFET, 100 ohm, 100k, diyot.
    for n, (ox, oy) in enumerate([(2.8, 23.1), (2.8, 30.6), (10.25, 23.1), (10.25, 30.6)], 1):
        yer[f'Q{n}'] = (ox + 2.1, oy + 1.9, 0)
        yer[f'R{2 * n - 1}'] = (ox + 5.3, oy + 1.9, 90)
        yer[f'R{2 * n}'] = (ox + 6.3, oy + 5.7, 90)
        yer[f'D{n}'] = (ox + 2.5, oy + 5.4, 0)
    return yer

DRONE = dict(kart=(20.5, 41), delikler=[], yer=_drone_yer())
PROJELER = {'eldiven': ELDIVEN, 'drone_karti': DRONE}

# ---------------- bağlantı listesi ----------------
def sexpr(s):
    i, yigin = 0, [[]]
    while i < len(s):
        c = s[i]
        if c == '(':
            yigin.append([]); i += 1
        elif c == ')':
            x = yigin.pop(); yigin[-1].append(x); i += 1
        elif c.isspace():
            i += 1
        elif c == '"':
            j, b = i + 1, []
            while s[j] != '"':
                if s[j] == '\\': j += 1
                b.append(s[j]); j += 1
            yigin[-1].append(''.join(b)); i = j + 1
        else:
            j = i
            while s[j] not in '() \t\r\n': j += 1
            yigin[-1].append(s[i:j]); i = j
    return yigin[0][0]

def al(d, k):
    return next((x for x in d[1:] if isinstance(x, list) and x and x[0] == k), None)

def baglanti_listesi(sch):
    yol = os.path.join(tempfile.mkdtemp(), 'n.net')
    subprocess.run([os.path.join(KICAD, 'bin', 'kicad-cli.exe'), 'sch', 'export', 'netlist',
                    '--format', 'kicadsexpr', '-o', yol, sch], check=True, capture_output=True)
    t = sexpr(open(yol, encoding='utf-8').read())
    parcalar = {}
    for c in al(t, 'components')[1:]:
        fp = al(c, 'footprint')
        ac, ds = al(c, 'description'), al(c, 'datasheet')
        parcalar[al(c, 'ref')[1]] = (al(c, 'value')[1], fp[1] if fp else '', ac[1] if ac else '',
                                     ds[1] if ds and len(ds) > 1 else '')
    pinler = {}
    for n in al(t, 'nets')[1:]:
        ad = al(n, 'name')[1]
        for x in n[1:]:
            if isinstance(x, list) and x[0] == 'node':
                pinler[(al(x, 'ref')[1], al(x, 'pin')[1])] = ad
    return parcalar, pinler

# ---------------- kart ----------------
def mm(x, y):
    return pcbnew.VECTOR2I(pcbnew.FromMM(x), pcbnew.FromMM(y))

def footprint_yukle(lib_ad):
    lib, ad = lib_ad.split(':')
    yol = (os.path.join(KLASOR, PROJE, 'telefon_drone.pretty') if lib == 'telefon_drone'
           else os.path.join(KUTUPHANE, lib + '.pretty'))
    fp = pcbnew.FootprintLoad(yol, ad)
    if fp is None:
        sys.exit(f'footprint bulunamadı: {lib_ad}')
    fp.SetFPID(pcbnew.LIB_ID(lib, ad))
    return fp

def cizgi(kart, x1, y1, x2, y2, katman, kalinlik=0.1):
    s = pcbnew.PCB_SHAPE(kart)
    s.SetShape(pcbnew.SHAPE_T_SEGMENT)
    s.SetStart(mm(x1, y1)); s.SetEnd(mm(x2, y2))
    s.SetLayer(katman); s.SetWidth(pcbnew.FromMM(kalinlik))
    kart.Add(s)

PROJE = sys.argv[1] if len(sys.argv) > 1 else 'eldiven'
ayar = PROJELER[PROJE]
parcalar, pinler = baglanti_listesi(os.path.join(KLASOR, PROJE, PROJE + '.kicad_sch'))

eksik = set(parcalar) - set(ayar['yer'])
if eksik:
    sys.exit(f'yerleşim tablosunda olmayan parçalar: {sorted(eksik)}')

kart = pcbnew.BOARD()
aglar = {}
for ad in sorted(set(pinler.values())):
    n = pcbnew.NETINFO_ITEM(kart, ad)
    kart.Add(n); aglar[ad] = n

for ref, (deger, lib_ad, aciklama, belge) in sorted(parcalar.items()):
    fp = footprint_yukle(lib_ad)
    fp.SetReference(ref); fp.SetValue(deger)
    fp.SetField('Description', aciklama); fp.SetField('Datasheet', belge)
    fp.SetExcludedFromBOM(False)        # şemadaki her parça gerçek bir parça: BOM'a girsin
    x, y, d, *yuz = ayar['yer'][ref]
    fp.SetPosition(mm(x, y)); fp.SetOrientationDegrees(d)
    kart.Add(fp)                        # önce karta ekle: karta eklenmemiş parçayı çevirmek KiCad'i çökertiyor
    if yuz == ['B']:                    # alt yüz: x ekseninde aynala (y yönü aynı kalsın)
        fp.Flip(fp.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
    for pad in fp.Pads():
        ag = pinler.get((ref, pad.GetNumber()))
        if ag:
            pad.SetNet(aglar[ag])

for i, (x, y) in enumerate(ayar['delikler']):
    fp = footprint_yukle('MountingHole:MountingHole_2.2mm_M2')
    fp.SetReference(f'H{i + 1}'); fp.SetValue('M2')
    fp.SetBoardOnly(True)               # vida deliği şemada yok, yalnızca kartta
    fp.Reference().SetVisible(False)    # H1..H4 yazısı kart kenarına taşmasın
    fp.SetPosition(mm(x, y))
    kart.Add(fp)

w, h = ayar['kart']
for k in ((0, 0, w, 0), (w, 0, w, h), (w, h, 0, h), (0, h, 0, 0)):
    cizgi(kart, *k, pcbnew.Edge_Cuts)

cikti = os.path.join(KLASOR, PROJE, PROJE + '.kicad_pcb')
pcbnew.SaveBoard(cikti, kart)
print(f'{cikti}: {len(parcalar)} parça, {len(aglar)} ağ, kart {w}x{h} mm (yollar çizilmedi)')
