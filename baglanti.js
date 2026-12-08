// Kopunca kendiliğinden yeniden bağlanan WebSocket. İki sayfa da bunu kullanır.
//   mesaj(veri): sunucudan veri geldi     durum(true/false): bağlantı var/yok
// Geri verdiği fonksiyon veri yollar; yollayamazsa false döner.
function surekliBaglan(yol, mesaj, durum) {
  let ws = null, son = 0, bekle = 250;

  function ac() {
    const bu = ws = new WebSocket('wss://' + location.host + yol);
    son = performance.now();
    bu.onmessage = m => {
      if (bu !== ws) return;             // vazgeçtiğimiz eski bağlantı
      son = performance.now();
      bekle = 250;
      durum(true);
      mesaj(JSON.parse(m.data));
    };
    bu.onclose = () => { if (bu === ws) koptu(); };
  }

  function koptu() {
    const eski = ws;
    ws = null;
    eski.close();
    durum(false);
    setTimeout(ac, bekle);               // 0,25 - 0,5 - 1 - 2 - 2... saniye
    bekle = Math.min(bekle * 2, 2000);
  }

  // Neden bekçi? Kablo ya da Wi-Fi gidince tarayıcı bunu hemen söylemez,
  // bağlantı açık görünür. Sunucu sürekli konuştuğu için sessizlik = kopma.
  setInterval(() => {
    if (ws && performance.now() - son > (ws.readyState === 0 ? 4000 : 1500)) koptu();
  }, 250);

  ac();
  return veri => {
    // Yollanamayan paketler birikmesin: eski komut sonradan ulaşmamalı.
    if (!ws || ws.readyState !== 1 || ws.bufferedAmount > 2000) return false;
    ws.send(JSON.stringify(veri));
    return true;
  };
}
