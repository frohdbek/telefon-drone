# Sunucu kurulumu (aşama 2)

İki parça: **eşleşme sunucusu** (PeerServer) ve **TURN** (coturn). İkisi de küçük bir VPS'te çalışır.

1. `eslesme_sunucu.js`: `npm install peer`, sonra `node eslesme_sunucu.js` (pm2 ya da systemd ile sürekli çalıştır).
2. Önüne HTTPS koy (Caddy en kolayı: `eslesme.ALANADI { reverse_proxy localhost:9000 }`).
3. coturn: `turnserver.conf` örneği aşağıda. Kullanıcı adı/parola istemciye gömülür; trafik yalnızca bağlantı kuramayanlardan geçer ve küçüktür.
4. `app/esles.js` içinde `ESLES.SUNUCU` ve `ESLES.TURN` değerlerini doldur.

```
# /etc/turnserver.conf
listening-port=3478
tls-listening-port=5349
fingerprint
lt-cred-mech
user=KULLANICI:PAROLA
realm=turn.ALANADI
no-multicast-peers
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
total-quota=200
```

Not: sabit kullanıcı/parola herkese açık kodda görünür, kötüye kullanılabilir. Yaygınlaşınca coturn'un
zaman sınırlı geçici kimlik bilgisi (`use-auth-secret`) yöntemine geçilmeli.
