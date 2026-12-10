# Kartlar (KiCad 10)

| Proje | Boyut | Durum |
|---|---|---|
| `eldiven/` | 56 × 44 mm, 4 montaj deliği | ERC 0, DRC 0 hata, 0 bağlantısız |
| `drone_karti/` | ~20,5 × 41 mm (orijinal kart ölçüsü) | **Prototip.** ERC 0. 1 bağlantı çizilmedi (ARM_SW: SW2 → U1 GPIO7), KiCad'de elle çizilecek |

Kullanıcı şemaları henüz elle doğrulamadı. Netlist pin pin kontrol edildi.

## Dosyalar

- `*/X.pdf`: şema.
- `*/cikti/bom.csv`: parça listesi. `cikti/yerlesim.csv`: dizgi yerleşim dosyası.
- `*/cikti/gerber/`: üretim dosyaları (bakır, maske, baskı, pasta, kenar, delik).
- `*/cikti/3d_top.png`, `3d_bottom.png`: kart görselleri.

**Drone kartının Gerber'ını üretime gönderme.** Bir bağlantısı eksik ve aşağıdaki varsayımlar doğrulanmadı.

## Varsayımlar (ölçülecek)

| Varsayım | Neden önemli |
|---|---|
| SuperMini sıralar arası 15,24 mm, kart 22,5 × 18 mm (satıcı bilgisi) | Yanlışsa modül deliklere oturmaz. Kumpasla ölç. |
| SuperMini anteni USB'nin ters ucunda | Antenin altı bakırsız bırakıldı |
| Drone kartı ~20,5 × 41 mm (25 kuruşla ölçüldü, ±1 mm) | Gövdeye sığma |
| Orijinal kartın vida delikleri ve motor kablo yönleri | Bilinmiyor, karta delik konmadı |
| Motor akımı ~1,5 A | Güç yolları 0,5 mm (0,8 mm sığmadı). Tam gaz akımı ölçülecek. |
| Eldiven pil konnektörü JST-PH 2,0 mm | Pile uymayabilir |
| OLED pin sırası GND-VCC-SCL-SDA | Bazı modüllerde VCC-GND; ters takılırsa OLED bozulur |

## Bilinçli bırakılan DRC uyarıları (drone)

- MPU6050 başlığı (U2) SuperMini'nin altında: başlık uçları kısa kesilmeli.
- Baskı yazısı çakışmaları.
- 2 termal kol uyarısı (R10, C1 tek kolla bağlı).

## Yeniden üretme

```
py hardware/sema_uret.py                                   # şemalar
"C:\Program Files\KiCad\10.0\bin\python.exe" hardware\pcb_uret.py eldiven     # yerleşim (kartın üzerine yazar!)
"C:\Program Files\KiCad\10.0\bin\python.exe" hardware\yol_ciz.py eldiven      # Freerouting ile yollar
```

Çıktılar `kicad-cli` ile:

```
kicad-cli sch export bom      --output cikti/bom.csv  X.kicad_sch
kicad-cli pcb export gerbers  --layers F.Cu,B.Cu,F.Mask,B.Mask,F.Silkscreen,B.Silkscreen,F.Paste,B.Paste,Edge.Cuts --output cikti/gerber/ X.kicad_pcb
kicad-cli pcb export drill    --output cikti/gerber/ X.kicad_pcb
kicad-cli pcb export pos      --format csv --units mm --output cikti/yerlesim.csv X.kicad_pcb
kicad-cli pcb render          --side top --output cikti/3d_top.png X.kicad_pcb
```
