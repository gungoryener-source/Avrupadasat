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

## Yedek

```bash
docker compose -f deploy/vps/compose.yml exec -T db pg_dump -U avrupadasat avrupadasat | gzip > yedek-$(date +%F).sql.gz
```
TODO(verify): otomatik günlük şifreli yedek ve geri yükleme testi (CLAUDE.md § 5) — S3/HiDrive hedefi seçilecek.
