#!/usr/bin/env bash
# Avrupadasat — tek sunucu kurulumu / güncellemesi (Ubuntu + Docker).
# Kullanım (depo kökünde):  sudo bash deploy/vps/setup.sh [alan-adı]
#   alan adı verilmezse geçici test adresi kullanılır: <ip-tireli>.sslip.io
#   DEMO=0 ile demo verisi yüklenmez ve demo modu kapalı kurulur.
set -euo pipefail
cd "$(dirname "$0")"
ENVF=.env.production
DEMO="${DEMO:-1}"

IP=$(curl -fsS4 https://api.ipify.org || hostname -I | awk '{print $1}')
HOST="${1:-${IP//./-}.sslip.io}"
rnd() { openssl rand -base64 "$1" | tr -d '\n'; }
b32() { head -c 20 /dev/urandom | base32 | tr -d '=\n'; }

if [ ! -f "$ENVF" ]; then
  echo "• $ENVF oluşturuluyor (gizli değerler rastgele)"
  PG=$(openssl rand -hex 24)
  cat > "$ENVF" <<ENV
SITE_HOST=$HOST
SITE_URL=https://$HOST
POSTGRES_PASSWORD=$PG
DATABASE_URL=postgresql://avrupadasat:$PG@db:5432/avrupadasat?schema=public
AUTH_SECRET=$(rnd 48)
FIELD_ENCRYPTION_KEY=$(rnd 32)
CRON_SECRET=$(openssl rand -hex 32)
STORAGE_DRIVER=local
SCAN_REQUIRED=0
INTEGRATIONS_MODE=mock
STORE_ENABLED=$([ "$DEMO" = 1 ] && echo 1 || echo 0)
DEMO_ENVIRONMENT=$([ "$DEMO" = 1 ] && echo 1 || echo "")
DEMO_PASSWORD=$([ "$DEMO" = 1 ] && echo "Demo-$(openssl rand -hex 4)" || echo "")
DEMO_ADMIN_TOTP=$([ "$DEMO" = 1 ] && b32 || echo "")
DEMO_OWNER_TOTP=$([ "$DEMO" = 1 ] && b32 || echo "")
ENV
  chmod 600 "$ENVF"
fi
# Alan adı verildiyse ve farklıysa güncelle (adres derlemeye gömülür; imajlar yeniden derlenir)
if [ -n "${1:-}" ] && ! grep -q "^SITE_HOST=$1$" "$ENVF"; then
  echo "• Adres değişiyor → https://$1"
  sed -i "s|^SITE_HOST=.*|SITE_HOST=$1|; s|^SITE_URL=.*|SITE_URL=https://$1|" "$ENVF"
fi
set -a; . "./$ENVF"; set +a
# Marka adı tek kaynaktan (packages/core/src/brand.config.ts)
export BRAND_NAME="$(grep -m1 -oP 'name:\s*"\K[^"]+' ../../packages/core/src/brand.config.ts || true)"

# "Çok yakında" sayfası (COMING_SOON_HOSTS tanımlıysa); boşsa Caddy'ye ek site eklenmez
mkdir -p sites
if [ -n "${COMING_SOON_HOSTS:-}" ]; then
  cat > sites/coming-soon.caddy <<CADDY
${COMING_SOON_HOSTS} {
	encode zstd gzip
	root * /srv/coming-soon
	templates
	file_server
}
CADDY
else
  rm -f sites/coming-soon.caddy
fi
# Eski/ek adresleri ana adrese yönlendir (ör. REDIRECT_HOSTS="www.avrupadasat.com, test.avrupadasat.com")
if [ -n "${REDIRECT_HOSTS:-}" ]; then
  cat > sites/redirects.caddy <<CADDY
${REDIRECT_HOSTS} {
	redir https://${SITE_HOST}{uri} permanent
}
CADDY
else
  rm -f sites/redirects.caddy
fi
mkdir -p taric-data

echo "• Güvenlik duvarı: 22, 80, 443"
if command -v ufw >/dev/null; then ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw --force enable >/dev/null || true; fi

# Next.js derlemesi ~3 GB bellek ister; 8 GB altı sunucuda takas alanı yoksa 4 GB eklenir
if [ "$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)" -lt 8000 ] && [ "$(swapon --noheadings | wc -l)" -eq 0 ]; then
  echo "• 4 GB takas alanı ekleniyor"
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "• İmajlar derleniyor (ilk seferde 10–20 dk; sırayla, ortak derleme bir kez)"
export COMPOSE_PARALLEL_LIMIT=1
for t in web worker migrate $([ "$DEMO" = 1 ] && echo seed); do docker compose build "$t"; done
docker compose up -d db
docker compose run --rm migrate
[ "$DEMO" = 1 ] && docker compose --profile seed run --rm seed
if [ "${SCANNER:-}" = clamav ]; then
  echo "• Virüs tarayıcı (ClamAV) başlatılıyor"
  docker compose --profile scan up -d clamav
fi
docker compose up -d web worker
docker compose up -d --force-recreate caddy

if [ "$DEMO" = 1 ]; then
  cat > /root/avrupadasat-demo.txt <<TXT
Adres:   $SITE_URL
Şifre:   $DEMO_PASSWORD   (tüm demo hesapları)
2FA (authenticator uygulamasına "anahtar gir" ile):
  Ekip yöneticisi  demo-yonetici@avrupadasat.local : $DEMO_ADMIN_TOTP
  Firma sahibi     zeynep@yildiztekstil.demo       : $DEMO_OWNER_TOTP
  Tedarikçi        murat@demohali.demo             : $DEMO_OWNER_TOTP
TXT
  chmod 600 /root/avrupadasat-demo.txt
fi
echo
echo "HAZIR → $SITE_URL"
[ "$DEMO" = 1 ] && echo "Demo giriş bilgileri: /root/avrupadasat-demo.txt"
