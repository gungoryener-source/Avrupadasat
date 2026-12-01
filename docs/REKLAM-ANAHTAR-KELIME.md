# Google Ads: anahtar kelime → açılış sayfası planı (Faz 7)

Kaynak: CLAUDE.md § 7c. Bütçe kararı test edilmeden verilmez. Metinlerde "ihracatçı firmalar için"
ifadesi oturum/göç aramalarını ayırır.

## Reklam grupları

| Reklam grubu         | Eşleme                               | Örnek ifadeler                                                               | Açılış sayfası                |
| -------------------- | ------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------- |
| Almanya depo         | phrase / exact                       | "almanya depo kiralama", [almanya'da depo], "almanya depo fiyatları"         | `/lp/almanyada-depo`          |
| Almanya şirket kurma | phrase / exact                       | "almanya gmbh kurmak", "almanya'da şirket kurmak", [almanya şirket kuruluşu] | `/lp/almanyada-sirket-kurmak` |
| Amazon Almanya       | phrase                               | "amazon almanya satış", "amazon.de satıcı olmak"                             | `/lp/amazon-almanya`          |
| E-ihracat Almanya    | phrase (düşük hacim, ana tema değil) | "almanya'ya e-ihracat"                                                       | `/lp/almanyaya-e-ihracat`     |

"almanya fulfillment" ve "e-ihracat almanya" ana tema yapılmaz (düşük hacim).

## A/B testi

- Varyantlar adresle seçilir: `?v=a` (varsayılan) ve `?v=b`. Google Ads'te "Deneme" (Experiment)
  ile trafik bölünür veya iki reklam farklı son URL kullanır.
- Varyant çerezle **atanmaz**: test çerezi TDDDG § 25'e göre onay gerektirir; adres parametresi
  onaysız ziyaretçide de çalışır.
- Talep formu varyantı `landingVariant` (ör. `amazon-almanya:b`) olarak talebe yazar.
  Ekip → Raporlar → Satış hunisi → "Reklam sayfası A/B varyantları" tablosu dönüşümü verir.

## Dönüşüm ölçümü

- Tarayıcı: rapor formu (`generate_lead`), görüşme (`schedule`) — yalnız çerez onayıyla.
- Çevrimdışı: Satış hunisi sayfasındaki "Google Ads dönüşümleri" CSV'leri (kazanılan müşteri,
  gönderilen rapor). Google Ads'te aynı adla "İçe aktarma" türünde dönüşüm oluşturun
  (`GOOGLE_ADS_CONVERSION_WON`, `GOOGLE_ADS_CONVERSION_REPORT`).
- Teklif ve rapor sayfalarında ölçüm etiketi yüklenmez (adresteki token sızmasın).

## Negatif kelimeler (hesap düzeyi liste)

deport, depozito, depo savaşları, iş ilanları, depo sorumlusu, ecza deposu, araç kiralama,
giriş, sipariş, vergi iadesi, tax free, sigara, altın, araba, togg, oturum, vize

Ek öneri (test sonrası karar): iş, eleman, maaş, ikinci el, kiralık daire.
