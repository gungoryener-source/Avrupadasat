import Link from "next/link";
import { SitePage } from "@/components/site/SiteChrome";
import { Suspense } from "react";
import { TariffLookup, TariffLookupFromQuery } from "@/components/site/TariffLookup";
import { Wizard } from "@/components/site/Wizard";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/urunum-avrupaya-uygun-mu", {
  title: "Ürünüm Avrupa'ya Uygun mu? Ücretsiz Ön Kontrol",
  description:
    "6 soruda ürününüz için Almanya'da gereken kayıt ve belgelerin ön listesi; tarife numarasıyla gümrük vergisi ve ithalat şartları için resmî AB sorgusu.",
});

export default function WizardPage() {
  return (
    <SitePage>
      <div className="wrap page-head">
        <div className="k">Ön kontrol</div>
        <h1>Ürünüm Avrupa&apos;ya uygun mu?</h1>
        <p className="lead">
          6 soruyu yanıtlayın; ürününüz için olası kayıt ve belgeleri listeleyelim.
        </p>
      </div>
      <div className="wrap" style={{ paddingBottom: 40 }}>
        <Wizard />
      </div>
      <div className="wrap" id="tarife" style={{ paddingBottom: 56 }}>
        <div className="k">Gümrük</div>
        <h2>Tarife numarasıyla ithalat sorgusu</h2>
        <p className="lead" style={{ marginBottom: 20 }}>
          Ürününüzün Türkiye&apos;den Almanya&apos;ya ithalatında geçerli gümrük vergisini, Gümrük
          Birliği durumunu, anti-damping önlemlerini ve istenen belgeleri AB&apos;nin resmî TARIC
          verisinden görün.
        </p>
        <Suspense fallback={<TariffLookup />}>
          <TariffLookupFromQuery />
        </Suspense>
        <p className="note" style={{ marginTop: 20 }}>
          Gümrük vergisi, kargo ve depolamanın sipariş başına toplamını görmek için{" "}
          <Link href="/almanya-ithalat-maliyeti-hesaplama">ithalat maliyeti hesaplayıcısını</Link>{" "}
          kullanın: Türkiye&apos;den paketle gönderim ile Almanya deposundan satışı karşılaştırır.
        </p>
      </div>
    </SitePage>
  );
}
