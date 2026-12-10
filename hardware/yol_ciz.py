# Otomatik yol çizimi: pcb_uret.py'nin yerleştirdiği kartı Freerouting ile yönlendirir.
# Kullanım (KiCad'in kendi Python'u), önce temiz kart:
#   "C:\Program Files\KiCad\10.0\bin\python.exe" hardware\pcb_uret.py eldiven
#   "C:\Program Files\KiCad\10.0\bin\python.exe" hardware\yol_ciz.py eldiven
# Akış: kalın yol kuralları (güç ağları) -> Specctra DSN -> Freerouting -> SES -> karta geri al.
# Freerouting yolu: %LOCALAPPDATA%\freerouting\cli\freerouting-cli.exe (v2.6.0, sağlama toplamı doğrulandı).
# Sonra mutlaka DRC çalıştır ve görüntüye bak: otomatik çizim "doğru" demek değildir.
import os, subprocess, sys, tempfile
import pcbnew

KLASOR = os.path.dirname(os.path.abspath(__file__))
FREEROUTING = os.path.join(os.environ['LOCALAPPDATA'], 'freerouting', 'cli', 'freerouting-cli.exe')

# Ağ sınıfları: (yol genişliği mm, aralık mm, via çapı mm, via deliği mm)
# Neden kalın: motorlar ve pil hattı amper mertebesinde akım çeker; ince yol ısınır ve
# voltaj düşümü yapar (pil zaten yük altında 3.35 V'a iniyor). 0.8 mm, 1 oz bakırda ~2.5 A taşır.
# Motor akımı henüz ölçülmedi: ölçüm 2 A'yı geçerse bu genişlikler yeniden düşünülmeli.
AYAR = {
    'eldiven': dict(varsayilan=(0.3, 0.2, 0.8, 0.4), guc=(0.5, 0.2, 0.8, 0.4),
                    guc_aglari=['+BATT', 'GND', '/VBAT_HAM']),
    # Drone: GND alt yüzde bakır alan (pcb_uret.py çizer).
    # Drone kartı 20.5 mm genişliğinde: 0.8 mm güç yolları sığmıyor (Freerouting 0.15'e inceltiyordu,
    # genişletince kısa devre oluyordu). 0.5 mm ~1.5 A taşır; motor akımı ölçülünce yeniden bakılmalı.
    'drone_karti': dict(varsayilan=(0.25, 0.2, 0.6, 0.3), guc=(0.5, 0.2, 0.6, 0.3),
                        guc_aglari=['+BATT', 'GND', '/VBAT_HAM', '/DRAIN_M1', '/DRAIN_M2',
                                    '/DRAIN_M3', '/DRAIN_M4'],
                        ),
}

def sinif(nc, w, c, vd, vk):
    nc.SetTrackWidth(pcbnew.FromMM(w)); nc.SetClearance(pcbnew.FromMM(c))
    nc.SetViaDiameter(pcbnew.FromMM(vd)); nc.SetViaDrill(pcbnew.FromMM(vk))
    return nc

proje = sys.argv[1] if len(sys.argv) > 1 else 'eldiven'
gecis = int(sys.argv[2]) if len(sys.argv) > 2 else (60 if proje == 'drone_karti' else 40)   # drone: 60 en iyi sonucu verdi
ayar = AYAR[proje]
yol = os.path.join(KLASOR, proje, proje + '.kicad_pcb')
kart = pcbnew.LoadBoard(yol)

# Yolu olan karta tekrar çizme: önce pcb_uret.py ile temiz kart üret. (Yolları Python'dan
# silmek KiCad 10'u çökertiyor.)
if len(kart.GetTracks()):
    sys.exit('Kartta zaten yol var: önce pcb_uret.py ile yeniden üret, sonra bu betiği çalıştır.')

CLI = os.path.join(r'C:\Program Files\KiCad\10.0\bin', 'kicad-cli.exe')
gecici = tempfile.mkdtemp()

def cli_ile_doldur():
    subprocess.run([CLI, 'pcb', 'drc', '--refill-zones', '--save-board', '-o', os.path.join(gecici, 'drc.rpt'), yol],
                   check=True, capture_output=True)

# GND bakır alanı pcb_uret.py'de çizilir. KiCad 10'un Python'unda alanı doldurmak (ZONE_FILLER),
# dolmamış alanla DSN dışa aktarmak ve yüklenmiş karta alan eklemek çöküyor; bu yüzden alan
# kicad-cli ile doldurulur ve kart yeniden yüklenir.
if len(kart.Zones()):
    cli_ile_doldur()
    kart = pcbnew.LoadBoard(yol)

ns = kart.GetDesignSettings().m_NetSettings
sinif(ns.GetDefaultNetclass(), *ayar['varsayilan'])
ns.SetNetclass('Guc', sinif(pcbnew.NETCLASS('Guc'), *ayar['guc']))
for ag in ayar['guc_aglari']:
    ns.SetNetclassPatternAssignment(ag, 'Guc')
ns.RecomputeEffectiveNetclasses()
for ag in kart.GetNetInfo().NetsByName().values():
    ag.SetNetClass(ns.GetEffectiveNetClass(ag.GetNetname()))

dsn, ses = os.path.join(gecici, proje + '.dsn'), os.path.join(gecici, proje + '.ses')
if not pcbnew.ExportSpecctraDSN(kart, dsn):
    sys.exit('DSN dışa aktarılamadı')
print('Freerouting çalışıyor...', flush=True)
r = subprocess.run([FREEROUTING, '-de', dsn, '-do', ses, '-mp', str(gecis)], capture_output=True, text=True)
son = [s for s in (r.stdout + r.stderr).splitlines() if 'unrouted' in s.lower() or 'completed' in s.lower()]
print('\n'.join(son[-5:]))
if not os.path.exists(ses):
    print(r.stdout[-3000:], r.stderr[-3000:])
    sys.exit('Freerouting sonuç üretmedi')
if not pcbnew.ImportSpecctraSES(kart, ses):
    sys.exit('SES içe aktarılamadı')
pcbnew.SaveBoard(yol, kart)
if len(kart.Zones()):                   # yollar eklendi: bakır alan onların etrafından yeniden dolsun
    cli_ile_doldur()
print(f'{yol}: {len(kart.GetTracks())} yol/via')
