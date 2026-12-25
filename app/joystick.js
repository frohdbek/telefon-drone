// Ekrandaki iki kol: sensör kullanmak istemeyen ya da sensörü olmayan için.
// Burada yalnızca hesap var (test_joystick.js sınar); ARM ve failsafe yine kumanda.js'te.
const KOL = {
  OLU: 0.15,         // kolun bu kadarı yok sayılır: başparmak tam ortada duramaz
};

const kolOlu = v => Math.abs(v) <= KOL.OLU ? 0 : Math.sign(v) * (Math.abs(v) - KOL.OLU) / (1 - KOL.OLU);

// Parmağın kayması (piksel) -> kolun yeri: x sağa +, y yukarı +, daire içinde 0..1.
function kolYeri(dx, dy, yaricap) {
  const uzunluk = Math.hypot(dx, dy), k = 1 / Math.max(yaricap, uzunluk);
  return {x: dx * k || 0, y: -dy * k || 0};
}

// Sağ kol -> telefon o kadar eğilmiş gibi ölçüm. Neden sahte ölçüm: böylece açı sınırı, ölü bölge,
// yumuşatma ve failsafe eğimle uçuştakiyle aynı koddan geçer. egimCoz'un (kumanda.js) tersidir.
function kolEgim(x, y, tamAci) {
  const oran = Math.hypot(x, y), aci = Math.min(80, oran * tamAci) * Math.PI / 180;
  if (!oran) return {b: 0, g: 0};
  const b = Math.asin(Math.sin(aci) * -y / oran);            // ileri = telefonun üst kenarı aşağı = eksi
  const g = Math.asin(Math.sin(aci) * x / oran / Math.cos(b));
  return {b: b * 180 / Math.PI, g: g * 180 / Math.PI};
}

// Sol kol, Kolay mod: ortası %50 (havada asılı). Bırakınca kol ortaya döner, drone olduğu yerde kalır.
const kolGaz = y => Math.round(50 + 50 * kolOlu(y));

if (typeof module !== 'undefined') module.exports = {KOL, kolOlu, kolYeri, kolEgim, kolGaz};
