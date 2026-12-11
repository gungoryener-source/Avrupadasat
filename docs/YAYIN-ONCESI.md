# Yayın öncesi yapılacaklar — 11.12.2026

Durum: ✅ hazır · 🔧 sunucuda komutla yapılır · 👤 karar/işlem sizde · ⚖️ avukat/müşavir onayı

## A. Sunucu (sırayla)

| #   | İş                                                   | Komut / yer                                                                            | Durum                                     |
| --- | ---------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | Şirket ve depo bilgileri, kodun son hâli             | 6 Aralık sunucu komutu (`.env.production` + `setup.sh`)                                | 🔧 bekliyor (canlı Impressum hâlâ şablon) |
| 2   | Sağlamlaştırma, gece yedeği, aylık TARIC yenileme    | `sudo bash deploy/vps/harden.sh`                                                       | 🔧 betik hazır                            |
| 3   | Root parolasını değiştirme, SSH anahtarı             | README → "SSH'yi anahtarla girişe çevirmek"                                            | 👤                                        |
| 4   | E-posta gönderimi (info@avrupadasat.com, IONOS SMTP) | README → "E-posta gönderimi"                                                           | 👤 posta kutusu + parola                  |
| 5   | Yapay zekâ araştırması                               | `ANTHROPIC_API_KEY` (Console'da web araması açık)                                      | 👤                                        |
| 6   | Virüs taraması                                       | README → "Virüs taraması"                                                              | 🔧 isteğe bağlı                           |
| 7   | Hazırlık kontrolü                                    | `sudo bash deploy/vps/golive-check.sh`                                                 | 🔧 betik hazır                            |
| 8   | Yayına alma (demo kapanır, www/test yönlenir)        | `sudo RESET_DB=1 ADMIN_EMAIL=… ADMIN_NAME=… bash deploy/vps/launch.sh avrupadasat.com` | 🔧 en son                                 |

## B. Kararlar ve fiyatlar 👤

- "Yalnız vergi numarası" hizmet ücreti → `pricing.ts` `vatRegistrationService`
- Nakliye (palet) ve gümrük müşaviri tarifesi → `pricing.ts` `freightDefaults`
- Paket fiyatlarının kesinleşmesi (fiyat listesi sürümü şu an "taslak")
- IBAN / BIC / banka (`COMPANY_IBAN` …) — yoksa gerçek fatura kesilmez
- Lenningen deposunun statüsü (kendi kira mı, partner mi)
- Partnerler: Steuerberater, avukat, gümrük temsilcisi, nakliyeci
- Ölçüm: Google Tag Manager, Google Ads dönüşüm etiketleri, Meta Pixel kimlikleri; Search Console

## C. Hukuki metinler ⚖️

Sitede avukat onayı bekleyen 8 sayfa var (`reviewed: false`); derleme kontrolü bunları listeler.
Kalan yer tutucular (şirket bilgileri girilince çoğu kendiliğinden kalkar):

| Yer                                 | Yer tutucu                                       | Nasıl kalkar                     |
| ----------------------------------- | ------------------------------------------------ | -------------------------------- |
| Hizmet şartları → Uygulanacak hukuk | `[Belirlenecek]`                                 | ⚖️ avukat                        |
| Hizmet şartları → ürün sorumluluğu  | `[İthalatçı sorumluluğu modeli — Kapı 0 kararı]` | ⚖️ K0-1 kararı                   |
| Mağaza metinleri (AGB, Widerruf)    | `[Zahlungsarten…]` vb.                           | Mağaza kapalı; açılmadan önce ⚖️ |
| Impressum, gizlilik, AVV            | `[Firmenname]`, `[adres]` …                      | Sunucu adımı A1                  |

Ayrıntılı yükümlülük listesi: `docs/ALMANYA-SIRKET-UYUM.md`.

## D. İçerik 👤

- Ekip, iş ortağı avukat ve Steuerberater adları (izinli)
- Gerçek ve izinli başarı hikâyeleri; m², müşteri sayısı gibi kanıtlar
- Gerçek fotoğraflar (depo, ekip)
- Sosyal medya (LinkedIn) ve pazaryeri hesaplarına Impressum bilgisi

## E. Yayın günü kontrol listesi (CLAUDE.md § 8.5)

- [ ] `golive-check.sh` → 0 engel
- [ ] Lighthouse (mobil): LCP < 2,5 sn, CLS < 0,1
- [ ] Çerez onayı: "Reddet" ile hiçbir ölçüm isteği gitmiyor (e2e testi + tarayıcıda elle)
- [ ] Google Tag Assistant ve Meta Events Manager test olayları
- [ ] securityheaders.com → A
- [ ] Firmalar arası izolasyon testleri (CI'da)
- [ ] İlk yönetici girişi, 2FA kurulumu, test talebi → rapor → teklif akışı
- [ ] Ertesi sabah: `/root/yedek` içinde gece yedeği var mı
