#!/usr/bin/env bash
# Yayına alma: ana alan adını "çok yakında" sayfasından gerçek siteye çevirir.
# Kullanım: sudo bash deploy/vps/launch.sh avrupadasat.com
#   - Demo modunu ve 2FA istisnasını kapatır, demo parolasını siler
#   - www ve eski test adresi ana adrese yönlenir
#   - golive-check.sh engel bulursa durur (zorlamak için FORCE=1)
#   - Demo verisi veritabanında kalır; temiz veritabanı için RESET_DB=1 (önce yedek alınır, geri alınamaz)
#     RESET_DB=1 ile ADMIN_EMAIL ve ADMIN_NAME zorunlu: ilk yönetici oluşturulur, parola bağlantısı yazdırılır
#     Örnek: RESET_DB=1 ADMIN_EMAIL=info@avrupadasat.com ADMIN_NAME="Özgür Altinisik" bash launch.sh avrupadasat.com
set -euo pipefail
cd "$(dirname "$0")"
DOMAIN="${1:?Kullanım: launch.sh alan-adi.com}"
ENVF=.env.production
OLD=$(grep -m1 '^SITE_HOST=' "$ENVF" | cut -d= -f2)

if [ "${RESET_DB:-0}" = 1 ] && { [ -z "${ADMIN_EMAIL:-}" ] || [ -z "${ADMIN_NAME:-}" ]; }; then
  echo "RESET_DB=1 için ADMIN_EMAIL ve ADMIN_NAME verin (ilk yönetici)"; exit 1
fi
BAK="$ENVF.yedek-$(date +%F-%H%M)"
cp "$ENVF" "$BAK"
echo "• Demo ayarları kapatılıyor"
sed -i '/^DEMO_ENVIRONMENT=/d;/^AUTH_2FA_OFF=/d;/^DEMO_PASSWORD=/d;/^DEMO_ADMIN_TOTP=/d;/^DEMO_OWNER_TOTP=/d;/^COMING_SOON_HOSTS=/d;/^REDIRECT_HOSTS=/d' "$ENVF"
R="www.$DOMAIN"; [ -n "$OLD" ] && [ "$OLD" != "$DOMAIN" ] && R="$R, $OLD"
echo "REDIRECT_HOSTS=\"$R\"" >> "$ENVF"

if ! bash ./golive-check.sh; then
  if [ "${FORCE:-0}" != 1 ]; then
    cp "$BAK" "$ENVF"
    echo "Engeller giderilmeden yayına alınmadı; ayarlar eski haline döndü."
    exit 1
  fi
  echo "FORCE=1 → engellere rağmen devam ediliyor"
fi

if [ "${RESET_DB:-0}" = 1 ]; then
  echo "• Veritabanı yedeklenip sıfırlanıyor (demo verisi silinir)"
  /usr/local/bin/avrupadasat-yedek 2>/dev/null || docker compose --env-file .env.production exec -T db pg_dump -U avrupadasat --format=custom avrupadasat > "/root/son-demo-$(date +%F).dump"
  docker compose --env-file .env.production stop web worker
  docker compose --env-file .env.production exec -T db psql -U avrupadasat -d postgres -c "DROP DATABASE avrupadasat WITH (FORCE);" -c "CREATE DATABASE avrupadasat OWNER avrupadasat;"
fi

DEMO=0 bash ./setup.sh "$DOMAIN"
if [ "${RESET_DB:-0}" = 1 ]; then
  echo "• İlk yönetici oluşturuluyor"
  docker compose --env-file .env.production build seed >/dev/null
  docker compose --env-file .env.production --profile seed run --rm seed \
    pnpm --filter @avrupadasat/web exec tsx scripts/create-admin.ts "$ADMIN_EMAIL" "$ADMIN_NAME"
fi
echo "YAYINDA → https://$DOMAIN  (yönlenen: $R)"
