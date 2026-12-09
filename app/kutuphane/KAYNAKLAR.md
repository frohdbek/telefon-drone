# Dışarıdan alınan kütüphaneler

PeerJS ve qrcode-generator değiştirilmeden npm paketinden kopyalandı (Three.js projede daha önceden vardı). Sayfa internetteki bir CDN'e bağlı kalmasın diye burada duruyorlar.

| Dosya | Paket | Sürüm | Lisans | Kaynak |
|---|---|---|---|---|
| `peerjs.min.js` | peerjs (`dist/peerjs.min.js`) | 1.5.5 | MIT (`peerjs-LICENSE.txt`) | https://github.com/peers/peerjs |
| `qrcode.js` | qrcode-generator (`dist/qrcode.js`) | 2.0.4 | MIT (dosyanın başında) | https://github.com/kazuhikoarase/qrcode-generator |
| `../three.module.min.js` | three | r170 | MIT (dosyanın başında) | https://github.com/mrdoob/three.js |

PeerJS, eşleşme için varsayılan olarak genel sunucuyu (`0.peerjs.com`) kullanır.
Bu projede aktarma (TURN) sunucuları kapalıdır, yalnızca STUN kullanılır (`app/esles.js` içindeki `ESLES.ICE`).
