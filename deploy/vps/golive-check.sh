#!/usr/bin/env bash
# Yayına hazırlık kontrolü: ayarları ve canlı adresi denetler, hiçbir şeyi değiştirmez.
# Kullanım: sudo bash deploy/vps/golive-check.sh     Çıkış kodu: 0 = engel yok, 1 = engel var
set -uo pipefail
cd "$(dirname "$0")" || exit 1
ENVF=.env.production
[ -f "$ENVF" ] || { echo "HATA: $ENVF yok (önce setup.sh)"; exit 1; }
set -a; # shellcheck disable=SC1090
. "./$ENVF"; set +a

FAILS=0; WARNS=0
ok()   { printf '  \033[32m✔\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; WARNS=$((WARNS+1)); }
fail() { printf '  \033[31m✘\033[0m %s\n' "$1"; FAILS=$((FAILS+1)); }
v() { printf '%s' "${!1:-}"; }

echo "Ortam ve güvenlik"
[ -z "$(v DEMO_ENVIRONMENT)" ] && ok "Demo modu kapalı" || fail "Demo modu açık (DEMO_ENVIRONMENT)"
[ -z "$(v AUTH_2FA_OFF)" ] && ok "İki adımlı doğrulama zorunlu" || fail "2FA kapalı (AUTH_2FA_OFF satırını silin)"
[ -z "$(v DEMO_PASSWORD)" ] && ok "Demo parolası yok" || fail "DEMO_PASSWORD tanımlı (demo hesapları silinmeli)"
[ "${#AUTH_SECRET}" -ge 32 ] && ok "AUTH_SECRET yeterli uzunlukta" || fail "AUTH_SECRET kısa/eksik"
[ -n "$(v FIELD_ENCRYPTION_KEY)" ] && ok "Alan şifreleme anahtarı var" || fail "FIELD_ENCRYPTION_KEY eksik"

echo "E-posta ve dosyalar"
if [ -n "$(v SMTP_URL)" ] || [ -n "$(v RESEND_API_KEY)" ]; then ok "E-posta gönderimi tanımlı"; else fail "E-posta sağlayıcısı yok (SMTP_URL veya RESEND_API_KEY) — bildirim ve raporlar gitmez"; fi
if [ "$(v SCAN_REQUIRED)" = 0 ]; then warn "Virüs taraması kapalı (SCAN_REQUIRED=0)"; else ok "Virüs taraması zorunlu"; fi
if [ "$(v SCANNER)" = clamav ] || [ -n "$(v CLOUDMERSIVE_API_KEY)" ]; then ok "Tarayıcı tanımlı"; else warn "Virüs tarayıcı tanımlı değil (SCANNER=clamav + CLAMAV_HOST=clamav)"; fi

echo "Şirket ve fatura"
for k in COMPANY_NAME COMPANY_STREET COMPANY_ZIP COMPANY_CITY COMPANY_PHONE COMPANY_EMAIL COMPANY_VAT_ID; do
  [ -n "$(v $k)" ] || fail "$k eksik (Impressum)"
done
[ -n "$(v COMPANY_NAME)" ] && ok "Impressum bilgileri: $(v COMPANY_NAME)"
[ -n "$(v COMPANY_IBAN)" ] && ok "IBAN tanımlı" || warn "COMPANY_IBAN eksik — gerçek fatura kesilemez"
[ -n "$(v WAREHOUSE_ADDRESS)" ] && ok "Depo adresi tanımlı" || warn "WAREHOUSE_ADDRESS eksik"

echo "Entegrasyonlar ve ölçüm"
[ "$(v INTEGRATIONS_MODE)" = mock ] && warn "Entegrasyonlar deneme modunda (INTEGRATIONS_MODE=mock)" || ok "Entegrasyon modu: $(v INTEGRATIONS_MODE)"
[ -n "$(v ANTHROPIC_API_KEY)" ] && ok "Yapay zekâ anahtarı var" || warn "ANTHROPIC_API_KEY yok — araştırma demo modunda"
[ -n "$(v GTM_ID)" ] && ok "Google Tag Manager: $(v GTM_ID)" || warn "GTM_ID yok — reklam dönüşümleri ölçülmez"
[ -n "$(v META_PIXEL_ID)" ] && ok "Meta Pixel tanımlı" || warn "META_PIXEL_ID yok"
[ "$(v STORE_ENABLED)" = 1 ] && warn "Mağaza (/shop) açık — avukat onayı ve gerçek ödeme gerekir" || ok "Mağaza kapalı"
[ -n "$(v TARIC_DIR)" ] && ok "TARIC verisi aylık yenileniyor" || warn "TARIC verisi imaja gömülü (taric-refresh.sh hiç çalışmadı)"

echo "Sunucu"
systemctl is-active --quiet fail2ban 2>/dev/null && ok "fail2ban çalışıyor" || warn "fail2ban yok (harden.sh)"
[ -f /etc/cron.d/avrupadasat ] && ok "Yedek ve bakım görevleri kurulu" || fail "Yedekleme kurulu değil (harden.sh)"
last=$(find /root/yedek -name 'db-*.dump' -mtime -2 2>/dev/null | head -1)
[ -n "$last" ] && ok "Son 2 günde yedek var: $(basename "$last")" || warn "Son 2 günde veritabanı yedeği yok"
# Etkin ayar (sshd -T): birden çok dosyada çelişen satır olabilir, ilk eşleşen geçerlidir
if sshd -T 2>/dev/null | grep -qi '^passwordauthentication no'; then ok "SSH parola ile giriş kapalı"; else warn "SSH parola ile girişe açık (README: anahtarla giriş)"; fi

echo "Canlı adres: $(v SITE_URL)"
H=$(curl -fsSI --max-time 15 "$(v SITE_URL)" 2>/dev/null || true)
if [ -z "$H" ]; then fail "Adrese ulaşılamadı"; else
  ok "HTTPS yanıt veriyor ($(printf '%s' "$H" | head -1 | tr -d '\r'))"
  for hdr in strict-transport-security content-security-policy x-content-type-options referrer-policy permissions-policy; do
    printf '%s' "$H" | grep -qi "^$hdr:" && ok "Başlık: $hdr" || fail "Güvenlik başlığı eksik: $hdr"
  done
  printf '%s' "$H" | grep -qi '^x-robots-tag:.*noindex' && warn "Site arama motorlarına kapalı (noindex — demo/test)" || ok "Arama motorlarına açık"
fi
[ -n "$(v COMING_SOON_HOSTS)" ] && warn "Çok yakında sayfası hâlâ açık: $(v COMING_SOON_HOSTS)"

echo
echo "Sonuç: $FAILS engel, $WARNS uyarı"
[ "$FAILS" -eq 0 ]
