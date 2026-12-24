# Avrupadasat — Devir notu (24.12.2026)

Bu dosyayı yeni oturumun başında Claude'a verin: "Bu projeye devam ediyoruz, önce docs/DEVIR-NOTU.md ve CLAUDE.md'yi oku."

## 1. Kod ve erişim

- **Repo:** `github.com/gungoryener-source/Avrupadasat` — çalışma dalı **`dropship-platform`** (tüm işler burada, push edildi; son commit `91ffd91`).
- **Proje kuralları:** repo kökündeki `CLAUDE.md` (marka yalnız `brand.config.ts`, fiyatlar yalnız `packages/core/src/pricing.ts`, hukuki karar yok → `TODO(verify)`, yasak ifadeler, para cent cinsinden, panel Türkçe / alıcı metinleri Almanca, faz başına dal + rapor).
- **Yığın:** Next.js 16 (App Router) + TypeScript + Prisma 7 + PostgreSQL 16, pnpm + Turborepo; `apps/web`, `apps/worker`, `packages/{db,core,ui}`.
- **Testler:** `pnpm lint`, `pnpm typecheck`, vitest (core ~150+, web ~290), Playwright e2e `node e2e/run-all.mjs` (15 faz, temiz DB ister), keşif testleri `e2e/explore.mjs`, `e2e/customer-tour.mjs`.

## 2. Sunucu (IONOS VPS M+)

- IP `212.132.126.147`, uygulama `/opt/avrupadasat`, ortam dosyası `deploy/vps/.env.production`, compose dosyası `deploy/vps/compose.yml` (proje adı `avrupadasat`).
- Güncelleme: `cd /opt/avrupadasat && git pull && bash deploy/vps/setup.sh`
- Durum: `cd /opt/avrupadasat/deploy/vps && docker compose --env-file .env.production ps`
- Servisler: caddy (otomatik TLS), web, worker, db (postgres:16); isteğe bağlı clamav (profil `scan`).
- Kurulu: fail2ban, otomatik güvenlik güncellemeleri, gece 03:15 yedek (`/root/yedek`, 14 gün), her ayın 3'ü TARIC yenileme (`deploy/vps/harden.sh`).
- Kontrol/yayın betikleri: `deploy/vps/golive-check.sh` (salt okunur), `deploy/vps/launch.sh avrupadasat.com` (demo kapatır, yönlendirme, isteğe bağlı `RESET_DB=1 ADMIN_EMAIL=… ADMIN_NAME=…`).
- SSH: şu an **root + parola** ile giriş (kullanıcı anahtara geçişi erteledi). Demo giriş bilgileri sunucuda `/root/avrupadasat-demo.txt` (sohbete yapıştırılmaz).

## 3. Yayındaki adresler (19.12.2026 itibarıyla son kod yayında)

- **test.avrupadasat.com** — tam uygulama, demo modunda (arama motorlarına kapalı).
- **avrupadasat.com** — "çok yakında" sayfası + Impressum.
- Alan adı 16–17.12'de ICANN e-posta doğrulaması yapılmadığı için "client hold"a düştü; doğrulandı, düzeldi.
- E-posta: **info@avrupadasat.com** (IONOS Mail Basic). Webmail `https://mail.ionos.de`; SMTP `smtp.ionos.de:465` (sunucuda ayarlı, gönderim doğrulandı).
- IONOS sözleşmeleri: Hosting für WordPress Grow 300641749 (alan adları + posta), Webhosting Plus 300642766, VPS 300657197.

## 4. Şirket bilgileri (sistemde kayıtlı)

- Özgür Altinisik — Einzelunternehmen (şahıs işletmesi varsayımı), Alamannenweg 8, 74360 Ilsfeld; USt-IdNr DE420613630; EORI DE677510873433069.
- Depo adresi: Adolf-Scheufelen-Str. 33, 73252 Lenningen.
- Almanya yükümlülük raporu: `docs/ALMANYA-SIRKET-UYUM.md` (28 madde).

## 5. Son eklenenler (bu oturum)

- **Uygunluk raporu + teklif** (admin `/admin/…/rapor`, müşteri `/rapor/[token]`): GTİP ile TARIC kontrolü (`apps/web/src/server/taric.ts`, `packages/core/src/import-check.ts`), isteğe bağlı yapay zekâ araştırması (Anthropic web search; anahtar yoksa demo), senaryolar (yalnız vergi no / UG / GmbH — `packages/core/src/offer.ts`), müşteri ekranından senaryo teklifi isteme, PDF.
- **Herkese açık ithalat maliyeti hesaplayıcı:** `/almanya-ithalat-maliyeti-hesaplama` — paketle gönderim vs Almanya deposu, sipariş başına (`packages/core/src/landed-cost.ts`, `apps/web/src/components/site/LandedCostCalculator.tsx`). ≤ €150 B2C için €3/kalem geçici vergi (1.7.2026–1.7.2028). `TODO(verify)`: Türk menşeli/A.TR gönderilerde uygulaması.
- Yayın araçları, sağlamlaştırma, test bulgu düzeltmeleri (geçersiz rapor linki 404, mobil taşma, demo araştırmanın müşteriye gitmemesi vb.).

## 6. Bekleyen — kullanıcıdan bilgi/karar

1. **IBAN / BIC / banka** (faturalar).
2. **Fiyatlar** (`pricing.ts`):
   - Boş: `vatRegistrationService.oneTimeCents` (yalnız vergi no hizmeti), `freightDefaults.perPalletCents` (TR→DE palet navlunu), `freightDefaults.brokerPerShipmentCents` (gümrük müşaviri). Boşken hesaplayıcıda "girilmedi", teklifte o senaryo oluşturulamaz.
   - Taslak (onay/değişiklik): UG €1.250, GmbH €3.000, Operasyon €349/ay, Pazara Giriş €499 (31+ palet €799), depolama €13/palet/ay, mal kabul €0,50/koli, pick&pack €2,10/1,85/1,60, FBA hazırlık €4,90/koli, iade €4,00, SKU €0,40/ay, müşteri hizmeti €0,35/sipariş, muhasebe €180/ay, kuruluş indirimi %30.
   - Tahminler: TR→DE paket €8–15, DE gönderim €4,50–6,50, mağaza kargo €4,90 (€49 üstü ücretsiz). `PRICE_LIST_VALID_FROM` boş.
   - 19.12 piyasa araştırması: Zunapro (Türkçe rakip, Frankfurt) palet €22/ay, pick&pack €1, iade €0,60; Zenfulfillment palet €9,50 + €399/ay; Fillhub €1/sipariş + €299,99/ay; Amazon KDV kaydı €150 + €350/yıl, Vaytax €1.199/yıl; Alman kuruluş servisleri €199–399 + noter/sicil €450–740. Öneri: iade ücretini ve kuruluş fiyatlarını gözden geçir; navlun için Rhenus Türkiye online hesaplayıcısı.
3. **ANTHROPIC_API_KEY** (web search açık), **GTM_ID**, **META_PIXEL_ID**.
4. **Lenningen deposu:** kendi kira mı, partner mi.
5. **IONOS:** AVV onayı (panel), sunucu snapshot'ı (sunucu dışı yedek).
6. **Avukat onayı:** gizlilik, hizmet şartları, AVV, tedarikçi şartları, AGB, Widerruf, Versand (saklama süreleri, geçerli hukuk, ithalatçı sorumluluğu, ödeme yöntemleri). IONOS veri merkezi konumu `TODO(verify)`.

## 7. Bekleyen — teknik

- SSH anahtarına geçiş (adımlar README'de; şifreyle giriş kapatma `sshd_config.d/00-…conf` + `sshd -T` ile doğrulama).
- Yayına alma: bilgiler gelince `golive-check.sh` → `launch.sh avrupadasat.com` (demo kapanır, 2FA zorunlu, demo şifresi kalkar).
- Teklif edilen, kabul edilmemiş fikirler: Amazon SP-API "hesabı bağla" OAuth düğmesi (Amazon geliştirici kaydı gerekir; şu an Seller ID + refresh token elle), WhatsApp bildirimleri, panelde yapılacaklar listesi, indirilebilir rehberler, kurum ortaklıkları (TİM vb.), Awwex ile taşıyıcı/yönlendirme ortaklığı.

## 8. Güvenlik kuralları (devam eden)

- Claude parola yazmaz; kullanıcı kendi girer. Root/demo/posta şifreleri ve davet linkleri sohbete yapıştırılmaz.
- DNS kaydet/sil ve ödeme onayları kullanıcıda. IONOS panelinde doğrudan cloudpanel URL'si yerine menüden gezinilir (oturum düşüyor).

## 9. Yerel geliştirme ipuçları

- `.env` gerekir (örnek: `.env.example`); mock modlar anahtar yokken devrede.
- Postgres durursa: `pg_ctlcluster 16 main start`. e2e için ayrı DB (`avrupadasat_e2e`).
- `next start` eski süreç kalırsa `next-server` sürecini PID ile sonlandır.
