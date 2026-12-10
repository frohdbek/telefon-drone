# Katkı

Öneri ve hata bildirimleri için issue açabilirsin. Kod değişikliği için:

1. Kumanda kuralları üç yerde aynı tutulur: `server.py` (`Kumanda`), `app/kumanda.js`, `firmware/ortak/kumanda.h`. Birini değiştirirsen ötekilerini de değiştir.
2. Değişiklikten sonra ilgili testleri çalıştır ([docs/kurulum.md](docs/kurulum.md)):
   - Kumanda: `py test_kumanda.py` ve `node test_kumanda.js`
   - Hareket tanıma: `node test_hareket.js`
   - Pist: `node test_ucus.js`
   - Eşleşme: `node test_esles.js`
   - Sayfalar: `node test_tarayici.mjs` ve `node test_iki_cihaz.mjs tr`
   - Firmware mantığı: `firmware/test` içinde `g++ -std=c++17 -I../ortak test_mantik.cpp -o test_mantik && ./test_mantik`
3. Şemaları elle değil `hardware/sema_uret.py` ile değiştir, sonra ERC çalıştır.
4. Güvenlik kurallarını gevşetme: ARM, failsafe ve "bağlantı dönünce kendiliğinden ARM yok".
5. Belgelere yalnızca gerçekten denenmiş sonucu yaz. Denenmediyse "denenmedi" yaz.
