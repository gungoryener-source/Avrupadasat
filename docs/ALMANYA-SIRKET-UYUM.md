# Almanya şirketi: sistem kaydı ve hukuki yükümlülükler — 05.12.2026

Bu rapor hukuki veya vergisel görüş değildir. Kesin uygulama Steuerberater ve Rechtsanwalt teyidiyle yapılır. Teyit gerektiren maddeler `TODO(verify)` olarak işaretlidir.

## 1. Sisteme işlenen şirket bilgileri

| Alan                    | Değer                                                    | Ortam değişkeni                        |
| ----------------------- | -------------------------------------------------------- | -------------------------------------- |
| Tüzel biçim             | Einzelunternehmen (şahıs işletmesi) — `TODO(verify)`     | `COMPANY_LEGAL_FORM=einzelunternehmen` |
| Sahip (yasal ad)        | Özgür Altinisik                                          | `COMPANY_NAME`                         |
| İşletme adı             | Avrupadasat → belgelerde "Özgür Altinisik – Avrupadasat" | `COMPANY_TRADE_NAME`                   |
| Adres (işletme merkezi) | Alamannenweg 8, 74360 Ilsfeld, Deutschland               | `COMPANY_STREET/ZIP/CITY`              |
| Telefon                 | +49 173 1249229                                          | `COMPANY_PHONE`                        |
| E-posta                 | info@insektenschutzonline.de — `TODO(verify)`, bkz. § 4  | `COMPANY_EMAIL`                        |
| USt-IdNr.               | DE420613630                                              | `COMPANY_VAT_ID`                       |
| EORI                    | DE677510873433069                                        | `COMPANY_EORI`                         |
| Depo adresi             | Adolf-Scheufelen-Straße 33, 73252 Lenningen              | `WAREHOUSE_ADDRESS`                    |
| IBAN / BIC / Banka      | **Eksik**: gerçek ortamda fatura kesilmez                | `COMPANY_IBAN/BIC/BANK`                |

Ticaret sicili bilgisi verilmediği için işletmenin sicile kayıtlı olmadığı (Kleingewerbe) varsayıldı.

Değerler koda yazılmaz, sunucudaki `.env.production` dosyasında tutulur. Herkese açık alanlar (IBAN hariç) Impressum gibi statik sayfalara derleme sırasında gömülür.

## 2. Bu şirkete göre yazılımda yapılanlar

| Konu                             | Ne değişti                                                                                                                                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tüzel biçim desteği              | `COMPANY_LEGAL_FORM`: `einzelunternehmen`, `ek`, `gmbh`, `ug`. Şahıs işletmesinde sicil ve Geschäftsführer alanları zorunlu değil. Boş bırakılırsa eski davranış (sermaye şirketi) geçerli.                                        |
| Impressum (§ 5 DDG)              | Anbieter: "Özgür Altinisik – Avrupadasat · Einzelunternehmen" + adres. Temsil satırı **"Inhaber"** ("Geschäftsführer" ifadesi yalnız tüzel kişilerde kullanılır). İletişim, USt-IdNr. Sicil bölümü şahıs işletmesinde gösterilmez. |
| "Çok yakında" sayfası            | Alt kısma açılır Impressum eklendi (avrupadasat.com da işletme sitesi sayılır).                                                                                                                                                    |
| KVKK ve gizlilik metinleri       | Veri sorumlusu olarak Özgür Altinisik, Ilsfeld adresi otomatik yazılır.                                                                                                                                                            |
| Faturalar (§ 14 UStG)            | Satıcı adı sahibin adıyla birlikte; şahıs işletmesinde "[Registergericht, HRB]" ve "Geschäftsführung" yer tutucuları basılmaz. E-fatura (Factur-X XML) zaten üretiliyor.                                                           |
| Mağaza metinleri (AGB, Widerruf) | Satıcı adı, e-posta ve telefon aynı kaynaktan.                                                                                                                                                                                     |
| Depo                             | Lieferschein, kargo etiketi göndericisi, iade sayfası ve iade adresi Lenningen deposunu gösterir.                                                                                                                                  |
| EORI                             | Yeni alan (biçim denetimi var). Impressum'da gösterilmez, gümrük belgeleri için tutulur.                                                                                                                                           |
| Derleme kontrolü                 | Bu bilgilerle "Impressum için eksik şirket bilgisi" uyarısı kalkıyor. Yalnız avukat onayı uyarısı sürüyor.                                                                                                                         |
| Testler                          | `company.config.test.ts` (7 test). Core 121/121, web 230/230 geçti.                                                                                                                                                                |

## 3. Almanya'daki yükümlülükler (bu işletmeye göre)

Durum: ✅ sistemde karşılandı · ⚠️ işletme sahibinin yapması gereken · ❓ karar/teyit bekliyor

### Kuruluş ve kayıt

| #   | Yükümlülük                          | Durum | Açıklama                                                                                                                                                                                                                                     |
| --- | ----------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Gewerbeanmeldung (faaliyet kapsamı) | ⚠️    | Mevcut işletmenin kaydı Avrupadasat hizmetlerini kapsamıyorsa Ilsfeld belediyesinde **Gewerbeummeldung** gerekir. Yeni faaliyetler: depolama/fulfillment, lojistik koordinasyonu, çevrimiçi ticaret/dropshipping, yazılım hizmeti, aracılık. |
| 2   | Lenningen deposu                    | ❓    | Depo kendi kiranızdaysa Lenningen'de işletme yeri (Betriebsstätte) bildirimi gerekebilir. Partner 3PL deposuysa onunla depolama sözleşmesi gerekir. `TODO(verify)`                                                                           |
| 3   | Finanzamt bildirimi                 | ⚠️    | Yeni faaliyet ve beklenen ciro Finanzamt'a bildirilir. USt-IdNr. var ✅. Kleinunternehmer olup olmadığınız teyit edilmeli; sistem faturaları %19 KDV ile kesiyor. `TODO(verify)`                                                             |
| 4   | Ticaret sicili (e.K.)               | ❓    | İşletme "kaufmännisch eingerichteter Geschäftsbetrieb" düzeyine ulaşırsa sicil kaydı zorunlu olur (HGB § 1). Sistem `ek` biçimini destekliyor; kayıt olursa iki alan doldurulur.                                                             |
| 5   | IHK üyeliği                         | —     | Gewerbe kaydıyla kendiliğinden (IHK Heilbronn-Franken).                                                                                                                                                                                      |
| 6   | Marka                               | ❓    | "Avrupadasat" için DPMA/EUIPO tescil araştırması yapılmalı (açık karar).                                                                                                                                                                     |

### İnternet sitesi ve iletişim

| #   | Yükümlülük                          | Durum | Açıklama                                                                                                                                          |
| --- | ----------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7   | Impressum (§ 5 DDG)                 | ✅    | Ad, adres, telefon, e-posta, USt-IdNr. Avukat onayı ❓ (`reviewed: false`).                                                                       |
| 8   | OS-Plattform bağlantısı             | ✅    | Platform 20.07.2025'te kapandı; bağlantı artık konmamalı. Sistemde yok.                                                                           |
| 9   | Sosyal medya ve pazaryeri Impressum | ⚠️    | LinkedIn şirket sayfası, Amazon/eBay satıcı hesapları ve e-posta imzasına aynı bilgiler veya Impressum bağlantısı eklenmeli.                      |
| 10  | İş yazışmaları                      | ⚠️    | Kayıtsız tacir yazışmalarda adını ve adresini kullanmalı; yalnız işletme adı yetmez. Sistem belgeleri ✅. E-posta imzası ve teklif şablonları ⚠️. |
| 11  | Çerez onayı (TDDDG)                 | ✅    | Onaysız ölçüm yok (e2e testli).                                                                                                                   |
| 12  | Erişilebilirlik (BFSG)              | ✅    | 10 kişiden az çalışan ve 2 milyon € altı cirolu hizmet işletmesi muaf. Site yine de WCAG AA hedefli. Sınır aşılırsa yeniden bakılır.              |

### Veri koruma

| #   | Yükümlülük                             | Durum | Açıklama                                                                                                                                                    |
| --- | -------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 13  | DSGVO veri sorumlusu bilgisi           | ✅    | Gizlilik metninde Özgür Altinisik.                                                                                                                          |
| 14  | Veri işleme sözleşmeleri (AVV)         | ⚠️    | IONOS (sunucu), e-posta servisi, depo ve kargo ile imzalanmalı. Liste: `docs/AVV-LISTESI.md`.                                                               |
| 15  | İşleme faaliyetleri kaydı (VVT) ve TOM | ⚠️    | Yazılı tutulmalı. Teknik önlemler sistemde mevcut.                                                                                                          |
| 16  | Veri koruma görevlisi                  | —     | Kişisel veriyle düzenli çalışan 20 kişinin altında genelde gerekmez (§ 38 BDSG).                                                                            |
| 17  | KVKK (Türk kullanıcılar)               | ❓    | Aydınlatma metni ✅. Yurt dışında yerleşik veri sorumlusu olarak VERBIS kaydı ve Türkiye temsilcisi gerekip gerekmediği avukatla netleşmeli. `TODO(verify)` |

### Vergi ve muhasebe

| #   | Yükümlülük                          | Durum | Açıklama                                                                                                                                               |
| --- | ----------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 18  | Fatura zorunlu alanları (§ 14 UStG) | ✅/⚠️ | Alanlar hazır; **IBAN eksik**.                                                                                                                         |
| 19  | E-fatura alma                       | ⚠️    | 2025'ten beri tüm işletmeler e-fatura alabilmeli. Gelen faturalar için posta kutusu ve arşiv düzenlenmeli.                                             |
| 20  | E-fatura kesme                      | ✅    | Factur-X XML üretiliyor. Zorunluluk: 2026 cirosu 800.000 € üstündeyse 1.1.2027'den, değilse 1.1.2028'den.                                              |
| 21  | Defter, arşiv (GoBD)                | ✅/⚠️ | Kesilen fatura değiştirilemiyor, DATEV CSV hazır. Saklama süreleri ve arşiv yöntemi Steuerberater ile.                                                 |
| 22  | Mevcut işletmeden ayrım             | ❓    | Insektenschutz işi ile Avrupadasat aynı şahıs işletmesinde: tek USt-IdNr., tek beyanname. Fatura numara serisi ve gelir ayrımı müşavirle belirlenmeli. |

### Hizmetlerin yasal sınırları

| #   | Yükümlülük                                  | Durum | Açıklama                                                                                                                                                                                                                                             |
| --- | ------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 23  | Vergi danışmanlığı yetkisi (StBerG)         | ✅/⚠️ | Vergi işlerinde yardım yalnız yetkili kişilerce yapılabilir. Sitede bağımsızlık beyanı var ✅. Vergi kaydı ve beyanname işleri partner Steuerberater üzerinden yürümeli; yazılı işbirliği sözleşmesi ⚠️.                                             |
| 24  | Hukuki hizmet (RDG)                         | ✅/⚠️ | Şirket kuruluşu "koordinasyon" olarak sunuluyor; sözleşme ve tavsiye partner avukattan.                                                                                                                                                              |
| 25  | EORI kullanımı                              | ⚠️    | Bu EORI **Özgür Altinisik'e** ait. Yalnız kendi adınıza yaptığınız ithalatlarda kullanılmalı. Müşteri mallarında müşterinin kendi EORI'si ve gümrük temsilcisi kullanılmalı. Aksi halde gümrük vergisi ve ithalat KDV'si sorumluluğu size geçebilir. |
| 26  | Ürün sorumluluğu (GPSR, Yön. 2019/1020 m.4) | ❓    | AB'de başka sorumlu aktör yoksa fulfillment sağlayıcı sorumlu sayılabilir. İthalatçı modeli kararı (Kapı 0, K0-1) bu işletmeye göre verilmeli.                                                                                                       |
| 27  | Kendi mağazanız (/shop)                     | ❓    | Satıcı Özgür Altinisik olursa: LUCID ambalaj kaydı (VerpackDG), elektronikte stiftung ear, Widerruf metinleri, ürün güvenliği bilgileri bu ad üzerine. Mağaza kapalı (`STORE_ENABLED=0`) kalmalı.                                                    |
| 28  | Depolama sözleşmesi ve sigorta              | ⚠️    | Başkasının malını saklamak (HGB'deki depolama işi) sorumluluk doğurur. İşletme sorumluluk sigortası ve depodaki mal için sigorta, AGB'de sorumluluk sınırları (avukat).                                                                              |

### Risk notu: sınırsız sorumluluk

Şahıs işletmesi sahibi işletme borçlarından **kişisel varlığıyla sınırsız** sorumludur. Depoda müşteri malı, gümrük ve ürün sorumluluğu riskleri düşünüldüğünde, ileride bir **GmbH veya UG** kurmak Steuerberater ile değerlendirilmeli ❓.

Sistem hazır: biçim `gmbh` yapılıp sicil ve Geschäftsführer bilgileri girilince tüm belgeler yeni şirkete geçer.

## 4. Karar bekleyenler

1. **Impressum e-postası:** info@insektenschutzonline.de başka bir işin alan adı. Ziyaretçi için kafa karıştırıcı olabilir. Öneri: avrupadasat.com'da bir posta kutusu (ör. info@avrupadasat.com) açıp `COMPANY_EMAIL` olarak girmek. IONOS'ta MX kayıtları zaten var.
2. Tüzel biçim teyidi (Einzelunternehmen, sicilsiz) ve Kleinunternehmer durumu.
3. Lenningen deposunun statüsü: kendi kiranız mı, partner mi?
4. IBAN, BIC ve banka bilgisi (fatura için).
5. Avukat onayı: Impressum, gizlilik, hizmet şartları, AVV.

## Kaynaklar

- § 5 DDG (buzer.de, BGBl. 2026 I Nr. 29); IHK Regensburg ve IHK Rhein-Neckar, Impressum merkblatt (Ocak 2026)
- IHK Bayreuth / IHK Stuttgart: OS-Plattform 20.07.2025'te kapatıldı (VO (EU) 2024/3228)
- IHK Köln / IHK Konstanz: kayıtsız tacirlerin iş yazışmaları
- IHK Oldenburg: kayıtsız tacirin sınırsız sorumluluğu
- IHK Berlin / IHK Cottbus: BFSG Kleinstunternehmen istisnası
- IHK Frankfurt / IHK Stuttgart / DATEV: E-fatura takvimi
- gesetze-im-internet.de: StBerG §§ 2, 5
- `docs/mevzuat-dogrulama-2026-11.md` (GPSR, VerpackDG/LUCID, Yön. 2019/1020)
