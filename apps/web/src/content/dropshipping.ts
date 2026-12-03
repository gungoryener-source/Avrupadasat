/** /dropshipping sayfası ve ana sayfa bölümü içeriği (yalnız gerçek işleyiş; rakam/iddia yok) */
import type { Faq } from "./types";

export const dropshipForSellers = [
  "Onaylı Türk tedarikçilerin ürünlerini stok tutmadan Amazon.de, eBay.de ve kendi mağazanızda satın.",
  "Kâr hesaplayıcı: marjınızı girin, kanal komisyonu ve kargoyla birim kârı satın almadan görün.",
  "Tek tıkla mağazanıza ekleyin: ürün kartı, GTİP, GPSR bilgisi ve Almanca içerik taslağı hazır gelir.",
  "Stok ve toptan fiyat tedarikçiden otomatik güncellenir; sipariş tedarikçiye veya Almanya deposuna otomatik gider.",
  "Kargo takip numarası satış kanalınıza kendiliğinden iletilir; ay sonunda mutabakat raporu hazır olur.",
];

export const dropshipForVendors = [
  "Ürünlerinizi tek tek veya CSV ile yükleyin; toptan ve önerilen satış fiyatını siz belirleyin.",
  "Ekip görsel, ürün güvenliği (GPSR) ve gümrük bilgilerini kontrol eder; onaylanan ürün katalogda yayına girer.",
  "Siparişleri panelinizden görün, Türkiye'den gönderin ve takip numarasını girin.",
  "İsterseniz stoğunuzu Almanya deposuna gönderin: siparişleri depo hazırlar, teslim genellikle 1–3 iş günü sürer (tahmini).",
  "Satıcılar size toptan fiyatı doğrudan öder; aylık mutabakat raporu iki taraf için de hazırlanır.",
];

export const dropshipSteps = [
  {
    n: 1,
    title: "Tedarikçi ürün yükler",
    text: "Başvuru onaylanan tedarikçi ürünlerini, fiyatlarını ve stoğunu panele girer.",
  },
  {
    n: 2,
    title: "Ekip kontrol eder",
    text: "Görsel, GPSR üretici bilgisi, GTİP ve açıklamalar incelenir; uygun ürün yayına alınır.",
  },
  {
    n: 3,
    title: "Satıcı mağazasına ekler",
    text: "Satıcı marjını belirler, ürünü tek tıkla kanallarına ekler; Almanca içeriği onaylar.",
  },
  {
    n: 4,
    title: "Sipariş otomatik akar",
    text: "Sipariş tedarikçiye (Türkiye) veya Almanya deposuna gider, takip numarası kanala iletilir.",
  },
];

export const dropshipFaq: Faq[] = [
  {
    q: "Dropshipping'de stok tutmam gerekir mi?",
    a: "Hayır. Ürün tedarikçide veya tedarikçinin Almanya deposundaki stoğunda durur; siz yalnız satış kanalınızda listelersiniz. Sipariş gelince gönderimi tedarikçi ya da depo yapar.",
  },
  {
    q: "Ödemeler nasıl yapılıyor?",
    a: "Satıcı, tedarikçiye toptan fiyatı doğrudan öder. Platform ödeme aracılığı yapmaz; her ay satıcı ve tedarikçi için aynı mutabakat raporu hazırlanır.",
  },
  {
    q: "Türkiye'den doğrudan gönderimde gümrük ne olur?",
    a: "AB'ye giren her pakette gümrük ve ithalat KDV'si kuralları geçerlidir; tedarikçi panelinde her siparişte gümrük notu gösterilir. Hızlı teslim ve sorunsuz gümrük için Almanya deposu seçeneği önerilir. Satıcı olarak kendi KDV ve gümrük durumunuzu vergi danışmanınızla netleştirin.",
  },
  {
    q: "Ürün sorumluluğu ve GPSR kimde?",
    a: "Her üründe üretici bilgisi ve AB sorumlu kişi alanları tutulur ve ekip onayında kontrol edilir. AB'de satış yapan satıcının yükümlülükleri ayrıca geçerlidir; ayrıntıyı danışmanınızla değerlendirin.",
  },
  {
    q: "Kimler tedarikçi olabilir?",
    a: "Türkiye'de üretim yapan veya ürünün yetkili satıcısı olan firmalar başvurabilir. Başvuru ücretsizdir; ekip firma bilgilerini inceleyip iki iş günü içinde dönüş yapar.",
  },
];
