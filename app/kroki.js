// Haritanın kapılarından çıkan ortak arayüz parçaları (telefon ve bilgisayar sayfası kullanır).

// Pistin kuşbakışı krokisi: kalkış noktasından başlayıp kapıların GERÇEK yerlerinden geçen eğri.
// Elle çizilmiş resim değil: haritaya kapı eklenirse kroki kendiliğinden değişir.
// uzunluk: kalkıştan son kapıya, kapıdan kapıya düz çizgilerin toplamı (metre).
function krokiCiz(harita) {
  const n = [{x: 0, y: 0, z: 0}, ...harita.kapilar];
  let uzunluk = 0;
  for (let i = 1; i < n.length; i++) uzunluk += Math.hypot(n[i].x - n[i - 1].x, n[i].y - n[i - 1].y, n[i].z - n[i - 1].z);
  const xs = n.map(p => p.x), zs = n.map(p => p.z);
  const enAz = [Math.min(...xs), Math.min(...zs)], enCok = [Math.max(...xs), Math.max(...zs)];
  const boy = Math.max(enCok[0] - enAz[0], enCok[1] - enAz[1], 10), pay = boy * 0.1, s = v => v.toFixed(1);
  // Catmull-Rom eğrisi: bütün noktalardan geçer, köşe yapmaz.
  let yol = `M${s(n[0].x)} ${s(n[0].z)}`;
  for (let i = 0; i < n.length - 1; i++) {
    const a = n[i - 1] || n[i], b = n[i], c = n[i + 1], d = n[i + 2] || c;
    yol += `C${s(b.x + (c.x - a.x) / 6)} ${s(b.z + (c.z - a.z) / 6)} ${s(c.x - (d.x - b.x) / 6)} ${s(c.z - (d.z - b.z) / 6)} ${s(c.x)} ${s(c.z)}`;
  }
  // Kapı: uçuş yönüne dik kısa çizgi. Yön 0 = ileri (-z), saat yönünde artar.
  const kol = boy * (harita.kapilar.length > 16 ? 0.024 : 0.045);        // çok kapılı pistte çizgiler birbirine girmesin
  const kapilar = harita.kapilar.map(k => {
    const a = (k.yon || 0) * Math.PI / 180, x = Math.cos(a) * kol, z = Math.sin(a) * kol;
    return `M${s(k.x - x)} ${s(k.z - z)}L${s(k.x + x)} ${s(k.z + z)}`;
  }).join('');
  const kutu = [enAz[0] - pay, enAz[1] - pay, enCok[0] - enAz[0] + 2 * pay, enCok[1] - enAz[1] + 2 * pay].map(s).join(' ');
  return {uzunluk, svg: `<svg class="kroki${harita.kapilar.length > 16 ? ' sik' : ''}" viewBox="${kutu}" aria-hidden="true"><path class="yol" d="${yol}"/>` +
    `<path class="kapi" d="${kapilar}"/><circle class="bas" cx="0" cy="0" r="${s(boy * 0.035)}"/></svg>`};
}

// Kapı ilerleme çubuğu. Her karede çağrılabilir: yalnızca sayı değişince sayfaya dokunur.
function kapiCubugu(kap, gecilen, toplam) {
  const anahtar = gecilen + '/' + toplam;
  if (kap.dataset.durum === anahtar) return;
  kap.dataset.durum = anahtar;
  while (kap.children.length > toplam) kap.lastChild.remove();
  while (kap.children.length < toplam) kap.appendChild(document.createElement('i'));
  [...kap.children].forEach((d, i) => d.classList.toggle('gecti', i < gecilen));
  kap.classList.toggle('sik', toplam > 16);
}

// Belgesel altyazısı: birkaç saniye görünür, sonra solar. Uzun cümle daha uzun kalır.
function anlat(oge, yazi) {
  oge.textContent = yazi;
  oge.classList.add('acik');
  clearTimeout(anlat.t);
  anlat.t = setTimeout(() => oge.classList.remove('acik'), 2200 + yazi.length * 55);
}

if (typeof module !== 'undefined') module.exports = {krokiCiz};
