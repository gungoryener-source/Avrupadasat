import { estimateCustoms, IMPORT_VAT_PCT } from "@avrupadasat/core/eligibility";
import { estimateMonthly, formatEur, operations, packages } from "@avrupadasat/core/pricing";
import type { ContentPage } from "./types";

const U = "2026-11-25";

/** SEO rehberleri (/rehber/[slug]) — bilgi amaçlı aramalar için */
export const guides: ContentPage[] = [
  {
    slug: "almanyada-sirket-kurma-maliyeti",
    title: "Almanya'da Şirket Kurma Maliyeti 2026: Kalem Kalem",
    description:
      "Almanya'da UG veya GmbH kurmak kaça mal olur? Sermaye, noter ve sicil masrafları, apostil ve tercüme, hizmet bedeli ve yıllık giderler kalem kalem.",
    kicker: "Rehber",
    h1: "Almanya'da şirket kurma maliyeti: kalem kalem",
    intro:
      "“Almanya'da şirket kurmak kaça mal olur?” sorusunun cevabı üç parçadan oluşur: şirket sermayesi, üçüncü taraf masrafları (noter, sicil, apostil, tercüme) ve hizmet bedeli. Sonra yıllık giderler gelir.",
    sections: [
      {
        h2: "1. Sermaye",
        paragraphs: [
          "UG için yasal asgari sermaye 1 €'dur; ancak bankalar ve tedarikçiler nezdinde güven için birkaç bin euro önerilir. GmbH için sermaye 25.000 €'dur ve kuruluşta en az 12.500 € yatırılmalıdır. Sermaye bir masraf değildir; şirketin işletme parasıdır.",
        ],
      },
      {
        h2: "2. Üçüncü taraf masrafları",
        bullets: [
          "Alman noteri ve ticaret sicili ücretleri: yasal tarifeye (GNotKG) göre sermayeye ve sözleşme türüne bağlıdır. IHK tablosuna göre tek ortaklı, 25.000 € sermayeli GmbH'de yaklaşık 550 € (örnek tutanak) ile 730 € (bireysel sözleşme) arası, notere %19 KDV hariç",
          "Türk noterinde vekâletname (2026 tarifesiyle yaklaşık 1.500–2.500 TL), apostil şerhi (kaymakamlık veya valilikte ücretsiz) ve yeminli Almanca tercüme",
          "Gerekirse banka hesabı açılış belgeleri",
        ],
        paragraphs: [
          "Bu kalemler faturalarıyla birebir yansıtılır. Fiyatlar sayfasındaki hesaplayıcı tahmini aralığı gösterir.",
        ],
      },
      {
        h2: "3. Hizmet bedeli",
        paragraphs: [
          `Kuruluş koordinasyonu hizmet bedelimiz UG için ${formatEur(packages.BASLANGIC.oneTime.UG)}, GmbH için ${formatEur(packages.BASLANGIC.oneTime.GMBH)} tutarından başlar. Pazara Giriş paketinde kuruluş bedeli indirimlidir.`,
        ],
      },
      {
        h2: "4. Yıllık giderler",
        bullets: [
          "Muhasebe ve yıllık bilanço (vergi danışmanı)",
          "İş adresi / sanal ofis",
          "Ticaret odası (IHK) aidatı",
          "KDV beyanları ve gerekiyorsa mali temsilci",
        ],
      },
    ],
    cta: {
      title: "Size özel maliyet tablosu",
      text: "Ücretsiz uygunluk raporunda kuruluş ve ilk yıl giderlerini ürününüze ve hacminize göre çıkarıyoruz.",
    },
    schema: "Article",
    verify: ["Partner noterin yazılı teklifi", "IHK aidatı"],
    updated: U,
  },
  {
    slug: "almanyaya-ihracat-icin-gerekli-belgeler",
    title: "Almanya'ya İhracat İçin Gerekli Belgeler (2026 Kontrol Listesi)",
    description:
      "Türkiye'den Almanya'ya ihracatta gereken belgeler: ticari fatura, çeki listesi, A.TR, CMR, CE uygunluk beyanı, etiketleme ve ambalaj kaydı. Kontrol listesi.",
    kicker: "Rehber",
    h1: "Almanya'ya ihracat için gerekli belgeler",
    intro:
      "Sevkiyatın gümrükte beklememesi ve ürünün pazaryerinde kaldırılmaması için belgeler iki gruba ayrılır: sevkiyat belgeleri ve ürün belgeleri.",
    sections: [
      {
        h2: "Sevkiyat belgeleri",
        bullets: [
          "Ticari fatura (GTİP kodu, menşe, birim fiyat)",
          "Çeki listesi",
          "A.TR dolaşım belgesi",
          "CMR (karayolu)",
          "Sigorta poliçesi (varsa)",
        ],
      },
      {
        h2: "Ürün belgeleri",
        bullets: [
          "CE işareti gereken ürünlerde AB uygunluk beyanı ve test raporları",
          "Almanca etiket ve kullanım talimatı",
          "Ürün güvenliği için üretici ve AB sorumlu kişi bilgisi",
          "Ambalaj kaydı (LUCID) numarası",
          "Elektrikli ürünlerde WEEE kaydı",
          "Gıdada Almanca içerik ve alerjen etiketi",
        ],
      },
    ],
    cta: {
      title: "Eksik belgenizi öğrenin",
      text: "Ürününüze göre belge listesini uygunluk raporunda çıkarıyoruz.",
    },
    schema: "Article",
    updated: U,
  },
  {
    slug: "amazon-almanyada-nasil-satis-yapilir",
    title: "Amazon Almanya'da Nasıl Satış Yapılır? Adım Adım (2026)",
    description:
      "Türkiye'den Amazon.de'de satış: hesap açma, vergi ve kayıt gereksinimleri, FBA veya kendi depo, Almanca listeleme ve reklam. Adım adım rehber.",
    kicker: "Rehber",
    h1: "Amazon Almanya'da nasıl satış yapılır?",
    intro:
      "Amazon.de'de satış, hesap açmaktan çok daha fazlası: vergi kaydı, ambalaj ve ürün güvenliği yükümlülükleri, lojistik modeli ve Almanca içerik birlikte planlanmalı.",
    sections: [
      {
        h2: "Adımlar",
        steps: [
          {
            title: "Model seçimi",
            text: "Türk firmasıyla mı, Alman şirketiyle mi satacağınıza karar verin.",
          },
          {
            title: "Kayıtlar",
            text: "Almanya'da stok tutacaksanız KDV kaydı, ambalaj kaydı ve gerekiyorsa diğer kayıtlar.",
          },
          {
            title: "Satıcı hesabı",
            text: "Kimlik ve şirket belgeleriyle hesap açılır, doğrulama yapılır.",
          },
          { title: "Lojistik", text: "FBA, kendi deponuz veya ikisinin birlikte kullanımı." },
          { title: "Listeleme", text: "Almanca başlık, açıklama, anahtar kelimeler ve görseller." },
          {
            title: "Reklam ve ölçüm",
            text: "Sponsorlu ürün reklamlarıyla ilk satışlar ve yorumlar.",
          },
        ],
      },
    ],
    cta: {
      title: "Amazon.de'ye hazırlık kontrolü",
      text: "Ücretsiz raporda kategoriniz için gerekenleri listeliyoruz.",
    },
    schema: "Article",
    updated: U,
  },
  {
    slug: "almanyada-depo-fiyatlari",
    title: "Almanya'da Depo ve Fulfillment Fiyatları 2026",
    description:
      "Almanya'da depo kiralama ve fulfillment ne kadar tutar? Palet başı depolama, mal kabul, toplama-paketleme, iade ve aylık örnek maliyet hesabı.",
    kicker: "Rehber",
    h1: "Almanya'da depo ve fulfillment fiyatları",
    intro:
      "Fulfillment maliyeti dört kalemden oluşur: depolama, mal kabul, sipariş başına toplama-paketleme ve iadeler. Aşağıdaki tutarlar yayınladığımız fiyat listesinden gelir; site, hesaplayıcı ve teklif aynı listeyi kullanır.",
    sections: [
      {
        h2: "Fiyat listesi (KDV hariç)",
        table: {
          head: ["Kalem", "Birim", "Ücret"],
          rows: [
            ["Depolama", "palet / ay", formatEur(operations.storagePerPalletMonth)],
            ["Mal kabul", "koli", formatEur(operations.inboundPerCarton, { decimals: true })],
            ...operations.pickPackTiers
              .slice()
              .reverse()
              .map((t, i, all) => [
                "Toplama ve paketleme",
                i === all.length - 1
                  ? `sipariş (ayda ${t.above + 1}+)`
                  : `sipariş (ayda ${t.above === 0 ? 1 : t.above + 1}–${all[i + 1]!.above})`,
                formatEur(t.perOrder, { decimals: true }),
              ]),
            ["İade işleme", "ürün", formatEur(operations.returnPerItem, { decimals: true })],
            [
              "Amazon FBA'ya hazırlık",
              "koli",
              formatEur(operations.preFbaPerCarton, { decimals: true }),
            ],
          ],
        },
        note: "Kargo ücreti taşıyıcıya ve paket ölçüsüne göre ayrıca yansıtılır. Kurulum ücreti yoktur; aylık feshedilebilir.",
      },
      {
        h2: "Örnek: 5 palet, ayda 200 sipariş",
        paragraphs: [
          (() => {
            const e = estimateMonthly({
              pallets: 5,
              ordersPerMonth: 200,
              skus: 20,
              marketplace: false,
              customerService: false,
              accounting: false,
            });
            return `Depolama ${formatEur(e.storage)}, toplama-paketleme ${formatEur(e.pickPack)} ve ${packages.OPERASYON.name} paketi ${formatEur(e.subscription)} ile aylık toplam yaklaşık ${formatEur(e.total)} olur; sipariş başına ${formatEur(e.perOrder, { decimals: true })}. Kargo bu tutara dahil değildir.`;
          })(),
        ],
      },
      {
        h2: "Maliyeti düşürmenin yolları",
        bullets: [
          "Az satan ürünleri büyük stokla göndermeyin; palet sayısı aylık maliyetin en büyük kalemi olabilir",
          "Koli içi adetleri standartlaştırın; mal kabul koli başına ücretlendirilir",
          "Aylık sipariş arttıkça sipariş başı toplama ücreti kademeli düşer",
          "İade oranını düşürmek için Almanca ürün açıklaması ve ölçü tablolarını eksiksiz hazırlayın",
        ],
      },
    ],
    cta: {
      title: "Hacminize göre maliyet",
      text: "Fiyatlar sayfasındaki hesaplayıcıyla kendi palet ve sipariş sayınızı deneyin veya ücretsiz raporda birlikte hesaplayalım.",
    },
    schema: "Article",
    updated: "2026-12-01",
  },
  {
    slug: "almanya-gumruk-vergisi-hesaplama",
    title: "Almanya'ya İhracatta Gümrük Vergisi ve İthalat KDV'si Hesaplama",
    description:
      "Türkiye'den Almanya'ya toplu sevkiyatta gümrük kıymeti, gümrük vergisi ve ithalat KDV'si nasıl hesaplanır? A.TR, TARIC ve örnek hesap.",
    kicker: "Rehber",
    h1: "Gümrük vergisi ve ithalat KDV'si nasıl hesaplanır?",
    intro:
      "Almanya'ya toplu gönderilen mallarda iki vergi kalemi vardır: gümrük vergisi ve ithalat KDV'si (Einfuhrumsatzsteuer). Aşağıdaki hesap sadeleştirilmiş bir tahmindir; kesin tutarı ürünün tarife pozisyonu ve gümrük beyanı belirler.",
    sections: [
      {
        h2: "1. Gümrük kıymeti",
        paragraphs: [
          "Gümrük kıymeti, malın fatura bedeline AB sınırına kadar olan navlun ve sigorta eklenerek bulunur.",
        ],
      },
      {
        h2: "2. Gümrük vergisi",
        paragraphs: [
          "Oran, ürünün 10 haneli TARIC koduna göre AB'nin gümrük tarifesinden okunur. Türkiye ile AB arasındaki gümrük birliği kapsamındaki sanayi ürünlerinde A.TR dolaşım belgesiyle gümrük vergisi çoğunlukla uygulanmaz; tarım ve bazı işlenmiş tarım ürünleri ise kapsam dışındadır.",
        ],
      },
      {
        h2: "3. İthalat KDV'si",
        paragraphs: [
          `Matrah, gümrük kıymeti ile gümrük vergisinin toplamıdır. Genel oran %${IMPORT_VAT_PCT}'dur; bazı ürünlerde (ör. birçok gıda) indirimli oran uygulanır. Almanya'da KDV kaydı olan ithalatçı, ödediği ithalat KDV'sini genellikle indirim konusu yapabilir; bu nedenle asıl etkisi nakit akışıdır.`,
        ],
      },
      {
        h2: "Örnek hesap",
        table: (() => {
          const a = estimateCustoms({
            goodsValueCents: 1_000_000,
            freightCents: 50_000,
            dutyRatePct: 0,
            reducedVat: false,
          });
          const b = estimateCustoms({
            goodsValueCents: 1_000_000,
            freightCents: 50_000,
            dutyRatePct: 4,
            reducedVat: false,
          });
          return {
            head: ["", "A.TR ile, %0 vergi", "Örnek %4 vergi"],
            rows: [
              ["Mal bedeli", formatEur(1_000_000), formatEur(1_000_000)],
              ["Navlun + sigorta", formatEur(50_000), formatEur(50_000)],
              ["Gümrük kıymeti", formatEur(a.customsValueCents), formatEur(b.customsValueCents)],
              ["Gümrük vergisi", formatEur(a.dutyCents!), formatEur(b.dutyCents!)],
              [
                `İthalat KDV'si (%${IMPORT_VAT_PCT})`,
                formatEur(a.importVatCents!),
                formatEur(b.importVatCents!),
              ],
            ],
          };
        })(),
        note: "Örnek oranlar açıklama amaçlıdır; ürününüzün oranı TARIC'ten kontrol edilmelidir. Gümrük müşaviri ve beyan ücretleri bu hesaba dahil değildir.",
      },
    ],
    cta: {
      title: "Ürününüz için hesaplayalım",
      text: "Ücretsiz uygunluk raporunda ürününüzün GTİP koduna göre tahmini gümrük ve ithalat KDV'sini çıkarıyoruz.",
    },
    schema: "Article",
    verify: ["Gümrük müşaviri: EUSt matrahı ve A.TR kapsamı ifadeleri"],
    updated: "2026-12-01",
  },
];

export const guideBySlug = new Map(guides.map((g) => [g.slug, g]));
