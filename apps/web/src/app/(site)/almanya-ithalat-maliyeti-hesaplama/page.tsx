import Link from "next/link";
import { JsonLd, SITE } from "@/components/site/JsonLd";
import { LandedCostCalculator } from "@/components/site/LandedCostCalculator";
import { SitePage } from "@/components/site/SiteChrome";
import { pageMeta } from "@/lib/seo";

const PATH = "/almanya-ithalat-maliyeti-hesaplama";

export const metadata = pageMeta(PATH, {
  title: "Almanya'ya İthalat Maliyeti Hesaplama: Gümrük Vergisi, KDV, Kargo",
  description:
    "GTİP ile Türkiye menşeli ürünün Almanya gümrük vergisini bulun; Türkiye'den paketle gönderim ile Almanya deposundan satışı sipariş başına karşılaştırın. Ücretsiz.",
});

export default function LandedCostPage() {
  return (
    <SitePage>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Almanya'ya ithalat maliyeti hesaplayıcı",
          url: `${SITE}${PATH}`,
          applicationCategory: "BusinessApplication",
          inLanguage: "tr-TR",
          offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
        }}
      />
      <div className="wrap page-head">
        <p className="eyebrow">Ücretsiz hesaplayıcı</p>
        <h1>Almanya&apos;ya ithalat maliyeti: paketle mi, depodan mı?</h1>
        <p className="lead">
          Tarife numaranızla gümrük vergisini getirin, sipariş hacminizi girin. Türkiye&apos;den her
          siparişi ayrı paketle göndermenin ve malı toplu getirip Almanya deposundan satmanın
          sipariş başına maliyetini yan yana görün.
        </p>
      </div>
      <div className="wrap" style={{ paddingBottom: 40 }}>
        <LandedCostCalculator />
      </div>
      <div className="wrap prose" style={{ paddingBottom: 56, maxWidth: 860 }}>
        <h2>Hesap nasıl yapılıyor?</h2>
        <p>
          <b>Paket modelinde</b> her sipariş Türkiye&apos;den alıcıya ayrı gönderilir ve ayrı gümrük
          işleminden geçer. 1 Temmuz 2026&apos;dan beri AB, değeri €150&apos;ye kadar olan B2C
          gönderilerde kalem başına €3 geçici gümrük vergisi alıyor; €150 üstünde ürünün normal
          oranı uygulanır.
        </p>
        <p>
          <b>Depo modelinde</b> mal paletle toplu getirilir; navlun, gümrük müşaviri ve gümrük
          vergisi yüzlerce ürüne bölünür. Sanayi ürünlerinde AB–Türkiye Gümrük Birliği sayesinde
          A.TR belgesiyle gümrük vergisi çoğunlukla %0&apos;dır. Bunun yerine depolama, depodan
          gönderim ve Almanya&apos;da KDV kaydı gerekir; ödenen ithalat KDV&apos;si beyannamede geri
          alınır.
        </p>
        <p>
          Gümrük oranları AB&apos;nin resmî TARIC verisinden gelir; depolama ve paket fiyatları{" "}
          <Link href="/fiyatlar">fiyat listemizden</Link>. Ürününüz için kayıt ve belge şartlarını
          görmek isterseniz <Link href="/urunum-avrupaya-uygun-mu">ön kontrol</Link> sayfasını
          kullanın.
        </p>
      </div>
    </SitePage>
  );
}
