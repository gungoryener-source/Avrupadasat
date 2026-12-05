/**
 * Ürün ve GTİP bazlı Almanya ithalat ön kontrolü (saf fonksiyonlar, test edilebilir).
 *
 * Kaynak hiyerarşisi:
 * 1. Gümrük vergisi, ticaret savunma önlemleri ve belge koşulları → yerel TARIC verisi (web/server/taric).
 * 2. Ürüne özel mevzuat → bu dosyadaki fasıl/pozisyon kuralları (yapay zekâsız, her zaman çalışır).
 * 3. Kalan konular → ekip onaylı yapay zekâ araştırması (web/server/import-research).
 *
 * Kurallar "bu ürün grubunda genellikle bakılır" düzeyindedir; kesin kapsam ürün özelliklerine bağlıdır.
 * Doğrulanan tarihler (05.12.2026): CBAM kesin dönem 1.1.2026, yıllık 50 ton eşiği;
 * EUDR 30.12.2026 (büyük/orta), 30.6.2027 (küçük/mikro) — VO (EU) 2025/2650.
 * Gümrük Birliği kapsamı: sanayi ürünleri A.TR ile; tarım ürünleri ve AKÇT (kömür-çelik) ürünleri hariç,
 * bunlarda menşe ispatı (EUR.1 veya fatura beyanı) ile tercihli rejim.
 * TODO(verify): ürün grubu kuralları gümrük müşaviri ile gözden geçirilecek.
 */
import { z } from "zod";

export interface Gtip {
  /** Girilen rakamlar (4–12) */
  digits: string;
  /** Fasıl (2 hane) */
  chapter: string;
  /** Pozisyon (4 hane) */
  heading: string;
  /** AB Kombine Nomenklatür (8 hane) — Türk GTİP'inin ilk 8 hanesi KN ile aynıdır */
  cn8: string | null;
  /** TARIC sorgusu için 10 hane. Türk GTİP'inin 9–12. haneleri ulusaldır, TARIC'e taşınmaz. */
  taric10: string;
}

/** "8516.60.10.00.00", "8516 60 10" vb. → yapı; geçersizse null */
export function normalizeGtip(input: string): Gtip | null {
  const digits = input.replace(/[\s.\-/]/g, "");
  if (!/^\d{4,12}$/.test(digits)) return null;
  const chapter = digits.slice(0, 2);
  if (chapter === "00" || Number(chapter) > 97) return null;
  const cn8 = digits.length >= 8 ? digits.slice(0, 8) : null;
  return {
    digits,
    chapter,
    heading: digits.slice(0, 4),
    cn8,
    taric10: (cn8 ?? digits).padEnd(10, "0"),
  };
}

/** Tarım ürünü faslı mı (Gümrük Birliği dışı; ek olarak 35, 45, 53. fasılların bazı pozisyonları) */
export const isAgriChapter = (ch: string) => Number(ch) >= 1 && Number(ch) <= 24;

export const productInfo = z.object({
  description: z.string().trim().max(500).default(""),
  gtip: z.string().trim().max(20).default(""),
  material: z.string().trim().max(300).default(""),
  use: z.string().trim().max(300).default(""),
});
export type ProductInfo = z.infer<typeof productInfo>;

export interface RuleItem {
  id: string;
  title: string;
  why: string;
  level: "gerekli" | "muhtemel" | "kontrol";
}

type Ctx = { consumer: boolean; electric: boolean; battery: boolean; foodContact: boolean };

const startsAny = (code: string, prefixes: string[]) => prefixes.some((p) => code.startsWith(p));

/**
 * GTİP'e göre ürün grubu kuralları. Kategoriye dayalı genel liste (content/wizard) ayrıca çalışır;
 * aynı kimlikli maddeler birleştirilirken bu listedeki daha özel açıklama tercih edilir.
 */
export function gtipRules(g: Gtip, ctx: Ctx): RuleItem[] {
  const out: RuleItem[] = [];
  const add = (id: string, title: string, why: string, level: RuleItem["level"]) =>
    out.push({ id, title, why, level });
  const ch = Number(g.chapter);
  const h = g.heading;
  const code = g.digits;

  // --- Gümrük rejimi ---
  if (isAgriChapter(g.chapter)) {
    add(
      "customs-agri",
      "Tarım ürünü: Gümrük Birliği dışında olabilir, menşe ispatı gerekir",
      "Temel tarım ürünleri (1–24. fasılların büyük kısmı) AB–Türkiye Gümrük Birliği kapsamında değildir; A.TR yerine menşe ispatıyla (EUR.1 veya fatura beyanı) tercihli rejim ve kotalar uygulanır. İşlenmiş tarım ürünlerinde yalnız sanayi payı Gümrük Birliği kapsamındadır. Oran ve koşullar TARIC'ten kontrol edilir.",
      "gerekli",
    );
    if (ch <= 5)
      add(
        "vet",
        "Hayvansal ürün: sınır kontrol noktası ve veteriner belgesi",
        "Hayvansal ürünler AB'ye yalnız onaylı tesislerden, veteriner sertifikasıyla ve sınır kontrol noktasından girebilir.",
        "muhtemel",
      );
    else if (ch <= 14)
      add(
        "phyto",
        "Bitkisel ürün: bitki sağlığı kontrolü",
        "Bazı bitki ve bitkisel ürünlerde bitki sağlığı sertifikası ve sınır kontrolü gerekir.",
        "muhtemel",
      );
    add(
      "food-business",
      "Gıda mevzuatı ve etiketleme",
      "Gıdalarda AB gıda mevzuatı, Almanca etiket (içerik, alerjen, besin değeri) ve ithalatçının gıda işletmesi kaydı uygulanır.",
      "gerekli",
    );
  } else if (ch === 72 || ch === 73 || ch === 26 || ch === 27) {
    add(
      "customs-ecsc",
      "Kömür ve çelik ürünü olabilir: A.TR yerine EUR.1",
      "AKÇT kapsamındaki demir-çelik ve kömür ürünleri Gümrük Birliği dışındadır; tercihli rejim menşe ispatıyla (EUR.1 veya fatura beyanı) uygulanır. Ürünün kapsamda olup olmadığı tarife pozisyonuna göre gümrük müşavirinden teyit edilmelidir.",
      "kontrol",
    );
  } else {
    add(
      "customs-atr",
      "Sanayi ürünü: A.TR dolaşım belgesiyle gümrük vergisiz giriş",
      "Gümrük Birliği kapsamındaki sanayi ürünlerinde A.TR belgesi sunulursa Türkiye için genel gümrük vergisi uygulanmaz. Anti-damping gibi ek önlemler ayrıca kontrol edilir.",
      "gerekli",
    );
  }

  // --- CBAM: demir-çelik, alüminyum, çimento, gübre, hidrojen ---
  const cbam =
    ch === 72 ||
    startsAny(h, [
      "7301",
      "7302",
      "7303",
      "7304",
      "7305",
      "7306",
      "7307",
      "7308",
      "7309",
      "7310",
      "7311",
      "7318",
      "7326",
    ]) ||
    ch === 76 ||
    h === "2523" ||
    startsAny(code, ["2507", "2808", "2814", "2834", "3102", "3105", "280410"]);
  if (cbam)
    add(
      "cbam",
      "CBAM (sınırda karbon düzenlemesi) kapsamı",
      "1 Ocak 2026'dan beri kesin dönem uygulanıyor. Yılda toplam 50 tondan fazla CBAM malı ithal eden ithalatçı 'yetkili CBAM beyannamecisi' olmak, gömülü emisyonları beyan etmek ve sertifika almak zorundadır. 50 ton altı muaftır. Üreticiden emisyon verisi istenmelidir.",
      "muhtemel",
    );

  // --- EUDR: ahşap, kauçuk, deri, kahve, kakao, soya, palm yağı, sığır ---
  const eudr =
    ch === 44 ||
    startsAny(h, [
      "9401",
      "9403",
      "4011",
      "4012",
      "4013",
      "4015",
      "4016",
      "4101",
      "4104",
      "4107",
      "0901",
      "1801",
      "1803",
      "1804",
      "1805",
      "1806",
      "1201",
      "1208",
      "1507",
      "1511",
      "1513",
      "0102",
      "0201",
      "0202",
    ]) ||
    ch === 47 ||
    (ch === 48 && !startsAny(h, ["4911"]));
  if (eudr)
    add(
      "eudr",
      "EUDR (ormansızlaşma) kapsamı olabilir",
      "Ahşap, kauçuk, deri, kahve, kakao, soya, palm yağı ve sığır ürünlerinde AB'ye ilk kez piyasaya süren işletme durum tespiti beyanı verir. Uygulama: büyük ve orta işletmeler 30.12.2026, küçük ve mikro işletmeler 30.6.2027. Üretim yeri koordinatları ve tedarik zinciri bilgisi hazırlanmalıdır.",
      "muhtemel",
    );

  // --- Ürün grubu mevzuatı ---
  if (ch >= 50 && ch <= 63)
    add(
      "textile",
      "Tekstil lif içeriği etiketi (AB 1007/2011)",
      "Tekstil ürünlerinde lif bileşimi Almanca etikette standart adlarla ve yüzde olarak belirtilir. Boyalar ve kimyasallarda REACH kısıtlamaları (ör. azo boyalar) test raporuyla gösterilmelidir.",
      ctx.consumer ? "gerekli" : "muhtemel",
    );
  if (ch === 64)
    add(
      "footwear",
      "Ayakkabı malzeme etiketi",
      "Ayakkabılarda saya, astar ve taban malzemesi etikette sembol veya yazıyla belirtilir; deride krom(VI) gibi REACH sınırları kontrol edilir.",
      "gerekli",
    );
  if (ch >= 28 && ch <= 38 && !startsAny(h, ["3303", "3304", "3305", "3306", "3307"]))
    add(
      "reach",
      "Kimyasal: REACH kaydı ve CLP etiketi",
      "Yılda 1 tonun üzerindeki kimyasal maddeler AB'de kayıtlı olmalıdır (AB dışı üretici için 'tek temsilci'). Tehlikeli karışımlarda Almanca CLP etiketi ve güvenlik bilgi formu gerekir.",
      "muhtemel",
    );
  if (startsAny(h, ["3303", "3304", "3305", "3306", "3307", "3401"]))
    add(
      "cosmetics",
      "Kozmetik: AB sorumlu kişi, güvenlik raporu ve CPNP bildirimi",
      "Kozmetik ürünler piyasaya sunulmadan önce AB'deki sorumlu kişi tarafından CPNP'ye bildirilir; ürün güvenlik raporu ve Almanca etiket gerekir.",
      "gerekli",
    );
  if (h === "9503" || h === "9504")
    add(
      "toy",
      "Oyuncak güvenliği (CE, EN 71 testleri)",
      "Oyuncaklar CE işareti, uygunluk beyanı, EN 71 test raporları ve Almanca uyarılar gerektirir.",
      h === "9503" ? "gerekli" : "kontrol",
    );
  const electrical =
    ch === 85 ||
    startsAny(h, [
      "9405",
      "8414",
      "8415",
      "8418",
      "8419",
      "8421",
      "8422",
      "8450",
      "8451",
      "8467",
      "8471",
      "8508",
      "8509",
      "8516",
    ]);
  if (electrical || ctx.electric) {
    add(
      "ce",
      "CE: elektrik güvenliği, elektromanyetik uyumluluk ve RoHS",
      "Elektrikli ürünlerde ilgili AB mevzuatına (düşük gerilim, EMC, RoHS; kablosuz modüllü ürünlerde telsiz ekipmanı) uygunluk beyanı ve test raporları gerekir.",
      "gerekli",
    );
    add(
      "weee",
      "Elektrikli ürün (WEEE) kaydı — stiftung ear",
      "Satıştan önce stiftung ear'e kayıt yapılır; Almanya'da şirketiniz yoksa yetkili temsilci gerekir. Pazaryerleri ve depolar kayıt numarasını kontrol eder.",
      "gerekli",
    );
  }
  if (ch === 84 && !electrical)
    add(
      "machinery",
      "Makine: CE ve makine mevzuatı",
      "Makinelerde risk değerlendirmesi, teknik dosya, CE uygunluk beyanı ve Almanca kullanım kılavuzu gerekir.",
      "muhtemel",
    );
  if (startsAny(h, ["8506", "8507"]) || ctx.battery)
    add(
      "batt",
      "Pil kaydı (AB Pil Tüzüğü, stiftung ear)",
      "Pil içeren veya pille satılan ürünlerde üretici kaydı, geri alma sistemine katılım ve etiketleme gerekir.",
      "gerekli",
    );
  const fcm =
    ctx.foodContact ||
    startsAny(h, [
      "3923",
      "3924",
      "4419",
      "6911",
      "6912",
      "7013",
      "7323",
      "7418",
      "7615",
      "8211",
      "8215",
      "8516",
    ]);
  if (fcm)
    add(
      "fcm",
      "Gıdayla temas eden malzeme uygunluk beyanı (AB 1935/2004)",
      "Gıdayla temas edebilecek ürünlerde uygunluk beyanı ve göç (migrasyon) test raporları istenir; plastiklerde AB 10/2011 uygulanır.",
      ctx.foodContact || !startsAny(h, ["3923", "8516"]) ? "gerekli" : "kontrol",
    );
  if (h === "9401" || h === "9403" || h === "9404")
    add(
      "furniture",
      "Mobilya: montaj talimatı, malzeme bilgisi ve ürün güvenliği",
      "Kurulum gerektiren ürünlerde Almanca talimat ve uyarılar; ahşap ürünlerde ayrıca EUDR kontrol edilir.",
      "muhtemel",
    );
  return out;
}

/** Almanya'ya toplu ithalat (Gümrük Birliği / A.TR yolu) için adım listesi */
export interface ImportStep {
  title: string;
  detail: string;
}

export function importSteps(g: Gtip | null, opts: { stockInGermany: boolean }): ImportStep[] {
  const agri = g ? isAgriChapter(g.chapter) : false;
  const steps: ImportStep[] = [
    {
      title: "Sınıflandırma",
      detail:
        "Ürünün AB tarife numarası (KN/TARIC) kesinleştirilir. Türk GTİP'inin ilk 8 hanesi AB Kombine Nomenklatürü ile aynıdır. Tereddütte Alman gümrüğünden bağlayıcı tarife bilgisi (vZTA) alınabilir.",
    },
    {
      title: "EORI ve ithalatçı",
      detail:
        "Gümrük beyanını yapan ithalatçının AB EORI numarası olmalıdır. Malın AB'deki ithalatçısı ve ürün güvenliği açısından sorumlu kişi baştan belirlenir.",
    },
    {
      title: "Belgeler",
      detail: agri
        ? "Ticari fatura, çeki listesi, taşıma belgesi (CMR/konşimento), menşe ispatı (EUR.1 veya fatura beyanı) ve ürüne göre sağlık sertifikaları."
        : "Ticari fatura, çeki listesi, taşıma belgesi (CMR/konşimento), A.TR dolaşım belgesi ve TARIC'te istenen ek belgeler.",
    },
    {
      title: "Gümrük beyanı",
      detail:
        "Serbest dolaşıma giriş beyanı Alman gümrüğünün ATLAS sistemine elektronik verilir; genellikle gümrük müşaviri veya nakliyeci dolaylı temsilci olarak yapar.",
    },
    {
      title: "Vergiler",
      detail:
        "Gümrük kıymeti, AB sınırına kadar mal bedeli ile navlun ve sigortadır. Varsa gümrük vergisi, ardından ithalat KDV'si (genel %19, bazı ürünlerde %7) ödenir. Alman KDV kaydı olan ithalatçı ithalat KDV'sini genellikle indirebilir.",
    },
  ];
  if (opts.stockInGermany)
    steps.push({
      title: "Depoya teslim ve satış",
      detail:
        "Gümrükten çekilen mal Almanya deposuna alınır, stok kayda girer. Satışlar Alman KDV'si ile faturalanır.",
    });
  steps.push({
    title: "Tek tek paket gönderimi (alternatif)",
    detail:
      "Tüketiciye Türkiye'den doğrudan paket gönderiminde 150 €'ya kadar gönderilerde 1.7.2026'dan beri kalem başına 3 € gümrük vergisi, 1.11.2026'dan beri kalem başına 2 € işlem ücreti alınır; IOSS ile gönderide A.TR dikkate alınmaz.",
  });
  return steps;
}

/** "%12" / "%0" / "%3,5" → sayı; özgül vergi (€/100 kg) veya bileşik oranda null */
export function percentFromDuty(duty: string | null | undefined): number | null {
  if (!duty) return null;
  const m = duty.trim().match(/^%(\d+(?:[.,]\d+)?)$/);
  return m ? Number(m[1]!.replace(",", ".")) : null;
}

/** Raporda saklanan TARIC anlık görüntüsü (sayfa ve PDF aynı veriyi gösterir) */
export const tariffSnapshot = z.object({
  code: z.string().max(10),
  description: z.string().max(500),
  declarable: z.boolean(),
  headline: z.object({ duty: z.string().max(100), basis: z.string().max(200) }).nullable(),
  thirdCountryDuty: z.string().max(100).nullable(),
  defence: z.array(z.object({ label: z.string().max(200), duty: z.string().max(200) })).max(10),
  controls: z
    .array(z.object({ label: z.string().max(300), certificates: z.string().max(600) }))
    .max(15),
  dataMonth: z.string().max(40),
  sourceUrl: z.string().max(300),
  lookedUpAt: z.string().max(30),
});
export type TariffSnapshot = z.infer<typeof tariffSnapshot>;

export const RESEARCH_TOPICS = {
  classification: "Sınıflandırma",
  customs: "Gümrük ve belgeler",
  product: "Ürün mevzuatı",
  registration: "Kayıt ve yükümlülükler",
  marketplace: "Satış kanalı şartları",
  other: "Diğer",
} as const;

export const researchItem = z.object({
  topic: z.enum(["classification", "customs", "product", "registration", "marketplace", "other"]),
  title: z.string().trim().min(1).max(200),
  finding: z.string().trim().min(1).max(1200),
  level: z.enum(["gerekli", "muhtemel", "kontrol"]),
  sources: z.array(z.object({ url: z.string().url().max(500), title: z.string().max(200) })).max(6),
  /** Ekip onayı: yalnız işaretli maddeler müşteri raporunda görünür */
  include: z.boolean().default(false),
});
export type ResearchItem = z.infer<typeof researchItem>;

export const research = z.object({
  model: z.string().max(60),
  at: z.string().max(30),
  demo: z.boolean().default(false),
  items: z.array(researchItem).max(25),
  openQuestions: z.array(z.string().max(300)).max(10).default([]),
});
export type Research = z.infer<typeof research>;

/** Yapay zekâ araştırmasında aramaya izin verilen resmî/kurumsal alan adları */
export const RESEARCH_DOMAINS = [
  "zoll.de",
  "europa.eu",
  "gtai.de",
  "ihk.de",
  "dihk.de",
  "gesetze-im-internet.de",
  "bundesfinanzministerium.de",
  "stiftung-ear.de",
  "verpackungsregister.org",
  "umweltbundesamt.de",
  "baua.de",
  "bvl.bund.de",
  "bfr.bund.de",
  "dehst.de",
  "ble.de",
  "ticaret.gov.tr",
] as const;

/**
 * Kategori listesi ile GTİP kurallarını birleştirir: aynı kimlikte GTİP maddesi kazanır;
 * GTİP biliniyorsa genel "GTİP kodunu netleştirin" maddesi düşer. Sıra: genel liste, sonra yeni maddeler.
 */
export function mergeChecklist<T extends RuleItem>(base: T[], gtipItems: RuleItem[]): RuleItem[] {
  if (!gtipItems.length) return base;
  const byId = new Map(gtipItems.map((i) => [i.id, i]));
  const out: RuleItem[] = base.filter((i) => i.id !== "customs").map((i) => byId.get(i.id) ?? i);
  const seen = new Set(out.map((i) => i.id));
  for (const i of gtipItems) if (!seen.has(i.id)) out.push(i);
  return out;
}
