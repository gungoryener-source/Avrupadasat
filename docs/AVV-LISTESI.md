# Veri işleme sözleşmesi (AVV, DSGVO Md. 28) gereken servisler

Durum yayından önce doldurulur. TODO(verify): avukat — liste ve sözleşme kopyaları.

| Servis                                   | Kullanım                           | Ortam değişkeni                    | Veri                              | AVV durumu                          |
| ---------------------------------------- | ---------------------------------- | ---------------------------------- | --------------------------------- | ----------------------------------- |
| Barındırma (Vercel / IONOS VPS)          | Site, panel                        | —                                  | Tüm uygulama verisi               | ☐                                   |
| Veritabanı (Neon / sunucuda PostgreSQL)  | Kayıtlar                           | `DATABASE_URL`                     | Tüm uygulama verisi               | ☐ (sunucuda ise barındırma AVV'si)  |
| E-posta (SMTP / Resend / Postmark)       | Bildirim, teklif, rapor            | `MAIL_PROVIDER`                    | Ad, e-posta, içerik               | ☐                                   |
| Belge depolama (S3 uyumlu, ör. IONOS S3) | Belgeler, iade fotoğrafları        | `STORAGE_DRIVER=s3`                | Belgeler                          | ☐                                   |
| Cloudmersive                             | Virüs taraması                     | `CLOUDMERSIVE_API_KEY`             | Yüklenen dosyalar                 | ☐ + veri konumu kontrolü            |
| Anthropic (Claude API)                   | Almanca ürün metni, mesaj çevirisi | `ANTHROPIC_API_KEY`                | Ürün bilgisi, mesajlar            | ☐                                   |
| Cloudflare Turnstile                     | Form koruması                      | `TURNSTILE_SECRET_KEY`             | IP, tarayıcı                      | ☐                                   |
| Google (GTM, Analytics, Ads)             | Ölçüm (onayla)                     | `GTM_ID`                           | Çerez kimlikleri, hash'li e-posta | ☐ (Google Ads veri işleme şartları) |
| Meta (Pixel, CAPI)                       | Reklam ölçümü (onayla)             | `META_PIXEL_ID`, `META_CAPI_TOKEN` | Hash'li e-posta/telefon, IP       | ☐                                   |
| Kargo firmaları (DHL, DPD, GLS)          | Etiket                             | `CARRIER_MODE=live`                | Alıcı adı, adres                  | Genelde bağımsız sorumlu; ☐ kontrol |
| Ödeme (Stripe / GoCardless)              | Tahsilat                           | `PAYMENT_PROVIDER`                 | Fatura, IBAN                      | Genelde bağımsız sorumlu; ☐ kontrol |
| Expo Push                                | Mobil bildirim                     | `EXPO_ACCESS_TOKEN`                | Cihaz token'ı, bildirim metni     | ☐                                   |
| Depo iş ortağı                           | Fulfillment                        | —                                  | Alıcı adı, adres                  | ☐ (alt işleyen)                     |

Platform müşterileri için Avrupadasat'ın kendisi işleyendir: `/avv` sayfasındaki şablon
(teklif onayında sürüm ve özetle kaydedilir) bu ilişkiyi düzenler.
