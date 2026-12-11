#!/usr/bin/env bash
# Sunucu sağlamlaştırma ve bakım görevleri (tekrar çalıştırılabilir).
# Kullanım: sudo bash deploy/vps/harden.sh
#  - fail2ban (SSH kaba kuvvet koruması), otomatik güvenlik güncellemeleri
#  - gece 03:15 veritabanı + yüklenen belge yedeği (/root/yedek, 14 gün)
#  - her ayın 3'ü 04:20 TARIC verisi yenileme
#  - Docker günlük boyutu sınırı
# SSH anahtarı ve parola ile girişin kapatılması bilerek burada YOK (kilitlenme riski; README'de elle).
set -euo pipefail
cd "$(dirname "$0")"
DIR=$(pwd)

echo "• Paketler: fail2ban, unattended-upgrades"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq fail2ban unattended-upgrades >/dev/null
systemctl enable --now fail2ban >/dev/null
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF

echo "• Yedekleme betiği: /usr/local/bin/avrupadasat-yedek"
cat > /usr/local/bin/avrupadasat-yedek <<SH
#!/usr/bin/env bash
set -euo pipefail
cd "$DIR"
mkdir -p /root/yedek && chmod 700 /root/yedek
D=\$(date +%F)
docker compose --env-file .env.production exec -T db pg_dump -U avrupadasat --format=custom avrupadasat > /root/yedek/db-\$D.dump
docker compose --env-file .env.production exec -T web tar czf - -C /data/storage . > /root/yedek/belgeler-\$D.tgz
chmod 600 /root/yedek/*
find /root/yedek -type f -mtime +14 -delete
echo "\$(date -Is) yedek tamam: \$(du -sh /root/yedek | cut -f1)"
SH
chmod 700 /usr/local/bin/avrupadasat-yedek

echo "• Zamanlanmış görevler: /etc/cron.d/avrupadasat"
cat > /etc/cron.d/avrupadasat <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 3 * * * root /usr/local/bin/avrupadasat-yedek >> /var/log/avrupadasat-yedek.log 2>&1
20 4 3 * * root bash $DIR/taric-refresh.sh >> /var/log/avrupadasat-taric.log 2>&1
CRON
chmod 644 /etc/cron.d/avrupadasat

if [ ! -f /etc/docker/daemon.json ]; then
  echo "• Docker günlük sınırı (10 MB × 3) — Docker yeniden başlar"
  echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' > /etc/docker/daemon.json
  systemctl restart docker
  docker compose --env-file .env.production up -d >/dev/null
fi

echo "• İlk yedek alınıyor"
/usr/local/bin/avrupadasat-yedek
echo
echo "TAMAM. fail2ban: $(systemctl is-active fail2ban) · yedekler: /root/yedek"
echo "Not: yedeklerin bir kopyasını sunucu dışında da tutun (IONOS snapshot veya indirme)."
