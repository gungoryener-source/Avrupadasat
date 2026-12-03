# Final rapor: Gelişmiş dropshipping platformu (D1–D6)

Tarih: 2026-12-03 · Temel: `e8875a5` (Faz 6–8 final raporu) · 5 commit (D1, D2, D3, D4, D5–D6) + bu rapor

## 1. Kısa özet

Avrupadasat'a üç taraflı bir dropshipping sistemi eklendi:

| Taraf                                         | Ne yapar                                                                                                                                | Nerede                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Tedarikçi** (Türk üretici)                  | Başvurur, ürün/varyant/görsel/CSV yükler, siparişleri Türkiye'den gönderir veya stoğunu Almanya deposuna yollar, aylık mutabakatı görür | `/tedarikci-ol`, `/tedarikci-paneli`                   |
| **Satıcı** (mevcut müşteri firmalar, Model 1) | Katalogda arar, kâr hesaplar, ürünü tek tıkla kendi mağazasına ekler; stok/fiyat/sipariş/takip otomatik akar                            | `/panel/katalog`                                       |
| **Platformun kendi mağazası** (Model 3)       | Almanca B2C mağaza; ekip seçtiği ürünleri satar                                                                                         | `/shop` (varsayılan **kapalı**)                        |
| **Ekip**                                      | Tedarikçi ve ürün onayı, Almanca içerik taslağı, mağazaya alma, mutabakat                                                               | `/admin/tedarikciler`, `/admin/katalog`, `/admin/shop` |

Ana sayfaya dropshipping tanıtımı ve **onaylanan ürünlerle kendiliğinden dolan vitrin** eklendi. Ürün yoksa vitrin görünmez. Toptan fiyatı yalnız giriş yapmış satıcılar görür.

Onaylanan kararlar:

- Model 1'de para akışı **yalnız kayıt**: satıcı tedarikçiye doğrudan öder, platform aylık mutabakat raporu üretir.
- Mağaza `avrupadasat.com/shop` adresinde, `STORE_ENABLED` ile kapalı başlar (demoda açık).

## 2. Akışlar

### Tedarikçi

1. `/tedarikci-ol` üzerinden başvurur (KVKK ve tedarikçi şartları onayı, bot koruması, hız sınırı). Ekibe bildirim gider.
2. Ekip `/admin/tedarikciler/<id>` ekranında onaylar. Tedarikçiye "Tedarikçi hesabınız onaylandı" davet e-postası gider. Şifre belirleme ve **2FA zorunlu**.
3. Tedarikçi ürün ekler; görsel olmadan onaya gönderemez. Ekip onaylar veya düzeltme notuyla geri gönderir.
4. Onaylı üründe:
   - Başlık, açıklama, GPSR bilgisi veya varyant listesi değişirse ürün yeniden onaya düşer. Satıcılardaki stok bu sırada kesilmez, çünkü satıcı kendi onayladığı içerik kopyasını kullanır.
   - Fiyat ya da stok değişikliği onay gerektirmez.
5. Siparişler `/tedarikci-paneli/siparisler` ekranına düşer:
   - Alıcı adresi yalnız açık siparişte görünür.
   - Gümrük notu gösterilir.
   - Tedarikçi kargolar ve takip numarasını girer; numara satıcının kanalına iletilir.
6. **Almanya deposu** (`/tedarikci-paneli/almanya-deposu`):
   - Tedarikçi depo hesabı açar ve sevkiyat (ASN) bildirir.
   - Ekibin AB sorumlu kişi/ithalatçı bilgisini tamamlaması şarttır; eksikse ekibe görev düşer.
   - Mal kabulden sonra stok kataloğa yansır.
   - Bu yoldan giden siparişleri depo hazırlar; tedarikçi işlem yapmaz ve alıcı adresini görmez.

### Satıcı (Model 1)

1. `/panel/katalog`: arama, kategori ve gönderim yeri filtresi.
2. Ürün sayfası:
   - Gönderim yeri başına stok, tahmini teslim süresi ve kargo maliyeti.
   - **Kâr hesaplayıcı**: % marj + sabit marj, ,99 yuvarlama, kanal komisyonu, kargo.
3. **"Mağazama ekle"**:
   - DROPSHIP ürün kartı açılır: GTİN/EAN, GTİP, ağırlık/ölçü, GPSR, görsel.
   - Firma başına katalog tedarikçisi otomatik oluşur.
   - Almanca içerik varsa taslak olarak gelir; satıcı kendi onaylar.
4. **Otomatik senkron**: tedarikçinin stok, fiyat, onay veya askı değişikliği satıcı kartına yansır. Stok değişimi mevcut tetikleyiciyle pazaryerine gider.
5. Sipariş:
   - Tedarikçiye **toptan fiyatla** açılır; satıcının perakende fiyatı tedarikçiye gitmez.
   - Tüm satırlar Almanya stoğundan karşılanabiliyorsa **depo yolu** (1 iş günü), değilse Türkiye'den gönderim.
6. `/panel/katalog/mutabakat`: aylık tablo ve CSV. Ayın 1'inde satıcıya ve tedarikçiye bildirim gider.

### Mağaza (Model 3, `/shop`)

1. Ekip `/admin/shop` ekranında ürünü mağazaya alır. Şartlar:
   - Almanca başlık ve açıklama
   - GPSR AB sorumlu kişi
   - Görsel
   - Gıda, kozmetik ve elektronik şimdilik kapalı.
2. Mağaza fiyatı = tedarikçinin önerdiği satış fiyatı (KDV dahil).
3. Alıcı akışı:
   - Ürün sayfası: KDV dahil fiyat, "zzgl. Versandkosten" bağlantısı, Lieferzeit, GPSR bilgileri.
   - Sepet, kasa ve "Zahlungspflichtig bestellen".
   - Ödeme Stripe ile; anahtar yoksa test modu.
4. Ödemeden sonra:
   - Mağaza hesabında WEBSHOP siparişi açılır, ardından katalog PO'su (tedarikçi veya depo).
   - Alıcıya Almanca onay e-postası gider (Widerrufsbelehrung ve Muster-Widerrufsformular dahil).
   - Sipariş sayfası ve Rechnung PDF hazır olur.
   - Kargolanınca alıcıya e-posta gider.
5. `/retoure` iade portalı mağaza siparişlerini bulur.
6. Alıcı verisi, kalemler ve tutarlar **şifreli** (`ShopOrder.dataEnc`). E-posta yalnız hash olarak tutulur.

## 3. Teknik değişiklikler

**Migration'lar** (hepsi yalnız ekleme, geri uyumlu; 4 veritabanında uygulandı):

| Migration                         | İçerik                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `20261203180000_vendor_catalog`   | Vendor, VendorMember, CatalogProduct, CatalogVariant                          |
| `20261204090000_catalog_links`    | Supplier.vendorId, StockItem katalog bağlantısı ve fiyat kuralı               |
| `20261204120000_vendor_warehouse` | Tenant.vendorId (tedarikçi depo hesabı), DropshipOrder.route/warehouseOrderId |
| `20261204150000_shop`             | Tenant.systemRole, ShopOrder                                                  |

**Özel hesaplar:**

- Tedarikçi depo hesapları (`Tenant.vendorId`) ve mağaza hesabı (`Tenant.systemRole = "SHOP"`) mevcut depo ve sipariş akışını kullanır.
- Faturalama, abonelik, raporlar, müşteri listesi ve şirket işlemleri bu hesapları **hariç tutar**.

**Yeni modüller:**

| Katman          | Dosyalar                                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| core            | `catalog.ts` (doğrulama, CSV, fiyat kuralı, kâr, yol seçimi, teslim tahmini), `shop.ts`, `shop-legal.ts`, `pricing.ts` (gönderim tahminleri, mağaza kargo ücreti) |
| server          | `vendors.ts`, `catalog.ts`, `catalog-form.ts`, `catalog-seller.ts`, `vendor-warehouse.ts`, `shop.ts`, `shop-payments.ts`, `shop-invoice.ts`                       |
| outbox olayları | `shop.order_confirmed.v1`, `shop.order_shipped.v1`. `user.invited.v1` olayına isteğe bağlı `audience` alanı eklendi (eski olaylar etkilenmez).                    |

**Zamanlanmış işler:**

- `sync`: Almanya stoğu senkronu ve bekleyen depo yönlendirmeleri.
- `fatura`: ayın 1'inde mutabakat bildirimi.

**Ortam değişkenleri** (`.env.example`):

- `STORE_ENABLED` (varsayılan 0)
- `STRIPE_SECRET_KEY` (boşsa test ödemesi)

## 4. Testler

- Birim ve DB testleri: core 114, web 230, outbox 20, db 14, mobile 4 — hepsi geçiyor.
- Yeni DB testleri:
  - `vendor-catalog`: başvuru, onay, davet, izolasyon, CSV.
  - `catalog-seller`: mağazaya ekleme, senkron, sipariş, kargo, mutabakat, izolasyon.
  - `vendor-warehouse`: ASN, mal kabul, depo yolu, depo kargosu.
  - `shop`: ödeme, karşılama, kargo; Stripe adaptörü.
- **Uçtan uca 15 aşamanın hepsi geçiyor.** Yeni aşamalar:

| Aşama | Kapsam                                    |
| ----- | ----------------------------------------- |
| 11    | Tedarikçi akışı                           |
| 12    | Satıcı kataloğu, sipariş, mutabakat       |
| 13    | Almanya deposu                            |
| 14    | Mağaza: ödeme, fatura, kargo, iade        |
| 15    | Ana sayfa vitrini, /dropshipping, sitemap |

- İzolasyon testleri:
  - Tedarikçi başka tedarikçinin ürününü, görselini veya siparişini göremez ve değiştiremez.
  - Firma başka firmanın kartına fiyat kuralı uygulayamaz ve mutabakatını göremez.
  - Tedarikçi müşteri ve ekip paneline giremez.
  - Ziyaretçi toptan fiyatı göremez; API de sızdırmaz.

## 5. Hukuki ve vergi soru listesi (yayından önce)

Kod hiçbir hukuki karar vermez. Aşağıdakiler `TODO(verify)` olarak işaretli.

**Avukat:**

1. Tedarikçi şartları (`/tedarikci-sartlari`): sorumluluk paylaşımı, komisyon modeli, askı ve ceza şartları.
2. Mağaza (Model 3) hukuki metinleri: AGB, Widerrufsbelehrung, Datenschutz, Versand ve Impressum'un mağaza için uygunluğu. Köşeli parantezli karar noktaları:
   - İade kargo masrafını kim öder?
   - Rücksendeadresse
   - Vertragsschluss zamanı
   - Ödeme yöntemleri
   - **§ 36 VSBG** beyanı
3. Platform "Verkäufer" olarak satıcı sayıldığında yükümlülükler: GPSR (distribütör/ithalatçı), ElektroG/WEEE ve BattG (elektronik kapalı), LUCID ambalaj kaydı (mağaza hesabı adına).
4. Tedarikçinin Almanya deposu: ithalatçı modeli ve AB sorumlu kişi (kim, hangi sözleşme).
5. Gıda ve kozmetik (LMIV, Kosmetik-VO) ile Grundpreis (PAngV) gerektiren ürünler. Bu kategoriler şimdilik mağazaya alınamıyor.
6. Tedarikçi doğrulama belgeleri listesi (vergi levhası, sicil, yetkili satıcı belgesi).

**Vergi danışmanı:**

1. Mağaza satışlarında KDV: tüm alıcılar şu an Almanya'da; AB'ye açılırsa OSS.
2. Türkiye'den doğrudan B2C gönderimde ithalat KDV'si ve gümrük; IOSS ve "DDP" sorusu.
3. Shop fatura numaralandırması (şu an sipariş numarası, tekil ama ardışık değil) ve B2C fatura biçimi.
4. Mutabakat (yalnız kayıt) modelinde platformun aracı sayılıp sayılmadığı; komisyon alınacaksa faturalama.

**İşletme kararı:**

1. Mağaza kargo ücreti (taslak: 4,90 €, 49 € üzeri ücretsiz).
2. Tedarikçi depo ücretleri. Depo hesapları şu an faturalanmıyor.
3. Kargo tahminleri: kargo anlaşmalarıyla kesinleşecek.
4. Satıcılara gösterilen pazaryeri komisyon oranları: güncel tarifeyle kontrol edilecek.

**Teknik:**

- Stripe webhook (`checkout.session.completed`): alıcı dönüş sayfasını kapatırsa ödeme şu an zamanlanmış işle de yakalanmıyor.

## 6. Yayına alma kontrol listesi

1. Migration'ları sırayla uygulayın: `prisma migrate deploy` veya `migrate.sh`.
2. Ortam: `STORE_ENABLED=0` bırakın. Mağaza için avukat ve vergi onayından sonra `STRIPE_SECRET_KEY` ve `STORE_ENABLED=1`.
3. Ekip rollerinde `vendor.manage` izni: Yönetici, Müdür, Satış ve Operasyon rollerinde var.
4. İlk tedarikçileri `/tedarikci-ol` üzerinden alın, onaylayın ve ürün onaylayın. Vitrin kendiliğinden dolar.
5. Mağaza açılmadan önce:
   - `SHOP_LEGAL_REVIEWED = true` (`core/shop-legal.ts`), metinlerdeki köşeli parantezler doldurulmuş olmalı.
   - Mağaza hesabı için AB sorumlu kişi ve LUCID bilgisi girilmeli.
