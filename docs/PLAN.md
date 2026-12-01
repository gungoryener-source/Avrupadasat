# Avrupadasat — Yazılım Geliştirme Planı

Son güncelleme: 25.11.2026 — Aşama 0–11 kodlandı ve test edildi (ayrıntı: README, docs/RUNBOOK.md)

## Kararlar

| Konu         | Karar                                                                                                                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Çalışma adı  | **Avrupadasat**. Marka adı kodda tek bir ayar dosyasında (`brand.config.ts`); değişirse tek yerden güncellenir                                                                                |
| Kapsam       | **Yalnızca TR hattı**: Türk üretici ve ihracatçılara Avrupa'da (Almanya merkezli) satış, taşıma, depo ve operasyon. Almanya'daki işletmelere dijital müşteri kazanımı hattı plandan çıkarıldı |
| Teknik temel | **Sıfırdan Next.js** (TypeScript). WordPress/Starter Kit kullanılmıyor                                                                                                                        |
| Repo         | **GitHub**: `gungoryener-source/Avrupadasat` (private)                                                                                                                                        |

## Mimari (özet)

```
apps/web        Next.js: Türkçe site (/), müşteri paneli (/panel), ekip paneli (/admin)
apps/worker     Arka plan işleri: e-posta, bildirim, rapor, API senkronları
packages/db     PostgreSQL + Prisma şema ve migration'lar
packages/core   İş kuralları, roller, olay şemaları (lead.submitted.v1 …)
packages/ui     Ortak tasarım bileşenleri
packages/i18n   Metinler (site Türkçe; Avrupalı son müşteriye giden içerikler ayrıca)
```

- **Veri:** Her kayıtta `tenantId` (müşteri firma); başka firmanın verisine erişim yok (izolasyon testleri zorunlu).
- **Kimlik:** E-posta + şifre, 2FA; roller: ADMIN, SALES, OPS, FINANCE, PARTNER, CLIENT_OWNER, CLIENT_USER.
- **Barındırma:** AB'de (DSGVO). Başlangıçta Vercel (Frankfurt) + yönetilen PostgreSQL (AB bölgesi).
- **Dış entegrasyonlar:** Hepsi adaptör + "mock" modu; API anahtarı olmadan demo verisiyle çalışır.

## Aşamalar

### Aşama 0 — Kurulum (1–2 gün)

- [x] GitHub reposu: `gungoryener-source/Avrupadasat` (private), 26.11.2026 — CI'ın dört işi yeşil
- [x] Monorepo iskeleti (pnpm + Turborepo), lint, format, test altyapısı, GitHub Actions
- [x] `CLAUDE.md`, `brand.config.ts`, `.env.example`
- [x] Veri modeli taslağı (ERD) ve olay kataloğu → `docs/architecture/`
- **Bitti sayılır:** `pnpm dev` ile boş site ve panel açılıyor, CI yeşil

### Aşama 1 — Çekirdek (1–2 hafta)

- [x] Kimlik doğrulama, roller, çok kiracılı yapı + izolasyon testleri
- [x] Firma/müşteri kartı, belgeler, yetkililer
- [x] CRM: lead → ön değerlendirme → teklif → sözleşme → onboarding
- [x] Teklif PDF'i ve çevrimiçi onay
- [x] Ekip paneli iskeleti, audit log
- **Bitti sayılır:** Formdan gelen bir lead teklife, sözleşmeye ve aktif müşteriye dönüşebiliyor

### Aşama 2 — Türkçe site (2 hafta)

- [x] Ana sayfa, hizmetler, 3 adımlı süreç, paketler (Başlangıç / Operasyon / Pazara Giriş), SSS
- [x] **Ücretsiz Avrupa Uygunluk Raporu** (kanca ürün): form → 48 saatte rapor → teklif. Sitede en az 3 noktadan erişim
- [x] "Ürünüm Avrupa'ya uygun mu?" sihirbazı (CE, GPSR, ambalaj, WEEE kontrol listesi)
- [x] Maliyet hesaplayıcı: aylık operasyon + **kuruluş toplamı (noter, sicil, devlet harçları dahil tahmini)**
- [x] **"Almanya'da şirket kuruluşu" hizmet sayfası** (sıfırdan, Türk ihracatçıya göre): UG/GmbH karşılaştırması, Türk noterinde vekâletname + apostil + çeviri adımları, Türkiye–Almanya çifte vergilendirme anlaşması ve kâr transferi örnekleri, dahil olan / olmayan kalemler
- [ ] Güven unsurları: ekip, iş ortağı avukat ve Steuerberater, gerçek vaka çalışmaları — ⏳ gerçek isimler ve izinli vakalar gelince; WhatsApp CTA'sı hazır (`brand.config.ts` → numara girilince görünür)
- [x] Arama reklamları için tek hedefli açılış sayfası şablonu + A/B varyantı ("Amazon Almanya'da satış", "Almanya'da şirket kurmak", "Almanya'ya e-ihracat", "Almanya'da depo")
- [x] Ön değerlendirme / rapor formu → CRM
- [x] **Tek, tutarlı fiyat listesi** (palet/ay, mal kabul, kademeli pick & pack, Pre-FBA, iade); kurulum ücreti yok, aylık fesih; hesaplayıcı ile aynı `pricing` tablosundan beslenir
- [x] **Uyum paketi** sayfası: Alman KDV kaydı, mali temsilci (Fiskalvertretung), LUCID/VerpackG, GPSR AB sorumlu kişi (resmî kaynaktan doğrulanmadan vaat yok)
- [x] **İade merkezi** sayfası: kontrol, yeniden etiketleme, yeniden satış
- [x] **"Paket mi, toplu ithalat mı?"** rehberi: 1 Temmuz 2026 paket başı 3 € vergisi, H7/A.TR belirsizliği dürüstçe
- [x] **E-ihracat destek rehberi**: kaldırılan / süren destekler, ön onay şartı, "Destek uygunluk ön kontrolü" CTA'sı
- [x] Pilot paket: "İlk 1–2 paletle Almanya'yı test edin"
- [x] SEO içerik kümesi: şirket kurma maliyeti, gerekli evraklar, ne kadar sürer, depo fiyatları, gümrük vergisi hesaplama, Amazon Almanya'da nasıl satılır
- [x] Çerez onayı + Google Consent Mode v2, GA4/GTM olayları; KVKK ve DSGVO metinleri
- **Bitti sayılır:** Site staging'de yayında, form CRM'e düşüyor

### Aşama 3 — Müşteri paneli (2–3 hafta)

- [x] Genel bakış: stok, yoldaki sevkiyat, kayıt adımları, eksik belge ve düşük stok uyarıları — ciro göstergesi Aşama 6’da eklendi
- [x] Sevkiyat kaydı ve adım adım takip (manuel giriş): fabrika → TR çıkış → AB giriş → gümrük → depo
- [x] Belgeler: ticari fatura, A.TR, çeki listesi, CMR; eksik belge uyarısı
- [x] Partner depoya gelen sevkiyat bildirimi (ASN), stok listesi (CSV içe aktarma)
- [x] Şirket kurulum süreci takibi (GmbH/UG, vergi no, EORI, LUCID)
- [x] **Bekleme yönetimi:** kayıtlar beklenirken panel açık; "bu arada hazırlayabilecekleriniz" listesi (ürün kartları, Almanca içerik onayı, ilk ASN), hatırlatmalar; yalnız satış ve ödeme adımları numara gelene kadar kilitli
- **Bitti sayılır:** İlk gerçek müşteriler panele girip kendi verisini görebiliyor

### Aşama 4 — Operasyon (pilot müşteriyle)

- [x] Sipariş, fulfillment iş emri, iade ve hasar kaydı
- [x] Maliyet yansıtma kuralları ve aylık müşteri faturası
- [x] Amazon/eBay adaptör arayüzü + demo modu; canlı Amazon adaptörü Aşama 6'da (sandbox doğrulaması bekliyor) — Almanca web mağaza: Aşama 7’de Shopify kanalı olarak
- [x] Partner performans skor kartı

### Aşama 5 — Otomasyon ve mobil

- [x] AI destekli müşteri mesajı yanıtı (Almanca mesaj, Türkçe çeviriyle onay)
- [x] Ürün içeriğinin Almancaya AI ile hazırlanması (insan onaylı)
- [x] DATEV aktarımı, KDV/OSS raporu
- [x] iOS / Android müşteri uygulaması (Expo / React Native, aynı API) — yayın ayarları hazır, mağaza hesapları bekliyor

## Paket kurgusu (taslak, rakip analizinden)

| Paket        | İçerik                                                                           | Kurulum                  | Aylık                        |
| ------------ | -------------------------------------------------------------------------------- | ------------------------ | ---------------------------- |
| Başlangıç    | UG/GmbH kuruluşu, vekâletname ve apostil rehberliği, vergi kaydı                 | UG ~€1.250, GmbH ~€3.000 | —                            |
| Operasyon    | Başlangıç + sanal ofis + muhasebe + stok/sevkiyat yazılımı                       | Başlangıç ile aynı       | ~€349                        |
| Pazara Giriş | Operasyon + depo + gümrük takibi + Amazon/eBay DE + Almanca sayfalar + pazarlama | İndirimli                | €499'dan, depo ve hacme göre |

Strateji: kuruluşu rakibe yakın fiyatla verip asıl geliri aylık operasyon ve satıştan almak. Kaynak analizler: _rakip-company-formation-germany.md_, _rakip-qonto-einzelunternehmen.md_.

## Kod dışı paralel işler (kullanıcı tarafı)

- [ ] Marka adı kesinleştirme + TÜRKPATENT / DPMA / EUIPO sorgusu, alan adları
- [ ] Almanya'daki avukat, noter ve Steuerberater iş ortağı; kuruluş maliyetinin netleşmesi
- [x] Noter ve sicil harç aralıkları IHK tablosundan (Mart 2026) doğrulandı; hesaplayıcı güncellendi — partner noter teklifi bekleniyor (`docs/mevzuat-dogrulama-2026-11.md`)
- [~] Vekâletname + apostil: apostil ücretsiz, vekâletname ~1.500–2.500 TL (2026 tarifesi) — süre partner noterle teyit edilecek
- [x] Ticaret vergisi asgari çarpanı %280 (2027): BGBl. 2026 I Nr. 197 ile doğrulandı
- [ ] Partner depo, nakliyeci, gümrük temsilcisi görüşmeleri; fiyat listesindeki taslak rakamların (€13/palet, €2,10→1,60 pick, €4 iade) partner maliyetiyle teyidi
- [ ] Mali temsilci ve AB sorumlu kişi (GPSR) iş ortağı
- [~] E-İhracat Genelgesi (13.04.2026) ve 10881 sonrası Karar okundu: Md. 15 (%50, ülke başına 3 yıl, %10 sınırı, liste/ön onay), depo kira desteği mülga, hedef ülkede +20 puan. Açık: Almanya'nın resmî ek listede yer alması, YLDA (10962), müşavir görüşü
- [ ] Stratejik hedef: Bakanlığın sipariş karşılama hizmeti sunan firma listesine girmek (girmeden "Bakanlık onaylı" ifadesi kullanılmaz). Md. 15/6 şartlarından KTÜN bazlı aylık rapor kodlandı; başvuru partner depo ile birlikte
- [x] GPSR, WEEE, PPWR/VerpackDG (12.08.2026'dan beri) ve 3 € vergi/A.TR durumu resmî kaynaklarla kontrol edildi; site güncellendi. Açık: H1'de A.TR tercihinin pratik uygulaması (gümrük müşaviri)
- [ ] Google Keyword Planner + Ads Transparency Center + Meta Ad Library ile hacim ve rakip reklam kontrolü (tarayıcı gerekli)
- [ ] İlk 1–3 pilot üretici
- [~] Kapı 0 karar belgeleri taslağı hazır (`docs/kapi-0-karar-belgeleri.md`): ithalatçı modeli, sözleşme yapısı, SLA — avukat ve müşavir onayı bekliyor

## Çalışma düzeni

- Her aşama ayrı branch (`phase-0-setup`, `phase-1-core` …), PR ile birleştirme
- Her aşama sonunda: ✅ yapılanlar · ⚠️ eksikler · ❓ karar bekleyenler · ▶️ sonraki adım
- Demo verisi canlıya çıkmaz; gerçek vaka ve yorumlar yalnızca izinle

## Aşama 6 — sağlamlaştırma (25.11.2026) ✅

- [x] Gerçek e-posta gönderimi (SMTP, Türkçe şablonlar, mock modda log)
- [x] Panelde ciro KPI'ı (kanal kırılımı, önceki döneme göre değişim) — web + mobil
- [x] Şifreleme anahtarı rotasyonu (sürümlü anahtarlık + `db:rotate-keys`)
- [x] S3 uyumlu belge depolama (SSE, üzerine yazma yok)
- [x] Nonce tabanlı CSP (e2e'de doğrulandı)
- [x] Canlı Amazon SP-API adaptörü (LWA, RDT, sayfalama, kargo onayı, stok) — sahte sunucuyla test edildi

## Aşama 7 — kanallar ve mobil yayın (25.11.2026) ✅

- [x] Canlı eBay adaptörü (OAuth, Fulfillment API, kargo bildirimi, Inventory API stok)
- [x] Almanca web mağaza kanalı: Shopify Admin GraphQL adaptörü + imzalı webhook (firma kendi mağazasını işletir)
- [x] Amazon/eBay sandbox modu (`INTEGRATIONS_SANDBOX=1`); panelden canlı kimlik bilgisi girişi (şifreli)
- [x] Mobil: anlık bildirimler (Expo), EAS derleme profilleri, simgeler, iOS gizlilik manifesti, mağaza kontrol listesi
- [x] Yerel Lighthouse ölçümü ve bulunan sorunların düzeltilmesi

## Aşama 8 — hesap silme (25.11.2026) ✅

- [x] Web (Hesabım) ve mobil uygulamadan kendi hesabını silme; parola + 2FA ile yeniden doğrulama
- [x] Kişisel verilerin anonimleştirilmesi, oturum ve cihaz anahtarlarının silinmesi; firma kayıtları korunur
- [x] Son firma sahibi ayrılınca ekibe bildirim; uygulama dışı bilgi sayfası `/hesap-silme` (mağaza şartı)

## Aşama 9 — yayına hazırlık (26.11.2026) ✅

- [x] Docker imajları (web standalone, worker paketli, migrate); salt okunur kapsayıcıda tam e2e geçti
- [x] Derin sağlık ucu + worker nabzı (izleme servisi için)
- [x] Bağımlılık taraması temiz; Dependabot; CI'da imaj derleme
- [x] Örnek dağıtım dosyası (`deploy/compose.example.yml`)

## Aşama 10 — mevzuat doğrulama ve destek raporu (26.11.2026) ✅

- [x] Resmî kaynak kontrolü: 3 € vergi + 2 € işlem ücreti, A.TR, GPSR, PPWR/VerpackDG, WEEE, ticaret vergisi, kuruluş masrafları, e-ihracat genelgesi
- [x] Site içerikleri ve hesaplayıcı güncellendi
- [x] KTÜN (GTIN) bazlı aylık sipariş karşılama raporu (panel + ekip CSV) — Bakanlık listesi şartı
- [x] Kapı 0 karar belgeleri taslağı

## Aşama 11 — Kapı 0 kodu ve kurallara uyum (26.11.2026) ✅

- [x] AB sorumlu taraf adımı (ithalatçı modeli, GPSR sorumlusu, LUCID/WEEE temsilci ve numaraları); kayıt yokken mal kabul bildirimi açılmaz (`EU_PARTY_GATE=0` ile kapatılabilir)
- [x] Panelde SLA göstergeleri: gümrükten mal kabule, zamanında gönderim (14:00 kesim, Berlin saati), iade işleme
- [x] Marka adı ve kuruluş fiyatları içerikte sabit değil; `brand.config.ts` ve `pricing.ts`'den

## Kalan işler (kod dışı / hesap gerektiren)

- Barındırma seçimi (Vercel + yönetilen DB veya AB'de kapsayıcı) ve izleme servisi kurulumu
- Amazon, eBay, Shopify: gerçek hesap veya sandbox ile ilk doğrulama
- Mobil: Apple/Google geliştirici hesapları, `eas init`, mağaza kayıtları ve inceleme için demo hesabı
- Kendi (Shopify'sız) Almanca mağaza istenirse: ödeme sağlayıcısı + hukuki metinlerle ayrı proje
- Yayın sonrası: securityheaders.com, Tag Assistant, Meta Events Manager, bağımsız sızma testi
- Hukuki metinler (avukat) ve KDV/DATEV eşlemesi (vergi danışmanı) doğrulaması

## Denetim görevi Faz 6–8 ve dropshipping (01.12.2026) ✅

Satış akışı (CRM hattı, uygunluk raporu, teklif revizyonu ve sözleşme kaydı, takip ve randevu),
pazarlama sitesi (yasak ifade koruması, rehberler, A/B ölçümü, katalog feed'i), pazaryeri
senkronu (stok, yeniden deneme, kanal iadeleri) ve dropshipping. Ayrıntı, kararlar, onay listeleri
ve kalan riskler: `docs/FINAL-RAPOR-FAZ-6-8.md`.
