#!/usr/bin/env bash
# TARIC verisini Avrupa Komisyonu'nun aylık yayınından yeniler (imajı yeniden derlemeden).
# Kullanım: sudo bash deploy/vps/taric-refresh.sh   (harden.sh her ayın 3'ünde otomatik çalıştırır)
# Yeni veri doğrulanmadan eskisinin yerine geçmez; hata olursa mevcut veri kullanılmaya devam eder.
set -euo pipefail
cd "$(dirname "$0")"
ENVF=.env.production
TMP=$(mktemp -d /tmp/taric.XXXXXX)
trap 'rm -rf "$TMP"' EXIT

echo "• $(date -Is) TARIC verisi indiriliyor ve dönüştürülüyor"
docker run --rm \
  -v "$(cd ../../scripts/taric && pwd):/s:ro" -v "$TMP:/out" \
  python:3.12-slim sh -c "pip install -q --root-user-action=ignore openpyxl && python /s/build.py /out"

# Doğrulama: meta dosyası ve tüm fasıllar (01–97, 77 yok) mevcut olmalı
test -s "$TMP/meta.json" || { echo "HATA: meta.json yok"; exit 1; }
n=$(find "$TMP/ch" -name '*.json' | wc -l)
[ "$n" -ge 90 ] || { echo "HATA: yalnız $n fasıl dosyası üretildi"; exit 1; }
grep -q '"folder"' "$TMP/meta.json" || { echo "HATA: meta.json biçimi beklenmedik"; exit 1; }

chmod -R a+rX "$TMP"
rm -rf taric-data.new && cp -a "$TMP" taric-data.new
rm -rf taric-data.old && { [ -d taric-data ] && mv taric-data taric-data.old || true; }
mv taric-data.new taric-data
rm -rf taric-data.old

grep -q '^TARIC_DIR=' "$ENVF" || echo 'TARIC_DIR=/data/taric' >> "$ENVF"
docker compose --env-file .env.production up -d --force-recreate web >/dev/null
echo "• Tamam: $(grep -o '"folder": *"[^"]*"' taric-data/meta.json) — $n fasıl"
