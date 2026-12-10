// Tarayıcı testleri için küçük statik sunucu: app/ klasörünü boş bir portta yayınlar.
// Neden: testler ayrıca "py -m http.server" açmayı gerektirmesin, tek komutla çalışsın.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

const KOK = fileURLToPath(new URL('./app/', import.meta.url));
const TUR = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8'};

export function sunucuAc() {
  const sunucu = createServer(async (ist, cev) => {
    let yol = decodeURIComponent(new URL(ist.url, 'http://x').pathname);
    if (yol.endsWith('/')) yol += 'index.html';
    const dosya = normalize(join(KOK, yol));
    if (!dosya.startsWith(KOK)) { cev.writeHead(403).end(); return; }   // app/ dışına çıkma
    try {
      const veri = await readFile(dosya);
      cev.writeHead(200, {'Content-Type': TUR[extname(dosya)] || 'application/octet-stream'}).end(veri);
    } catch { cev.writeHead(404).end(); }
  });
  return new Promise(r => sunucu.listen(0, '127.0.0.1', () =>
    r({port: sunucu.address().port, kapat: () => sunucu.close()})));
}
