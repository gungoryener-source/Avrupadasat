import { brand } from "@avrupadasat/core/brand.config";
import {
  company,
  companyAddress,
  hasRegister,
  isSoleTrader,
  representation,
} from "@avrupadasat/core/company.config";
import { isDemo } from "@avrupadasat/core/demo";
import type { ContentPage } from "./types";

/**
 * Hukuki metin ŞABLONLARI — yayından önce avukat onayı gerekir (CLAUDE.md § 4).
 * Şirket bilgileri ortam değişkenlerinden (company.config) doldurulur; eksik olanlar köşeli
 * parantezli yer tutucu olarak kalır. Onaylanan sayfada `reviewed: true` yapılır.
 */
const U = "2026-11-25";
const DRAFT_TEXT =
  "Bu metin taslaktır; yayından önce hukuk danışmanı tarafından gözden geçirilecektir.";
/** "Taslak" uyarısı yalnız demoda görünür (yayında: onaysız sayfa için derleme uyarısı) */
const DRAFT = isDemo() ? DRAFT_TEXT : "";

const c = company();
const or = (value: string, placeholder: string) => value || placeholder;
const ADDRESS = or(companyAddress(c), "[adres]");
const REP = representation(c);
const CONTROLLER = `${or(c.name, "[Şirket unvanı]")}, ${ADDRESS}, ${c.email}`;

export const legal: ContentPage[] = [
  {
    slug: "kvkk",
    title: "KVKK Aydınlatma Metni",
    description:
      "KVKK kapsamında aydınlatma metni: işlenen kişisel veriler, amaçlar, hukuki sebepler, aktarım ve haklarınız.",
    kicker: "Hukuki",
    h1: "KVKK aydınlatma metni",
    intro: DRAFT,
    sections: [
      {
        h2: "Veri sorumlusu",
        paragraphs: [`${CONTROLLER} (“${brand.name}”).`],
      },
      {
        h2: "İşlenen veriler ve amaçlar",
        bullets: [
          "Kimlik ve iletişim (ad, e-posta, telefon, firma): uygunluk raporu ve teklif talebinizi yanıtlamak, sözleşmeyi kurmak ve yürütmek",
          "Müşteri işlem verileri (sevkiyat, stok, fatura): hizmetin ifası, faturalama, yasal saklama",
          "İşlem güvenliği (IP, oturum, giriş kayıtları): bilgi güvenliğinin sağlanması",
          "Pazarlama izni verdiyseniz: rehber ve duyuru e-postaları",
          "Çerez onayı verdiyseniz: site kullanım istatistikleri ve reklam ölçümü",
        ],
      },
      {
        h2: "Hukuki sebepler",
        paragraphs: [
          "KVKK m.5/2-c (sözleşmenin kurulması ve ifası), m.5/2-ç (hukuki yükümlülük), m.5/2-f (meşru menfaat — güvenlik) ve pazarlama ile çerezler için m.5/1 (açık rıza).",
        ],
      },
      {
        h2: "Aktarım",
        paragraphs: [
          "Hizmetin ifası için Almanya'daki iş ortaklarımıza (depo, vergi danışmanı, noter, avukat, gümrük müşaviri) ve AB'de barındırılan hizmet sağlayıcılarımıza aktarım yapılır. Yurt dışına aktarım KVKK m.9 kapsamındaki güvencelerle yapılır. [Aktarım mekanizması avukatla netleştirilecek]",
        ],
      },
      {
        h2: "Haklarınız",
        paragraphs: [
          `KVKK m.11 kapsamındaki haklarınız için ${c.email} adresine başvurabilirsiniz.`,
        ],
      },
    ],
    schema: "WebPage",
    updated: U,
    reviewed: false,
  },
  {
    slug: "gizlilik",
    title: "Gizlilik Politikası (Datenschutzerklärung)",
    description: "Kişisel verilerin işlenmesi, kullanılan araçlar ve haklarınız.",
    kicker: "Hukuki",
    h1: "Gizlilik politikası",
    intro: DRAFT,
    sections: [
      {
        h2: "Sorumlu",
        paragraphs: [`${CONTROLLER}.${c.dpo ? ` Veri koruma görevlisi: ${c.dpo}.` : ""}`],
      },
      {
        h2: "Barındırma",
        paragraphs: [
          // TODO(verify): veri merkezi konumu (IONOS Cloud Panel) ve IONOS AVV'nin panelde kabul edilmesi
          "Site, veritabanı ve e-posta altyapısı AB içinde, Almanya'daki veri merkezlerinde barındırılır. Sağlayıcı: IONOS SE, Elgendorfer Str. 57, 56410 Montabaur, Almanya. Sağlayıcıyla veri işleme sözleşmesi (AVV) yapılır.",
        ],
      },
      {
        h2: "Kullanılan araçlar",
        table: {
          head: ["Araç", "Amaç", "Hukuki dayanak"],
          rows: [
            ["Oturum çerezi", "Giriş ve güvenlik", "Zorunlu (DSGVO m.6/1-b, f)"],
            ["Cloudflare Turnstile", "Form kötüye kullanımını önleme", "Meşru menfaat (m.6/1-f)"],
            ["Google Tag Manager / Analytics", "İstatistik", "Onay (m.6/1-a, TDDDG §25)"],
            ["Google Ads (Enhanced Conversions)", "Reklam ölçümü", "Onay"],
            ["Meta Pixel ve Conversions API", "Reklam ölçümü", "Onay"],
            ["CRM ve e-posta altyapısı", "Talep ve müşteri iletişimi", "Sözleşme (m.6/1-b)"],
            [
              "Barındırma ve veritabanı (IONOS SE, Almanya)",
              "Sitenin ve müşteri panelinin çalışması (AB içinde)",
              "Sözleşme / meşru menfaat (m.6/1-b, f)",
            ],
            [
              "E-posta gönderim hizmeti (IONOS SE, Almanya)",
              "Talep, teklif, rapor ve bildirim e-postaları",
              "Sözleşme (m.6/1-b)",
            ],
            [
              "Virüs taraması (ClamAV veya Cloudmersive)",
              "Yüklenen belgelerin güvenlik kontrolü",
              "Meşru menfaat (m.6/1-f)",
            ],
            [
              "Yapay zekâ metin taslağı (Anthropic Claude API)",
              "Müşteri panelinde Almanca ürün metni ve mesaj çevirisi taslakları",
              "Sözleşme (m.6/1-b)",
            ],
          ],
        },
        note: "Onay vermediğiniz sürece istatistik ve reklam araçları yüklenmez.",
      },
      {
        h2: "Saklama süreleri",
        paragraphs: [
          "Talepler: [süre]. Müşteri ve fatura kayıtları: yasal saklama süreleri boyunca. Güvenlik kayıtları: [süre].",
        ],
      },
      {
        h2: "Haklarınız",
        paragraphs: [
          "Erişim, düzeltme, silme, işlemeyi kısıtlama, veri taşınabilirliği, itiraz ve onayı geri çekme haklarına sahipsiniz; denetim makamına şikâyet edebilirsiniz.",
        ],
      },
    ],
    schema: "WebPage",
    updated: U,
    reviewed: false,
  },
  {
    slug: "cerezler",
    title: "Çerez Politikası",
    description: "Sitede kullanılan çerezler ve tercihlerinizi nasıl değiştirebileceğiniz.",
    kicker: "Hukuki",
    h1: "Çerez politikası",
    intro: DRAFT,
    sections: [
      {
        h2: "Çerez türleri",
        table: {
          head: ["Tür", "Örnek", "Onay"],
          rows: [
            ["Zorunlu", "Oturum, güvenlik, çerez tercihinin saklanması", "Gerekmez"],
            ["İstatistik", "Google Analytics", "Gerekir"],
            ["Pazarlama", "Google Ads, Meta Pixel", "Gerekir"],
          ],
        },
      },
      {
        h2: "Tercihinizi değiştirme",
        paragraphs: [
          "Sayfanın altındaki “Çerez ayarları” bağlantısından tercihinizi istediğiniz zaman değiştirebilir veya geri çekebilirsiniz. Onay kaydınız kişisel veri içermeden saklanır.",
        ],
      },
    ],
    schema: "WebPage",
    updated: U,
    reviewed: false,
  },
  {
    slug: "hizmet-sartlari",
    title: "Hizmet Şartları",
    description: `${brand.name} hizmet şartları: kapsam, ücretler, süre ve fesih, sorumluluk ve ürün uygunluğu${isDemo() ? " (taslak)" : ""}.`,
    kicker: "Hukuki",
    h1: "Hizmet şartları",
    intro: DRAFT,
    sections: [
      {
        h2: "Taraflar ve kapsam",
        paragraphs: [
          `Bu şartlar, ${or(c.name, "[Şirket unvanı]")} ile teklifi çevrimiçi onaylayan müşteri firma arasındaki hizmet ilişkisini düzenler. Hizmet kapsamı onaylanan teklifte belirtilir.`,
        ],
      },
      {
        h2: "Bağımsızlık",
        paragraphs: [
          `${brand.name} resmî bir kurum değildir. Hukuki ve vergisel işlemler lisanslı iş ortakları tarafından yürütülür.`,
        ],
      },
      {
        h2: "Ücretler",
        paragraphs: [
          "Aylık ücretler peşin, kullanım bazlı ücretler ay sonunda faturalanır. Üçüncü taraf masrafları faturasıyla yansıtılır. Kurulum ücreti yoktur.",
        ],
      },
      {
        h2: "Süre ve fesih",
        paragraphs: [
          "Aylık hizmetler bir ay önceden yazılı bildirimle feshedilebilir. Depodaki malların iadesi veya devri [koşullar].",
        ],
      },
      {
        h2: "Sorumluluk ve sigorta",
        paragraphs: [
          "[Depo sigortası, sorumluluk sınırları ve mücbir sebep — avukatla netleştirilecek]",
        ],
      },
      {
        h2: "Ürün sorumluluğu",
        paragraphs: [
          `Ürünlerin AB mevzuatına uygunluğundan üretici/satıcı sorumludur; ${brand.name} koordinasyon ve kontrol listesi desteği verir. [İthalatçı sorumluluğu modeli — Kapı 0 kararı]`,
        ],
      },
      { h2: "Uygulanacak hukuk", paragraphs: ["[Belirlenecek]"] },
    ],
    schema: "WebPage",
    updated: U,
    reviewed: false,
  },
  // TODO(verify): avukat — AVV metni (DSGVO Md. 28), TOM listesi ve alt işleyenler
  {
    slug: "avv",
    title: "Veri İşleme Sözleşmesi (AVV)",
    description: `${brand.name} veri işleme sözleşmesi (DSGVO Md. 28): müşterilerinizin alıcı verilerini sizin adınıza işlememizin kuralları${isDemo() ? " (taslak)" : ""}.`,
    kicker: "Hukuki",
    h1: "Veri işleme sözleşmesi (Auftragsverarbeitungsvertrag)",
    intro: DRAFT,
    sections: [
      {
        h2: "Konu ve süre",
        paragraphs: [
          `${or(c.name, "[Şirket unvanı]")} ("işleyen"), hizmet sözleşmesi kapsamında müşteri firmanın ("sorumlu") alıcılarına ait kişisel verileri yalnız sorumlunun talimatıyla ve hizmet süresince işler.`,
        ],
      },
      {
        h2: "Veri türleri ve ilgili kişiler",
        paragraphs: [
          "Alıcıların adı, teslimat adresi, e-posta ve telefon numarası, sipariş ve iade bilgileri. İlgili kişiler: sorumlunun son müşterileri.",
        ],
      },
      {
        h2: "Amaç",
        paragraphs: [
          "Siparişlerin toplanması, paketlenmesi ve gönderilmesi; iadelerin işlenmesi; pazaryeri ve kargo entegrasyonları.",
        ],
      },
      {
        h2: "Teknik ve organizasyonel önlemler",
        paragraphs: [
          "Veriler AB içinde barındırılır; adres ve fatura bilgileri veritabanında şifreli saklanır; erişim rol bazlıdır ve iki adımlı doğrulama zorunludur; erişimler denetim kaydına yazılır. [Ayrıntılı TOM listesi]",
        ],
      },
      {
        h2: "Alt işleyenler",
        paragraphs: [
          "Barındırma, e-posta gönderimi, kargo firmaları ve depo iş ortağı. Güncel liste talep üzerine verilir; yeni alt işleyen önceden bildirilir. [Liste]",
        ],
      },
      {
        h2: "Silme ve iade",
        paragraphs: [
          "Hizmet sona erdiğinde veriler, yasal saklama yükümlülükleri saklı kalmak kaydıyla silinir veya iade edilir.",
        ],
      },
    ],
    schema: "WebPage",
    updated: "2026-12-01",
    reviewed: false,
  },
  // TODO(verify): avukat — tedarikçi (dropship) çerçeve şartları; komisyon/ödeme modeli, GPSR ve ürün sorumluluğu, cezai şart
  {
    slug: "tedarikci-sartlari",
    title: "Dropship Tedarikçi Şartları",
    description: `${brand.name} dropship kataloğuna ürün yükleyen tedarikçiler için çerçeve şartlar${isDemo() ? " (taslak)" : ""}.`,
    kicker: "Hukuki",
    h1: "Dropship tedarikçi şartları",
    intro: DRAFT,
    sections: [
      {
        h2: "Kapsam",
        paragraphs: [
          `Tedarikçi, ${brand.name} kataloğuna yüklediği ürünleri ${brand.name} müşterisi satıcıların kendi satış kanallarında ve (açıldığında) ${brand.name} mağazasında satılmak üzere sunar. Ürünler ekip onayından sonra yayına alınır.`,
        ],
      },
      {
        h2: "Ürün bilgileri ve uygunluk",
        paragraphs: [
          "Tedarikçi; ürün açıklaması, fiyat, stok, menşe, GTİP ve üretici bilgilerinin doğru ve güncel olmasından sorumludur. AB'de satış için gerekli ürün güvenliği (GPSR), CE ve benzeri uygunluk belgelerini talep halinde sunar. [Sorumluluk paylaşımı — avukat]",
        ],
      },
      {
        h2: "Sipariş, gönderim ve iade",
        paragraphs: [
          "Tedarikçi, belirttiği hazırlık süresi içinde siparişi kargolar ve takip numarasını panele girer. Almanya deposundan gönderilen ürünlerde stok depoya ASN ile bildirilir. İade koşulları satıcıyla yapılan ayrı anlaşmaya tabidir. [Ayrıntı]",
        ],
      },
      {
        h2: "Ödeme",
        paragraphs: [
          `Satıcı müşteriler tedarikçiye toptan fiyatı doğrudan öder; ${brand.name} aylık mutabakat raporu hazırlar ve ödeme aracılığı yapmaz. [Komisyon modeli — belirlenecek]`,
        ],
      },
      {
        h2: "Askıya alma",
        paragraphs: [
          "Yanlış bilgi, tekrarlayan gecikme veya güvenlik sorunu halinde hesap ve ürünler yayından kaldırılabilir.",
        ],
      },
    ],
    schema: "WebPage",
    updated: "2026-12-03",
    reviewed: false,
  },
  {
    slug: "impressum",
    title: "Impressum",
    description:
      "Impressum — Angaben gemäß § 5 DDG: Anbieter, Vertretung, Kontakt, Registereintrag und USt-IdNr.",
    kicker: "Hukuki",
    h1: "Impressum",
    intro: "Angaben gemäß § 5 DDG.",
    sections: [
      {
        h2: "Anbieter",
        paragraphs: [
          or(c.name, "[Firmenname GmbH/UG]"),
          ...(isSoleTrader(c) ? ["Einzelunternehmen"] : []),
          `${or(c.street, "[Straße Nr.]")}, ${or([c.zip, c.city].filter(Boolean).join(" "), "[PLZ Ort]")}, ${c.country}`,
        ],
      },
      {
        h2: REP.label,
        paragraphs: [or(REP.value, isSoleTrader(c) ? "[Vor- und Nachname]" : "[Geschäftsführer]")],
      },
      {
        h2: "Kontakt",
        paragraphs: [`E-Mail: ${c.email}, Telefon: ${or(c.phone, "[Telefon]")}`],
      },
      ...(hasRegister(c)
        ? [
            {
              h2: "Registereintrag",
              paragraphs: [
                `Registergericht: ${or(c.registerCourt, "[Amtsgericht]")}, Registernummer: ${or(c.registerNumber, "[HRB]")}`,
              ],
            },
          ]
        : []),
      {
        h2: "Umsatzsteuer-ID",
        paragraphs: [`USt-IdNr. gemäß § 27a UStG: ${or(c.vatId, "[DE…]")}`],
      },
    ],
    schema: "WebPage",
    updated: U,
    reviewed: false,
  },
  {
    slug: "hesap-silme",
    title: "Hesap silme",
    description: `${brand.name} müşteri hesabınızı web panelinden veya mobil uygulamadan nasıl silebileceğiniz ve hangi verilerin saklandığı.`,
    kicker: "Hukuki",
    h1: "Hesabınızı silme",
    intro: DRAFT,
    sections: [
      {
        h2: "Web panelinden",
        bullets: [
          "Panele giriş yapın ve sol menüden “Hesabım” sayfasını açın.",
          "“Hesabımı sil” bölümünde parolanızı (iki adımlı doğrulama açıksa doğrulama kodunu da) girin ve onaylayın.",
          "Silme hemen gerçekleşir; tüm oturumlarınız kapanır.",
        ],
      },
      {
        h2: "Mobil uygulamadan",
        bullets: [
          "Uygulamada sağ üstteki “Hesap” düğmesine dokunun.",
          "“Hesabımı sil”i seçin, parolanızı (ve gerekiyorsa doğrulama kodunu) girip onaylayın.",
        ],
      },
      {
        h2: "Giriş yapamıyorsanız",
        paragraphs: [
          `Hesabınıza kayıtlı e-posta adresinden ${c.email} adresine “Hesap silme talebi” konulu bir e-posta gönderin. Kimliğinizi doğruladıktan sonra en geç 30 gün içinde işlem yapılır.`,
        ],
      },
      {
        h2: "Silinen ve saklanan veriler",
        bullets: [
          "Silinir: adınız, e-posta adresiniz, parolanız, iki adımlı doğrulama bilgileriniz, oturumlarınız, mobil cihaz ve bildirim kayıtlarınız, firma üyelikleriniz.",
          "Firmaya ait kayıtlar (faturalar, sevkiyat ve sipariş kayıtları, belgeler) kişisel hesabınıza değil firmanıza aittir ve yasal saklama süreleri boyunca saklanabilir. [Saklama süreleri avukat ve mali müşavir ile netleştirilecek]",
          "Güvenlik kayıtlarında işlem geçmişi kalır ancak artık size ait ad veya e-posta içermez.",
          "Firmanın son yetkilisi sizseniz, firma kaydının kapatılması için ekibimiz sizinle iletişime geçer.",
        ],
      },
    ],
    schema: "WebPage",
    updated: U,
    reviewed: false,
  },
];

/** Onaylanmamış hukuki sayfalar (derleme uyarısı için) */
export function unreviewedLegal(): string[] {
  return legal.filter((l) => !l.reviewed).map((l) => l.slug);
}

export const legalBySlug = new Map(legal.map((l) => [l.slug, l]));
