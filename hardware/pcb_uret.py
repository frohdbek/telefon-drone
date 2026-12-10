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
        # Her parça bağlı olduğu SuperMini pininin tarafında: pil ölçümü (GPIO1) solda,
        # ARM jumper'ı (GPIO7) sağda. Yoksa yollar birbirini çaprazlamak zorunda kalıyor.
        'SW2': (14.2, 34.6, 0, 'B'),              # ARM jumper (SMD başlık), alt yüz
        'R9': (4.7, 32.4, 0, 'B'), 'R10': (8.5, 32.4, 0, 'B'),
        'C2': (4.7, 34.6, 0, 'B'), 'C3': (8.5, 34.6, 0, 'B'),
        # Alt kenar: pil ve güç anahtarı kabloları (pedler kenardan 0.5 mm içeride).
        'BT1': (1.5, 39.5, 0), 'SW1': (14.8, 39.5, 0),
    }
    # Kanallar PWM pininin tarafında: M1 (GPIO0) ve M3 (GPIO3) SuperMini'nin sol sırasında,
    # M2 (GPIO6) ve M4 (GPIO10) sağ sırasında. Hangi motorun hangi kola gittiği yazılımda ayarlanır.
    # Motor pedleri yan kenarlarda (her biri + ve - ucu, 4 mm arayla).
    for n, (x, y) in enumerate([(1.4, 24.6), (19.1, 24.6), (1.4, 31.6), (19.1, 31.6)], 1):
        yer[f'M{n}'] = (x, y, -90)
    # Kanal hücreleri (7.45 x 7.6 mm): MOSFET, 100 ohm, 100k, diyot.
    for n, (ox, oy) in enumerate([(2.8, 23.1), (10.25, 23.1), (2.8, 30.6), (10.25, 30.6)], 1):
        yer[f'Q{n}'] = (ox + 2.1, oy + 1.9, 0)
        yer[f'R{2 * n - 1}'] = (ox + 5.3, oy + 1.9, 90)
        yer[f'R{2 * n}'] = (ox + 6.3, oy + 5.7, 90)
        yer[f'D{n}'] = (ox + 2.5, oy + 5.4, 0)
    return yer

# GND alt yüzde bakır alan: Freerouting dar kartta güç yollarını 0.15 mm'ye inceltiyordu.
# Bakır alan hem en geniş akım yolu (motor akımı GND'den döner) hem de diğer yollara yer açar.
# Anten: SuperMini'nin seramik anteni USB'nin ters ucunda (kartta y ~17-23). Altına bakır alan
# girmesin, yoksa ESP-NOW menzili düşer. (Yollar ve pinler girebilir.)
DRONE = dict(kart=(20.5, 41), delikler=[], yer=_drone_yer(), alanlar=[('GND', 'B.Cu')],
             bakirsiz=[(4.0, 17.0, 16.5, 23.0)])   # yanlarda GND köprüsü kalsın (alan ikiye bölünmesin)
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

# Bakır alanlar ve bakır alan yasak bölgeleri (anten altı). KiCad 10'un Python'unda birden çok
# alan ya da kural bölgesi eklemek kaydederken çöküyor; bu yüzden kaydedilen dosyanın sonuna
# doğrudan metin olarak eklenir. Doldurma yol_ciz.py'de kicad-cli ile yapılır.
def _poligon(x0, y0, x1, y1):
    return f'(polygon (pts (xy {x0} {y0}) (xy {x1} {y0}) (xy {x1} {y1}) (xy {x0} {y1})))'

if ayar.get('alanlar') or ayar.get('bakirsiz'):
    import uuid
    metin = open(cikti, encoding='utf-8').read().rstrip()
    assert metin.endswith(')')
    ek = ''
    for ag_adi, katman in ayar.get('alanlar', []):
        # Termal bağlantı: pedler alana ince kollarla bağlanır, lehimlemesi kolay olur.
        ek += (f'\t(zone (net "{ag_adi}") (layer "{katman}") (uuid "{uuid.uuid4()}") (name "{ag_adi}")'
               f' (hatch edge 0.5) (connect_pads (clearance 0.25)) (min_thickness 0.25) (filled_areas_thickness no)'
               f' (fill (thermal_gap 0.4) (thermal_bridge_width 0.4)) {_poligon(0, 0, w, h)})\n')
    for x0, y0, x1, y1 in ayar.get('bakirsiz', []):
        ek += (f'\t(zone (layers "F.Cu" "B.Cu") (uuid "{uuid.uuid4()}") (name "anten")'
               f' (hatch edge 0.5) (connect_pads (clearance 0)) (min_thickness 0.25) (filled_areas_thickness no)'
               f' (keepout (tracks allowed) (vias allowed) (pads allowed) (copperpour not_allowed) (footprints allowed))'
               f' (placement (enabled no) (sheetname "")) (fill (thermal_gap 0.5) (thermal_bridge_width 0.5))'
               f' {_poligon(x0, y0, x1, y1)})\n')
    open(cikti, 'w', encoding='utf-8').write(metin[:-1] + ek + ')\n')
