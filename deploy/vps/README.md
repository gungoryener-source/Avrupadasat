# Tek sunucu (VPS) kurulumu

IONOS VPS (Ubuntu + Docker) gibi tek bir sunucuda: PostgreSQL, geçişler, web, worker ve
Caddy (otomatik HTTPS) kapsayıcılarla çalışır. Veriler AB'deki sunucuda kalır.

## İlk kurulum

```bash
# Depoya salt okunur erişim (GitHub → Settings → Deploy keys) verildikten sonra:
git clone git@github.com:gungoryener-source/avrupadasat.git /opt/avrupadasat
cd /opt/avrupadasat && git checkout dropship-platform
sudo bash deploy/vps/setup.sh                 # geçici test adresi: https://<ip-tireli>.sslip.io
sudo bash deploy/vps/setup.sh avrupadasat.com # alan adı DNS'i sunucuya yönlendirildiyse
```

- `setup.sh` ilk çalışmada `deploy/vps/.env.production` dosyasını rastgele gizli değerlerle üretir
  (repoya girmez; yedekleyin — `FIELD_ENCRYPTION_KEY` kaybolursa şifreli veriler okunamaz).
- Varsayılan **demo** kurulumdur (`DEMO_ENVIRONMENT=1`, demo verisi, /shop test ödemesiyle açık).
  Giriş bilgileri: `/root/avrupadasat-demo.txt`. Gerçek kullanım için `DEMO=0` ile ve ayrı bir
  `.env.production` ile kurun; e-posta sağlayıcısı ve şirket bilgilerini ekleyin.

## Güncelleme

```bash
cd /opt/avrupadasat && git pull && sudo bash deploy/vps/setup.sh
```

## Sağlamlaştırma, yedek ve bakım (bir kez)

```bash
sudo bash deploy/vps/harden.sh
```

- fail2ban, otomatik güvenlik güncellemeleri, Docker günlük sınırı
- Her gece 03:15: veritabanı (`pg_dump`) ve yüklenen belgeler → `/root/yedek` (14 gün saklanır)
- Her ayın 3'ü 04:20: TARIC verisi yenilenir (`taric-refresh.sh`; imaj yeniden derlenmez,
  yeni veri doğrulanmadan eskisinin yerine geçmez). Elle: `sudo bash deploy/vps/taric-refresh.sh`
- Geri yükleme: `docker compose --env-file .env.production exec -T db pg_restore -U avrupadasat -d avrupadasat --clean < /root/yedek/db-TARİH.dump`
- TODO(verify): yedeklerin sunucu dışı kopyası (IONOS snapshot / HiDrive) ve düzenli geri yükleme testi.

**SSH'yi anahtarla girişe çevirmek** (kilitlenmemek için sırayla, elle):

1. Kendi bilgisayarınızda `ssh-keygen -t ed25519`, açık anahtarı sunucuda `~/.ssh/authorized_keys` dosyasına ekleyin.
2. Yeni bir pencerede `ssh root@SUNUCU` ile **parola sormadan** girebildiğinizi doğrulayın.
3. Ancak sonra: `printf 'PasswordAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/99-hardening.conf && systemctl restart ssh`

## E-posta gönderimi (IONOS posta kutusuyla)

`.env.production` dosyasına (parolanın içindeki özel karakterler URL kodlanır: `@`→`%40`, `#`→`%23`):

```
MAIL_PROVIDER=smtp
SMTP_URL=smtps://info%40avrupadasat.com:POSTA-KUTUSU-PAROLASI@smtp.ionos.de:465
MAIL_FROM="Avrupadasat <info@avrupadasat.com>"
OPS_EMAIL=info@avrupadasat.com
```

Ardından `docker compose --env-file .env.production up -d --force-recreate web worker`.

## Virüs taraması (isteğe bağlı, ~1,5 GB bellek)

```
SCANNER=clamav
CLAMAV_HOST=clamav
SCAN_REQUIRED=1
```

`setup.sh` ClamAV kapsayıcısını başlatır (ilk imza indirmesi birkaç dakika sürer).

## Yayına alma

```bash
sudo bash deploy/vps/golive-check.sh          # yalnız kontrol; hiçbir şeyi değiştirmez
sudo bash deploy/vps/launch.sh avrupadasat.com
# Demo verisi olmadan temiz başlangıç (önce yedek alınır, geri alınamaz):
sudo RESET_DB=1 ADMIN_EMAIL=info@avrupadasat.com ADMIN_NAME="Ad Soyad" bash deploy/vps/launch.sh avrupadasat.com
```

`launch.sh`: demo modunu ve 2FA istisnasını kapatır, `www.` ve eski test adresini ana adrese
yönlendirir, "çok yakında" sayfasını kaldırır. `golive-check.sh` engel bulursa ayarları geri alıp durur
(`FORCE=1` ile zorlanabilir). Ek yönetici: `docker compose --env-file .env.production --profile seed run --rm seed pnpm --filter
@avrupadasat/web exec tsx scripts/create-admin.ts ad@alan.com "Ad Soyad"`.

## Yedek

```bash
docker compose -f deploy/vps/compose.yml exec -T db pg_dump -U avrupadasat avrupadasat | gzip > yedek-$(date +%F).sql.gz
```

TODO(verify): otomatik günlük şifreli yedek ve geri yükleme testi (CLAUDE.md § 5) — S3/HiDrive hedefi seçilecek.
