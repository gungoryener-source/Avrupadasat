# Final rapor: Faz 6–8 ve dropshipping

Tarih: 1 Aralık 2026. Taban: `main` @ `4df428d` (Faz 5c). 8 commit, yaklaşık 9.100 satır ekleme.

**Çalışma koşulları:**

- Bu oturumun GitHub erişimi olmadı. İş, devir paketindeki kod üzerinde yerel olarak yapıldı ve `git am` ile uygulanacak yamalar halinde teslim edildi.
- Ortamın ağ izni Prisma motor indirmesine kapalıydı. Migration SQL'leri elle yazıldı ve üç yerel veritabanına uygulandı; CI'da `prisma migrate deploy` bunları normal şekilde uygular.
- Kullanıcı soruları ve plan onaylarını benim karara bağlamamı istedi. Verdiğim kararlar aşağıda gerekçeleriyle listeli.

**Doğrulama (her commit'te):**

- Prettier, lint ve typecheck temiz.
- Birim ve veritabanı testleri: 355 test (core 93, web 224, outbox 20, db 14, mobile 4).
- `next build` başarılı.
- Uçtan uca testler temiz veritabanında 10 aşamanın tamamında geçti (eskiden 6 aşama vardı; 7–10 yeni).

---

## 1. Faz özetleri

### Faz 6: Satış akışı

**6a. CRM hattı**

- ✅ Yapılanlar:
  - Aşamalar: Yeni → Görüşme → Rapor hazırlanıyor → Rapor gönderildi → Teklif → Kazanıldı / Kaybedildi.
  - Kayıp nedeni zorunlu; sorumlu atanabiliyor; aşama geçmişi tutuluyor.
  - 48 saatlik rapor sayacı ve gecikme hatırlatması; 7 gün hareketsiz kalan talep için hatırlatma.
  - Satış hunisi raporu: kanal, kampanya ve A/B varyantı kırılımı, kayıp nedenleri, CSV.
- ⚠️ Eksik: hatırlatmalar uygulama içi bildirim ve e-postayla gidiyor; Slack/WhatsApp kanalı yok.

**6b. Uygunluk raporu**

- ✅ Yapılanlar:
  - Sürümlü rapor; talep formu yanıtlarından ön dolduruluyor.
  - İçerik: kontrol listesi, gümrük ve ithalat KDV'si tahmini, şirket modeli, kanal önerisi, aylık maliyet.
  - Türkçe PDF; müşteri sayfası `/rapor/[token]` (30 gün geçerli); e-posta.
- ⚠️ Eksik: rapor yalnız Türkçe. Gümrük vergisi oranını ekip TARIC'ten elle giriyor; TARIC API bağlantısı yok.

**6c. Teklif ve sözleşme**

- ✅ Yapılanlar:
  - Teklif revizyonları (`-R2`); eski bağlantı geçersiz oluyor.
  - Dahil olan ve olmayan kalemler; kuruluş harcı aralığı.
  - Müşteri teklifi reddedebiliyor (neden zorunlu) veya soru sorabiliyor.
  - Süresi dolan teklif günlük işte kapanıyor.
  - Onay formunda ticaret unvanı, adres, unvan ve temsil yetkisi beyanı.
  - Sözleşme kaydında hizmet şartları ve AVV sürümleri ile metinlerin sha256 özetleri tutuluyor; müşteriye onay kopyası gidiyor.
  - Onay anında abonelik dilimi açılıyor. Önceden açılmıyordu ve faturalamada boşluk riski vardı.
- ❓ Karar bekleyen: AGB ve AVV metinleri avukat onayı bekliyor (`reviewed: false`).

**6d. Takip, randevu ve ölçüm**

- ✅ Yapılanlar:
  - Takip e-postası dizisi (+2/+7/+14 gün): yanıt gelince duruyor, her e-postada abonelikten çıkma bağlantısı var.
  - Görüşme randevusu `/gorusme-planla`: Almanya saati, .ics dosyası, ekip ekranı `/admin/randevular`.
  - Meta CAPI "Schedule" olayı (yalnız reklam onayıyla).
  - Google Ads çevrimdışı dönüşüm CSV'si.
- ⚠️ Eksik: takvim entegrasyonu yok (.ics yeterli görüldü). Google Ads API'sine otomatik yükleme yok; CSV elle yükleniyor.

### Faz 7: Pazarlama sitesi

- ✅ Yapılanlar:
  - Yasak ifade koruması: içerik birim testte taranıyor; ifade bulunursa derleme duruyor.
  - İki yeni rehber: depo fiyatları ve gümrük vergisi hesaplama. Rakamlar koddan geliyor.
  - Uzun sayfalarda ara CTA (rapor, görüşme, WhatsApp).
  - A/B varyantı talebe ve huni raporuna bağlanıyor.
  - Güven unsurları yapısı: yalnız izin referansıyla; boşken gizli.
  - Gizlilik metnindeki araç listesi tamamlandı.
  - Katalog feed'i: Google Merchant ve Meta için TSV/XML.
  - Belgeler: `docs/REKLAM-ANAHTAR-KELIME.md`, `docs/AVV-LISTESI.md`.
- ⚠️ Eksik:
  - "Şirket kurma süresi" rehberi yazılmadı; doğrulanmış süre verisi yok.
  - Lighthouse CI'a eklenmedi; yerel ölçüm RUNBOOK'ta.
  - `PRICE_LIST_VALID_FROM` boş (ticari karar).

### Faz 8: Pazaryeri kanalları

- ✅ Yapılanlar:
  - Satılabilir stok hesabı (SKT'si geçmiş partiler ve kanal tamponu düşülerek).
  - Değişenler parçalar halinde, tamamı günde bir kez gönderiliyor; değişiklik takibi veritabanı tetikleyicisiyle.
  - Üstel bekleme (15 dk → 24 sa).
  - Başarısız takip numarası bildirimi 8 kez yeniden deneniyor.
  - Kanal iadesi içe aktarım arayüzü.
  - Müşteri ayarları: aç/kapat, tampon; listeleme hazırlığı (GPSR, EAN, fiyat, içerik).
  - Ekip senkron panosu `/admin/kanallar`.
- ⚠️ Eksik:
  - Gerçek ve sandbox hesap olmadığı için canlı Amazon, eBay ve Shopify uçtan uca doğrulanmadı. `fetchReturns` canlı adaptörlerde boş.
  - Gerçek komisyonu kanal raporlarından çekme yok; firmanın girdiği oran kullanılıyor.
- ❓ Karar bekleyen: OTTO ve Kaufland adaptörleri (iş ortağı hesabı ve ticari karar).

### Dropshipping

- ✅ Yapılanlar:
  - Ürün bazında gönderim modu.
  - Siparişte depo ve tedarikçi satırları bölünüyor; tedarikçi başına PO açılıp e-posta gidiyor.
  - Tedarikçi portalı (hesapsız, yenilenebilir bağlantı): alıcı adresi, gümrük notu, takip numarası girişi → kanala bildirim.
  - Geciken PO hatırlatması.
- ⚠️ Eksik: toplama listesi PDF'i dropship satırlarını hâlâ gösteriyor; depo yalnız depo satırlarını kargolar. Tedarikçi faturası ve maliyet mutabakatı yok.

## 2. Verdiğim kararlar

| Konu                      | Karar                                                                                                                         | Gerekçe                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Takip e-postaları         | Dizi yalnız pazarlama izni olan taleplere gidiyor. İzni olmayanlara yalnız teklif bitiminden 2 gün önce tek hatırlatma.       | UWG § 7'ye göre tanıtım e-postası izin gerektirebilir; temkinli seçenek.        |
| Ölçüm                     | Teklif ve rapor sayfalarında etiket yüklenmiyor; kazanılan müşteri çevrimdışı CSV ile ölçülüyor.                              | Sayfa adresindeki token Meta ve Google'a sızmasın.                              |
| A/B testi                 | Varyant çerezle değil `?v=` ile atanıyor.                                                                                     | Test çerezi TDDDG § 25'e göre onay gerektirir.                                  |
| Takip e-postasından çıkış | Bağlantıyı açmak yetmiyor, düğmeye basmak gerekiyor.                                                                          | E-posta güvenlik tarayıcıları bağlantıyı otomatik açar.                         |
| Süre rehberi              | Yazılmadı.                                                                                                                    | Doğrulanmamış bilgi yazılmaz kuralı.                                            |
| OTTO/Kaufland             | Bu fazda yok.                                                                                                                 | Hesap ve ticari karar gerekiyor.                                                |
| Dropship kapsamı          | Stok tedarikçide, sipariş mevcut kanallardan, tedarikçi doğrudan gönderiyor, müşteriler arası pazar yeri yok, para akışı yok. | En az hukuki risk; mevcut altyapıyla uyumlu.                                    |
| Vercel cron               | `hatirlatmalar` günlük cron olarak eklendi.                                                                                   | Rapor gecikmesi, takip e-postaları ve teklif süre dolumu Vercel'de de çalışsın. |

## 3. Yeni ortam değişkenleri

Hepsi `.env.example` içinde açıklamalı.

| Değişken                       | Zorunlu mu | Açıklama                                                                       |
| ------------------------------ | ---------- | ------------------------------------------------------------------------------ |
| `GOOGLE_ADS_CONVERSION_WON`    | Hayır      | Çevrimdışı dönüşüm adı (kazanılan müşteri). Boşsa "Kazanilan musteri".         |
| `GOOGLE_ADS_CONVERSION_REPORT` | Hayır      | Çevrimdışı dönüşüm adı (gönderilen rapor). Boşsa "Uygunluk raporu gonderildi". |

Mevcut değişkenlerden `AUTH_SECRET` artık takip e-postası çıkış bağlantısının imzasında da kullanılıyor. Bu değer değişirse eski çıkış bağlantıları geçersiz olur.

## 4. Migration'lar

Hepsi geriye uyumlu; gereken yerlerde geri doldurma yapılıyor.

1. `20261201170000_crm_pipeline`: `LeadStatus.CONTACTED`, talep alanları, `LeadStageChange`. Geri doldurma: aşama zamanı, rapor hedefi, mevcut aşama kaydı.
2. `20261201180000_eligibility_report`
3. `20261201190000_quote_revisions`: `QuoteStatus.SUPERSEDED`, `QuoteQuestion`, sözleşme alanları. Geri doldurma: tekliflere kaynak bilgisi.
4. `20261201200000_followups_appointments`
5. `20261201210000_channel_sync`: veritabanı tetikleyicileri `stock_item_touch` ve `stock_lot_touch`. Prisma şeması tetikleyicileri bilmez; sonraki bir `migrate diff` bunları silmez, ama elle silinmemeli.
6. `20261201220000_dropship`

## 5. Açık TODO(verify) maddeleri

Kodda 39 madde var: `grep -rn "TODO(verify)" apps packages`. Bu fazlarda eklenenler:

- Avukat: AVV metni, TOM listesi ve alt işleyenler (`content/legal.ts`).
- Avukat: sözleşme metinleri, temsil yetkisi beyanı (`core/contract.ts`).
- Avukat: rapordaki sorumluluk reddi (`core/eligibility.ts` REPORT_DISCLAIMER).
- Avukat: takip e-postalarının UWG § 7 yorumu (`core/followup.ts`).
- Gümrük müşaviri: ithalat KDV'si matrahı, A.TR kapsamı, %7 indirimli oran (`core/eligibility.ts`, gümrük rehberi).
- Gümrük ve vergi: dropship'te IOSS, düşük değerli gönderi, ithalatçı modeli, ambalaj/WEEE yükümlülüğü (`core/dropship.ts`).
- Ticari: Google Ads dönüşüm adı ve değer politikası (`server/offline-conversions.ts`).
- AVV listesi durumu (`docs/AVV-LISTESI.md`).

## 6. Onay gereken noktalar

**Avukat (Rechtsanwalt)**

1. Hizmet şartları (AGB) ve yeni `/avv` sayfası. Onaylanınca `reviewed: true` yapılmalı; teklif onayındaki sürüm etiketindeki "-taslak" eki kendiliğinden kalkar.
2. Teklif onayındaki temsil yetkisi beyanı metni.
3. Uygunluk raporundaki sorumluluk reddi.
4. Takip e-postaları: izinsiz taleplere tek "süre doluyor" hatırlatmasının hukuki niteliği (UWG § 7 Abs. 3?).
5. Dropship: tedarikçinin alıcı adresini işlemesi (alt işleyen, AVV) ve tedarikçi portalı şartları.
6. Gizlilik metninde sağlayıcı adları (barındırma, e-posta) ve saklama süreleri.

**Vergi danışmanı (Steuerberater)**

1. Uygunluk raporundaki şirket modeli önerisinin metni (UG ve Türk firmasıyla satış).
2. İthalat KDV'sinin indirim konusu yapılabileceği ifadesi.
3. Dropship'te satıcının AB KDV yükümlülüğü (IOSS ve OSS).

**Gümrük müşaviri**

1. Gümrük kıymeti ve EUSt matrahı hesabı (rapor ve rehber).
2. A.TR ile gümrük vergisinin çoğunlukla uygulanmaması ifadesi ve kapsam dışı ürünler.
3. Dropship'te 150 € eşiği, IOSS ve tedarikçi portalındaki gümrük notları.

## 7. Son kontrol listesi (CLAUDE.md § 8)

| Kontrol                             | Durum                                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lighthouse skorları                 | Bu fazda ölçülmedi. Son yerel ölçüm RUNBOOK'ta (25.11.2026). Yayından önce `/`, `/fiyatlar`, iki yeni rehber ve `/gorusme-planla` için ölçülmeli.                                                            |
| Tag Assistant / Meta Events Manager | Canlı hesap gerekiyor; yapılmadı. Test kimlikleriyle (GTM-TEST123) onay davranışı e2e'de doğrulandı.                                                                                                         |
| Çerez onayı: onaysız istek yok      | ✅ Aşama 2'de, Faz 6 testinde (iletişim formu + randevu) ve Faz 7 testinde e2e ile doğrulandı.                                                                                                               |
| securityheaders.com                 | Canlı alan adı gerekiyor. Yeni token sayfaları (`/rapor`, `/takip-iptal`, `/tedarikci`) no-referrer, no-store ve noindex ile korunuyor.                                                                      |
| Kiracı izolasyon testleri           | ✅ Yeni modeller `forTenant` kapsamında (Supplier, DropshipOrder). Testler: katalog feed'i, kanal stoğu, tedarikçi seçimi ve token'ı, iş ortağının senkron panosu, müşterinin satış ekranlarına erişememesi. |
| Kalan riskler                       | Aşağıda.                                                                                                                                                                                                     |

**Kalan riskler**

1. Canlı pazaryeri entegrasyonları hiç gerçek hesapla denenmedi.
2. Hukuki metinler taslak; yayından önce avukat onayı şart.
3. Vercel'de hatırlatmalar ve senkron günde bir çalışıyor. Rapor gecikmesi bildirimi en fazla 1 gün gecikebilir; IONOS VPS'te worker ile saatlik/15 dakikalık çalışır.
4. Önizleme derlemeleri üretim veritabanına migration uyguluyor (devir belgesindeki risk sürüyor). Bu fazın 6 migration'ı birleştirilmeden önce ayrı bir önizleme veritabanı önerilir.
5. Tetikleyiciler Prisma şemasında görünmüyor; veritabanı başka araçla yeniden kurulursa migration'lardan uygulanmalı.

## 8. Sonraki adımlar

1. Yamaları repoya uygulayın, PR açın, CI'ı (5 kontrol) ve Vercel önizlemesini doğrulayın.
2. Avukat ve danışman listesini iş ortaklarına gönderin.
3. IONOS VPS açılınca Docker ile taşıma (worker sayesinde senkron ve hatırlatmalar sık çalışır).
4. Pazaryeri sandbox hesapları gelince canlı doğrulama (Faz 8 madde 1).
