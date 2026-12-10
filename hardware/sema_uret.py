# KiCad 10 şema üretici: drone kartı ve eldiven kartı.
# Bağlantılar: her pinin ucuna kısa tel + net etiketi / güç sembolü.
# Kullanım: py hardware/sema_uret.py   (hardware/drone_karti ve hardware/eldiven klasörlerini yeniden yazar)
# Neden betik: şemayı elle çizmek yerine bağlantılar burada tek yerde, okunur halde durur;
# değişiklik yapıp yeniden üretmek ve ERC/netlist kontrolünü tekrarlamak kolay olur.
import math, os, re, shutil, sys, uuid

LIBDIR = r"C:\Program Files\KiCad\10.0\share\kicad\symbols"
# KiCad'in kullanıcı belgelerine kurduğu boş proje şablonu (KiCad 10, Windows: Belgeler\KiCad\10.0).
TEMPLATE_PRO = os.path.join(os.path.expanduser("~"), "Documents", "KiCad", "10.0", "template", "default", "default.kicad_pro")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))

# ---------------- S-ifade ayrıştırıcı ----------------
class Q(str):  # tırnaklı dize (ham, tırnaklarıyla)
    pass

TOK = re.compile(r'\s*(\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+)')

def parse(text):
    stack, cur = [], []
    for m in TOK.finditer(text):
        t = m.group(1)
        if t == '(':
            stack.append(cur); cur = []
        elif t == ')':
            done = cur; cur = stack.pop(); cur.append(done)
        elif t.startswith('"'):
            cur.append(Q(t))
        else:
            cur.append(t)
    return cur[0]

def dump(x, ind=0):
    if not isinstance(x, list):
        return str(x)
    if all(not isinstance(e, list) for e in x):
        return '(' + ' '.join(str(e) for e in x) + ')'
    tab = '\t' * (ind + 1)
    head = [str(e) for e in x if not isinstance(e, list)]
    # sırayı koru
    parts, out = [], '('
    first = True
    s = '('
    for e in x:
        if isinstance(e, list):
            s += '\n' + tab + dump(e, ind + 1)
        else:
            s += ('' if first else ' ') + str(e)
        first = False
    return s + '\n' + '\t' * ind + ')'

def q(s):
    return Q('"' + s.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n') + '"')

def unq(s):
    return s[1:-1] if isinstance(s, Q) else s

def find(lst, key):
    return [e for e in lst if isinstance(e, list) and e and e[0] == key]

def uid():
    return str(uuid.uuid4())

# ---------------- kütüphane ----------------
_libcache = {}
def lib(name):
    if name not in _libcache:
        with open(os.path.join(LIBDIR, name + '.kicad_sym'), encoding='utf-8') as f:
            tree = parse(f.read())
        _libcache[name] = {unq(e[1]): e for e in find(tree, 'symbol')}
    return _libcache[name]

def flatten(libname, symname, table=None):
    table = table or lib(libname)
    s = table[symname]
    ext = find(s, 'extends')
    if not ext:
        res = [e for e in s]
        res[1] = q(symname)
        return res
    parent = flatten(libname, unq(ext[0][1]), table)
    pname = unq(parent[1])
    child_props = {unq(p[1]): p for p in find(s, 'property')}
    res = ['symbol', q(symname)]
    for e in parent[2:]:
        if isinstance(e, list) and e[0] == 'property':
            res.append(child_props.pop(unq(e[1]), e))
        elif isinstance(e, list) and e[0] == 'symbol':
            sub = list(e)
            sub[1] = q(unq(e[1]).replace(pname + '_', symname + '_', 1))
            res.append(sub)
        else:
            res.append(e)
    # alt semboller özelliklerden sonra gelmeli
    props_extra = list(child_props.values())
    idx = next(i for i, e in enumerate(res) if isinstance(e, list) and e[0] == 'symbol')
    res[idx:idx] = props_extra
    return res

def pins_of(sym):
    name = unq(sym[1])
    pins = {}
    for sub in find(sym, 'symbol'):
        u, s = unq(sub[1]).rsplit('_', 2)[1:]
        if u not in ('0', '1') or s not in ('0', '1'):
            continue
        for p in find(sub, 'pin'):
            at = find(p, 'at')[0]
            nm = unq(find(p, 'name')[0][1])
            num = unq(find(p, 'number')[0][1])
            pins[num] = dict(x=float(at[1]), y=float(at[2]), a=float(at[3]), name=nm, num=num)
    return pins

# ---------------- footprint'ler ----------------
# SMD 0805: elle lehimlenebilir en küçük rahat boy; drone'da ağırlık önemli.
FP_R = 'Resistor_SMD:R_0805_2012Metric'
FP_C = 'Capacitor_SMD:C_0805_2012Metric'
FP_CP = 'Capacitor_SMD:CP_Elec_6.3x5.4'
FP_DIYOT = 'Diode_SMD:D_SOD-123'          # B5819W: 1N5819'un SMD hali (DO-41 drone kartına sığmıyor)
FP_MOTOR = 'Connector_Wire:SolderWire-0.15sqmm_1x02_P4mm_D0.5mm_OD1.5mm'   # ince motor kablosu
FP_KABLO = 'Connector_Wire:SolderWire-0.25sqmm_1x02_P4.2mm_D0.65mm_OD1.7mm'   # motor/anahtar kabloları karta lehimlenir
FP_PIL = 'Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical'                # ÖLÇÜLECEK: pilin gerçek konnektörü
FP_JUMPER = 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical'
FP_JUMPER_SMD = 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical_SMD_Pin1Left'   # drone: alt yüze, yer yok
FP_POT = 'Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical'          # pot kabloyla bağlanır
FP_DUGME = 'Button_Switch_THT:SW_PUSH_6mm'
FP_OLED = 'Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical'

# ---------------- özel semboller ----------------
F = '(effects (font (size 1.27 1.27)))'
FH = '(hide yes) (effects (font (size 1.27 1.27)))'

def custom_symbol(name, ref, value, desc, left, right, half_w, fp=''):
    n = max(len(left), len(right))
    top = (n - 1) * 2.54 / 2
    h = top + 2.54
    pins_txt = ''
    num = 1
    for side, lst in (('L', left), ('R', right)):
        for i, (pn, ptype) in enumerate(lst):
            y = round(top - i * 2.54, 2)
            x = -(half_w + 5.08) if side == 'L' else (half_w + 5.08)
            a = 0 if side == 'L' else 180
            pins_txt += (f'(pin {ptype} line (at {x} {y} {a}) (length 5.08) '
                         f'(name "{pn}" {F}) (number "{num}" {F}))')
            num += 1
    txt = (f'(symbol "{name}" (pin_names (offset 1.016)) (exclude_from_sim no) (in_bom yes) (on_board yes)'
           f'(property "Reference" "{ref}" (at 0 {h + 1.27} 0) {F})'
           f'(property "Value" "{value}" (at 0 {-(h + 1.27)} 0) {F})'
           f'(property "Footprint" "{fp}" (at 0 0 0) {FH})'
           f'(property "Datasheet" "" (at 0 0 0) {FH})'
           f'(property "Description" "{desc}" (at 0 0 0) {FH})'
           f'(symbol "{name}_0_1" (rectangle (start {-half_w} {h}) (end {half_w} {-h}) '
           f'(stroke (width 0.254) (type default)) (fill (type background))))'
           f'(symbol "{name}_1_1" {pins_txt}))')
    return parse(txt)

CUSTOM = {
    'ESP32-C3_SuperMini': custom_symbol(
        'ESP32-C3_SuperMini', 'U', 'ESP32-C3_SuperMini',
        'ESP32-C3 SuperMini modulu (USB-C yukarida). Pin sirasini kartin arkasindan dogrula.',
        [('5V', 'power_in'), ('GND', 'power_in'), ('3V3', 'power_out'), ('GPIO4', 'bidirectional'),
         ('GPIO3', 'bidirectional'), ('GPIO2', 'bidirectional'), ('GPIO1', 'bidirectional'), ('GPIO0', 'bidirectional')],
        [('GPIO5', 'bidirectional'), ('GPIO6', 'bidirectional'), ('GPIO7', 'bidirectional'), ('GPIO8', 'bidirectional'),
         ('GPIO9', 'bidirectional'), ('GPIO10', 'bidirectional'), ('GPIO20', 'bidirectional'), ('GPIO21', 'bidirectional')],
        7.62, 'telefon_drone:ESP32-C3_SuperMini'),
    'GY-521_MPU6050': custom_symbol(
        'GY-521_MPU6050', 'U', 'GY-521_MPU6050',
        'GY-521 MPU6050 ivme+jiroskop modulu, I2C adres 0x68 (AD0 bos/GND).',
        [('VCC', 'power_in'), ('GND', 'power_in'), ('SCL', 'input'), ('SDA', 'bidirectional'),
         ('XDA', 'bidirectional'), ('XCL', 'bidirectional'), ('AD0', 'input'), ('INT', 'output')],
        [], 5.08, 'Connector_PinHeader_2.54mm:PinHeader_1x08_P2.54mm_Vertical'),
    'OLED_SSD1306_I2C': custom_symbol(
        'OLED_SSD1306_I2C', 'U', 'OLED_SSD1306_I2C',
        '0.96 inc SSD1306 OLED, I2C adres 0x3C. Pin sirasi saticiya gore degisir (GND-VCC ya da VCC-GND): modulun uzerindeki yaziyla dogrula.',
        [('GND', 'power_in'), ('VCC', 'power_in'), ('SCL', 'input'), ('SDA', 'bidirectional')],
        [], 5.08, FP_OLED),
}

def get_sym(lib_id):
    libn, sn = lib_id.split(':')
    if libn == 'telefon_drone':
        return [e for e in CUSTOM[sn]]
    return flatten(libn, sn)

# ---------------- şema oluşturucu ----------------
GND_LIKE = {'GND': 270}        # sembol gövdesinin döndürmesiz yönü (görsel açı)
UP_LIKE = {'+BATT': 90, '+3V3': 90}

def rot(px, py, r):
    c, s = round(math.cos(math.radians(r))), round(math.sin(math.radians(r)))
    return px * c - py * s, px * s + py * c

def snap(v):
    return round(round(v / 1.27) * 1.27, 2)

class Sheet:
    def __init__(self, project, paper, title, comments):
        self.project, self.paper, self.title, self.comments = project, paper, title, comments
        self.uuid = uid()
        self.libsyms = {}
        self.items = []
        self.pwr = 0
        self.flg = 0

    def _instance(self, lib_id, x, y, r, ref, value, props_pos, hide_value=False, fp=None, val_pos=None, vjust=None):
        if lib_id not in self.libsyms:
            s = get_sym(lib_id)
            s[1] = q(lib_id)
            self.libsyms[lib_id] = s
        s = self.libsyms[lib_id]
        pins = pins_of_lib(s)
        rx, ry = props_pos
        vx, vy = val_pos or (rx, snap(ry + 2.54))
        fa = (-r) % 360   # alan yazıları sembolle birlikte döner: yatay kalsın
        fpval = fp if fp is not None else next((unq(p[2]) for p in find(s, 'property') if unq(p[1]) == 'Footprint'), '')
        ds = next((unq(p[2]) for p in find(s, 'property') if unq(p[1]) == 'Datasheet'), '')
        desc = next((unq(p[2]) for p in find(s, 'property') if unq(p[1]) == 'Description'), '')
        is_pwr = ref.startswith('#')
        just = '' if is_pwr else ' (justify left)'
        vj = f' (justify {vjust})' if vjust else just
        txt = (f'(symbol (lib_id "{lib_id}") (at {x} {y} {r}) (unit 1) (exclude_from_sim no) (in_bom {"no" if is_pwr else "yes"}) '
               f'(on_board {"no" if is_pwr else "yes"}) (dnp no) (uuid "{uid()}")'
               f'(property "Reference" "{ref}" (at {rx} {ry} {fa}) {"(hide yes) " if is_pwr else ""}(effects (font (size 1.27 1.27)){just}))'
               f'(property "Value" {q(value)} (at {vx} {vy} {fa}) {"(hide yes) " if hide_value else ""}(effects (font (size 1.27 1.27)){vj}))'
               f'(property "Footprint" {q(fpval)} (at {x} {y} 0) {FH})'
               f'(property "Datasheet" {q(ds)} (at {x} {y} 0) {FH})'
               f'(property "Description" {q(desc)} (at {x} {y} 0) {FH})'
               + ''.join(f'(pin "{n}" (uuid "{uid()}"))' for n in pins) +
               f'(instances (project "{self.project}" (path "/{self.uuid}" (reference "{ref}") (unit 1)))))')
        self.items.append(parse(txt))
        return pins

    def power(self, net, x, y, out_angle):
        self.pwr += 1
        base = GND_LIKE.get(net, UP_LIKE.get(net))
        r = (out_angle - base) % 360
        # değer yazısını sembolün ucunun ötesine, yatay koy
        L = 4.32
        if out_angle == 0:
            vp, vj = (x + L, y), 'left'
        elif out_angle == 180:
            vp, vj = (x - L, y), 'right'
        elif out_angle == 90:
            vp, vj = (x, y - L - 0.5), None
        else:
            vp, vj = (x, y + L + 0.5), None
        self._instance(f'power:{net}', x, y, r, f'#PWR{self.pwr:02d}', net, (x, y), val_pos=vp, vjust=vj)

    def flag(self, net, x, y):
        """Güç sembolü + PWR_FLAG (ERC için: bu net bir kaynaktan besleniyor)."""
        self.power(net, x, y, 270 if net == 'GND' else 90)
        self.wire(x, y, x + 12.7, y)
        self.flg += 1
        self._instance('power:PWR_FLAG', x + 12.7, y, 0, f'#FLG{self.flg:02d}', 'PWR_FLAG', (x + 12.7, y - 7.62))

    def wire(self, x1, y1, x2, y2):
        self.items.append(parse(f'(wire (pts (xy {x1} {y1}) (xy {x2} {y2})) (stroke (width 0) (type solid)) (uuid "{uid()}"))'))

    def label(self, name, x, y, a):
        j = {0: 'left bottom', 90: 'left bottom', 180: 'right bottom', 270: 'right bottom'}[a]
        self.items.append(parse(f'(label {q(name)} (at {x} {y} {a}) (effects (font (size 1.27 1.27)) (justify {j})) (uuid "{uid()}"))'))

    def nc(self, x, y):
        self.items.append(parse(f'(no_connect (at {x} {y}) (uuid "{uid()}"))'))

    def text(self, s, x, y, size=1.27, bold=False):
        b = ' (bold yes)' if bold else ''
        self.items.append(parse(f'(text {q(s)} (exclude_from_sim no) (at {x} {y} 0) (effects (font (size {size} {size}){b}) (justify left top)) (uuid "{uid()}"))'))

    def part(self, lib_id, ref, value, x, y, r=0, conn=None, ref_at=None, fp=None):
        """conn: {pin numarası veya adı: net adı | None (boş)}"""
        s = get_sym(lib_id)
        pins = pins_of(s)
        if ref_at is None:
            ref_at = (snap(x + 5.08), snap(y - 1.27))
        self._instance(lib_id, x, y, r, ref, value, ref_at, fp=fp)
        byname = {}
        for p in pins.values():
            byname.setdefault(p['name'], p)
        for key, net in (conn or {}).items():
            p = pins.get(key) or byname[key]
            ox, oy = rot(p['x'], p['y'], r)
            px, py = round(x + ox, 2), round(y - oy, 2)
            out = int((p['a'] + 180 + r) % 360)
            if net is None:
                self.nc(px, py); continue
            dx, dy = round(math.cos(math.radians(out))), -round(math.sin(math.radians(out)))
            # yan pinlerde + beslemeleri daha uzağa al ki yan yana semboller çakışmasın
            stub = 12.7 if (out in (0, 180) and net in UP_LIKE) else 2.54
            ex, ey = round(px + dx * stub, 2), round(py + dy * stub, 2)
            self.wire(px, py, ex, ey)
            if net in GND_LIKE or net in UP_LIKE:
                self.power(net, ex, ey, out)
            else:
                self.label(net, ex, ey, out)

    def save(self, path):
        tb = (f'(title_block (title {q(self.title)}) (date "2026-12-09") (rev "0.1")'
              + ''.join(f'(comment {i + 1} {q(c)})' for i, c in enumerate(self.comments)) + ')')
        doc = (['kicad_sch', ['version', '20260306'], ['generator', Q('"eeschema"')], ['generator_version', Q('"10.0"')],
                ['uuid', self.uuid], ['paper', Q(f'"{self.paper}"')], parse(tb),
                ['lib_symbols'] + list(self.libsyms.values())]
               + self.items +
               [['sheet_instances', ['path', Q('"/"'), ['page', Q('"1"')]]], ['embedded_fonts', 'no']])
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(dump(doc) + '\n')

def pins_of_lib(s):
    return pins_of(s)

# ---------------- ortak parçalar ----------------
def guc_bolumu(sh, x, y, fp_pil=None):
    """Pil -> güç anahtarı -> +BATT. GND ve +BATT için PWR_FLAG."""
    sh.text('GÜÇ', x - 10, y - 25, 2, True)
    sh.part('Device:Battery_Cell', 'BT1', '1S LiPo 3.7V', x, y, conn={'1': 'VBAT_HAM', '2': 'GND'}, fp=fp_pil or FP_PIL)
    sh.part('Switch:SW_SPST', 'SW1', 'Güç anahtarı', x + 25.4, y - 10.16,
            conn={'1': 'VBAT_HAM', '2': '+BATT'}, ref_at=(x + 21.59, y - 19.05), fp=FP_KABLO)
    sh.text('BT1: JST-PH 2.0 varsayıldı, pilin konnektörü ÖLÇÜLECEK.\nTakmadan önce + ve - kablo renklerini kontrol et.'
            if not fp_pil else 'BT1: pil kabloları karta lehimlenir (konnektör sığmıyor).\n+ ve - kablo renklerini kontrol et.', x - 10, y + 12.7)
    sh.flag('+BATT', x + 50.8, y - 15.24)
    sh.flag('GND', x + 50.8, y + 10.16)

def esp(sh, x, y, conn):
    full = {'5V': '+BATT', 'GND': 'GND', '3V3': '+3V3'}
    for n in ['GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7',
              'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21']:
        full[n] = None
    full.update(conn)
    sh.part('telefon_drone:ESP32-C3_SuperMini', 'U1', 'ESP32-C3 SuperMini', x, y, conn=full,
            ref_at=(x - 7.62, y - 15.24))

def mpu(sh, x, y):
    sh.part('telefon_drone:GY-521_MPU6050', 'U2', 'GY-521 (MPU6050)', x, y,
            conn={'VCC': '+3V3', 'GND': 'GND', 'SCL': 'SCL', 'SDA': 'SDA',
                  'XDA': None, 'XCL': None, 'AD0': None, 'INT': None},
            ref_at=(x - 5.08, y - 15.24))

# ---------------- DRONE KARTI ----------------
def drone():
    sh = Sheet('drone_karti', 'A3', 'Drone kartı: ESP32-C3 + MPU6050 + 4 motor sürücü',
               ['Pil 1S LiPo. Şarj (TP4056) kart dışında.', 'Motor PWM 20 kHz (LEDC). I2C: SDA=GPIO4, SCL=GPIO5, MPU6050 adresi 0x68.',
                'Kaçınılan pinler: GPIO2/8/9 (strapping), GPIO20/21 (UART).'])
    guc_bolumu(sh, 40.64, 63.5, fp_pil=FP_KABLO)
    sh.part('Device:C_Polarized', 'C1', '470uF 10V', 116.84, 63.5, conn={'1': '+BATT', '2': 'GND'}, fp=FP_CP)
    sh.part('Device:C', 'C2', '100nF', 137.16, 63.5, conn={'1': '+BATT', '2': 'GND'}, fp=FP_C)
    sh.text('C1: motorlar çalışınca pil voltajı çöker (3.35 V ölçüldü),\nkondansatör ESP32 resetlenmesin diye kısa düşüşleri karşılar.', 104.14, 78.74)

    sh.text('KONTROLCÜ + SENSÖR', 30.48, 111.76, 2, True)
    esp(sh, 63.5, 142.24, {'GPIO0': 'PWM_M1', 'GPIO6': 'PWM_M2', 'GPIO3': 'PWM_M3',
                            'GPIO10': 'PWM_M4', 'GPIO4': 'SDA', 'GPIO5': 'SCL',
                            'GPIO1': 'VBAT_OLC', 'GPIO7': 'ARM_SW'})
    mpu(sh, 132.08, 142.24)
    sh.text('ESP32 pil ile 5V pininden beslenir (3V3 pinine pil bağlama!).\nKarttaki regülatör 3.3 V üretir; 3V3 pini MPU6050yi besler.', 30.48, 167.64)

    sh.text('MOTOR SÜRÜCÜLER (4 kanal, aynı devre)', 180.34, 40.64, 2, True)
    for i in range(4):
        n = i + 1
        bx = 200.66 + i * 50.8
        sh.text(f'Motor {n}', bx - 15.24, 50.8, 1.5, True)
        sh.part('Motor:Motor_DC', f'M{n}', 'Motor', bx, 71.12, conn={'1': '+BATT', '2': f'DRAIN_M{n}'},
                ref_at=(bx + 5.08, 67.31), fp=FP_MOTOR)
        sh.part('Diode:1N5819', f'D{n}', 'B5819W', bx + 15.24, 71.12, r=270,
                conn={'1': '+BATT', '2': f'DRAIN_M{n}'}, ref_at=(bx + 17.78, 67.31), fp=FP_DIYOT)
        sh.part('Transistor_FET:AO3400A', f'Q{n}', 'AO3400A', bx, 104.14,
                conn={'1': f'GATE_M{n}', '2': 'GND', '3': f'DRAIN_M{n}'}, ref_at=(bx + 5.08, 101.6))
        sh.part('Device:R', f'R{2 * n - 1}', '100', bx - 22.86, 124.46, r=90,
                conn={'1': f'PWM_M{n}', '2': f'GATE_M{n}'}, ref_at=(bx - 25.4, 116.84), fp=FP_R)
        sh.part('Device:R', f'R{2 * n}', '100k', bx - 2.54, 129.54,
                conn={'1': f'GATE_M{n}', '2': 'GND'}, ref_at=(bx + 1.27, 128.27), fp=FP_R)
    sh.text('Nasıl çalışır: PWM_Mx yüksekken MOSFET iletir, motorun (-) ucu GNDye bağlanır ve motor döner.\n'
            '100 ohm: gate akımını sınırlar (ESP32 pinini korur).  100k: ESP32 açılırken pin boşta kalırsa\n'
            'gateyi GNDye çeker, motor kendiliğinden dönmez.  1N5819: motor kapanınca oluşan ters gerilimi\n'
            'pile geri verir (flyback), MOSFETi korur.', 180.34, 147.32)
    sh.text('NOTLAR\n'
            '1) SuperMini pin sırası satıcıya göre değişebilir: kartın arkasındaki yazıyla karşılaştır.\n'
            '2) ARM ve failsafe (paket ~300 ms gelmezse motor kes) yazılımdadır, eldivenden gelir.\n'
            '3) Motor akımı henüz ölçülmedi: AO3400A (5.7 A) ve B5819W (SMD 1N5819, 1 A) seçimi ölçümle doğrulanmalı.\n'
            '4) Bu şema bilgisayarla üretildi: her bağlantıyı elle kontrol et.\n'
            '5) Motor 2 GPIO1 yerine GPIO6da: GPIO1 pil ölçümüne (ADC) ayrıldı. ADCli pinler GPIO0-4;\n'
            '    GPIO2 strapping olduğu için bölücü oraya bağlanmadı (açılışta yanlış mod seçebilir).', 30.48, 190.5)

    sh.text('PİL ÖLÇÜMÜ', 30.48, 226.06, 2, True)
    sh.part('Device:R', 'R9', '100k', 50.8, 246.38, conn={'1': '+BATT', '2': 'VBAT_OLC'}, fp=FP_R)
    sh.part('Device:R', 'R10', '100k', 76.2, 246.38, conn={'1': 'VBAT_OLC', '2': 'GND'}, fp=FP_R)
    sh.part('Device:C', 'C3', '100nF', 101.6, 246.38, conn={'1': 'VBAT_OLC', '2': 'GND'}, fp=FP_C)
    sh.text('Bölücü pil voltajını yarıya indirir: 4.2 V -> 2.1 V (ADC en fazla ~2.5 V okur).\n'
            'Yazılımda okunan değer x2 = pil voltajı. Düşük pil uyarısı ve eldiven ekranı için.\n'
            '100k+100k: anahtar açıkken sürekli ~20 uA çeker (ihmal edilebilir). C3 ADC okumasını sakinleştirir.',
            30.48, 266.7)

    sh.text('ARM ANAHTARI', 160.02, 226.06, 2, True)
    sh.part('Switch:SW_SPST', 'SW2', 'ARM jumper', 185.42, 241.3, conn={'1': 'ARM_SW', '2': 'GND'},
            ref_at=(181.61, 233.68), fp=FP_JUMPER_SMD)
    sh.text('Jumper takılı (GPIO7 = LOW) değilse yazılım motorları ASLA açmaz (dahili pull-up).\n'
            'Tezgâh testinde ve pil takarken jumper çıkarılır: yanlışlıkla ARM olmaz.\n'
            'Not: bu yazılımsal bir kilittir, motor akımını fiziksel olarak kesmez.', 160.02, 254.0)
    return sh

# ---------------- ELDİVEN ----------------
def eldiven():
    sh = Sheet('eldiven', 'A4', 'Eldiven kumandası: ESP32-C3 + MPU6050 + OLED + ARM/DURDUR',
               ['El eğimi MPU6050 ile okunur, ESP-NOW ile drone kartına gönderilir.',
                'I2C: SDA=4, SCL=5 (MPU6050 0x68, OLED 0x3C). ARM=GPIO3, DURDUR=GPIO7, gaz=GPIO1.',
                'Pil 1S LiPo, şarj (TP4056) kart dışında.'])
    guc_bolumu(sh, 33.02, 55.88)
    sh.text('KONTROLCÜ + SENSÖR', 22.86, 88.9, 2, True)
    esp(sh, 55.88, 119.38, {'GPIO4': 'SDA', 'GPIO5': 'SCL', 'GPIO3': 'ARM_BTN', 'GPIO1': 'GAZ', 'GPIO7': 'DURDUR_BTN'})
    mpu(sh, 124.46, 119.38)

    sh.text('GİRİŞLER', 165.1, 40.64, 2, True)
    sh.part('Switch:SW_Push', 'SW2', 'ARM', 185.42, 58.42, conn={'1': 'ARM_BTN', '2': 'GND'},
            ref_at=(181.61, 53.34), fp=FP_DUGME)
    sh.part('Switch:SW_Push', 'SW3', 'DURDUR', 236.22, 58.42, conn={'1': 'DURDUR_BTN', '2': 'GND'},
            ref_at=(232.41, 53.34), fp=FP_DUGME)
    sh.text('Basınca GPIO GNDye çekilir (LOW = basılı).\nDirenç gerekmez: ESP32in dahili pull-upı açılır.\n'
            'DURDUR ayrı ve büyük düğme olsun: ARMa basayım derken durdurmak zor olmasın.', 165.1, 66.04)
    sh.part('Device:R_Potentiometer', 'RV1', '10k', 185.42, 96.52, conn={'1': '+3V3', '2': 'GAZ', '3': 'GND'},
            ref_at=(190.5, 104.14), fp=FP_POT)
    sh.part('Device:C', 'C1', '100nF', 213.36, 96.52, conn={'1': 'GAZ', '2': 'GND'}, fp=FP_C)
    sh.text('Gaz potu (isteğe bağlı): 0-3.3 V arası voltaj ADCye gider.\n100nF gürültüyü azaltır. Telefon prototipindeki gibi\nhareketle gaz kullanılırsa RV1 ve C1 takılmaz.', 165.1, 119.38)
    sh.text('EKRAN', 165.1, 129.54, 2, True)
    sh.part('telefon_drone:OLED_SSD1306_I2C', 'U3', 'OLED 0.96 SSD1306', 190.5, 147.32,
            conn={'GND': 'GND', 'VCC': '+3V3', 'SCL': 'SCL', 'SDA': 'SDA'}, ref_at=(185.42, 137.16))
    sh.text('ARM durumu, gaz %, bağlantı,\ndrone pil voltajı gösterilir.\nModülde I2C pull-up dirençleri\nhazır var (GY-521de de).', 215.9, 139.7)
    sh.text('NOTLAR\n'
            '1) SuperMini pin sırası satıcıya göre değişebilir: kartın arkasındaki yazıyla karşılaştır.\n'
            '2) Eldiven az akım çeker; küçük bir 1S LiPo veya powerbank (USB-C) yeterli.\n'
            '3) Bu şema bilgisayarla üretildi: her bağlantıyı elle kontrol et.', 22.86, 154.94)
    return sh

# ---------------- SuperMini footprint ----------------
# İki sıra 1x08, 2.54 mm aralık. Sıralar arası 15.24 mm (0.6 inç) bir satıcının çiziminden;
# kart 22.5 x 18 mm. İKİSİ DE KUMPASLA DOĞRULANACAK. Pin numaraları sembolle aynı:
# sol sıra 1-8 (5V, GND, 3V3, 4, 3, 2, 1, 0), sağ sıra 9-16 (5, 6, 7, 8, 9, 10, 20, 21), USB-C yukarıda.
SIRA_ARASI, KART_EN, KART_BOY = 15.24, 18.0, 22.5

def supermini_fp():
    pads = []
    for i in range(8):
        y = round(-8.89 + i * 2.54, 2)
        for num, x in ((i + 1, -SIRA_ARASI / 2), (i + 9, SIRA_ARASI / 2)):
            sekil = 'rect' if num == 1 else 'circle'
            pads.append(f'\t(pad "{num}" thru_hole {sekil} (at {x} {y}) (size 1.7 1.7) (drill 1.0) '
                        f'(layers "*.Cu" "*.Mask") (uuid "{uid()}"))')
    w, h = KART_EN / 2, KART_BOY / 2
    def cizgi(x1, y1, x2, y2, kat):
        return (f'\t(fp_line (start {x1} {y1}) (end {x2} {y2}) (stroke (width 0.12) (type solid)) '
                f'(layer "{kat}") (uuid "{uid()}"))')
    kenar = [(-w, -h - 1.2, w, -h - 1.2), (w, -h - 1.2, w, h - 1.2), (w, h - 1.2, -w, h - 1.2), (-w, h - 1.2, -w, -h - 1.2)]
    return ('(footprint "ESP32-C3_SuperMini"\n\t(version 20260206)\n\t(generator "sema_uret")\n\t(layer "F.Cu")\n'
            '\t(descr "ESP32-C3 SuperMini, 2x8 pin, 2.54 mm, siralar arasi 15.24 mm. OLCULER KUMPASLA DOGRULANACAK.")\n'
            f'\t(property "Reference" "U**" (at 0 0 0) (layer "F.SilkS") (uuid "{uid()}") (effects (font (size 1 1) (thickness 0.15))))\n'
            f'\t(property "Value" "ESP32-C3_SuperMini" (at 0 {h + 0.5} 0) (layer "F.Fab") (uuid "{uid()}") (effects (font (size 1 1) (thickness 0.15))))\n'
            + '\n'.join(cizgi(*k, 'F.SilkS') for k in kenar) + '\n'
            + '\n'.join(cizgi(*k, 'F.CrtYd') for k in kenar) + '\n'
            f'\t(fp_text user "USB-C" (at 0 {-h + 0.5} 0) (layer "F.SilkS") (uuid "{uid()}") (effects (font (size 0.8 0.8) (thickness 0.12))))\n'
            + '\n'.join(pads) + '\n)\n')

# ---------------- proje dosyaları ----------------
def write_project(sh, folder):
    os.makedirs(folder, exist_ok=True)
    name = sh.project
    sh.save(os.path.join(folder, name + '.kicad_sch'))
    shutil.copy(TEMPLATE_PRO, os.path.join(folder, name + '.kicad_pro'))
    syms = []
    for s in CUSTOM.values():
        syms.append(s)
    libdoc = ['kicad_symbol_lib', ['version', '20251024'], ['generator', Q('"kicad_symbol_editor"')],
              ['generator_version', Q('"10.0"')]] + syms
    with open(os.path.join(folder, 'telefon_drone.kicad_sym'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(dump(libdoc) + '\n')
    os.makedirs(os.path.join(folder, 'telefon_drone.pretty'), exist_ok=True)
    with open(os.path.join(folder, 'telefon_drone.pretty', 'ESP32-C3_SuperMini.kicad_mod'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(supermini_fp())
    with open(os.path.join(folder, 'fp-lib-table'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('(fp_lib_table\n\t(version 7)\n\t(lib (name "telefon_drone") (type "KiCad") '
                '(uri "${KIPRJMOD}/telefon_drone.pretty") (options "") (descr "Proje footprintleri"))\n)\n')
    with open(os.path.join(folder, 'sym-lib-table'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('(sym_lib_table\n\t(version 7)\n\t(lib (name "telefon_drone") (type "KiCad") '
                '(uri "${KIPRJMOD}/telefon_drone.kicad_sym") (options "") (descr "Proje sembolleri"))\n)\n')

write_project(drone(), os.path.join(OUT, 'drone_karti'))
write_project(eldiven(), os.path.join(OUT, 'eldiven'))
print('tamam')
