import Link from "next/link";
import { brand } from "@avrupadasat/core/brand.config";
import { faqLd, JsonLd } from "@/components/site/JsonLd";
import { Showcase } from "@/components/site/Showcase";
import { SitePage } from "@/components/site/SiteChrome";
import {
  dropshipFaq,
  dropshipForSellers,
  dropshipForVendors,
  dropshipSteps,
} from "@/content/dropshipping";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/dropshipping", {
  title: "Dropshipping: Türk ürünlerini stoksuz Avrupa'da satın",
  description: `${brand.name} dropship kataloğu: onaylı Türk tedarikçilerin ürünlerini stok tutmadan Amazon.de, eBay.de ve kendi mağazanızda satın; tedarikçiler ürünlerini Avrupa'daki satıcılara açsın.`,
});

export default function DropshippingPage() {
  return (
    <SitePage>
      <JsonLd data={faqLd(dropshipFaq)} />
      <div className="wrap page-head">
        <div className="k">Dropshipping</div>
        <h1>Stok tutmadan Avrupa&apos;da satış, üretim yapandan doğrudan</h1>
        <p className="lead">
          Türk tedarikçiler ürünlerini kataloğa yükler, ekip kontrol eder; Almanya&apos;da satış
          yapan satıcılar bu ürünleri kendi kanallarına ekler. Sipariş, stok, fiyat ve takip
          numarası otomatik akar.
        </p>
        <p>
          <Link className="btn" href="/giris?next=/panel/katalog">
            Satıcı olarak kataloğa göz at
          </Link>{" "}
          <Link className="btn btn-o" href="/tedarikci-ol">
            Tedarikçi olarak başvur
          </Link>
        </p>
      </div>
      <section className="sec">
        <div className="wrap">
          <div className="dz-grid">
            <div className="dz-card">
              <h2>Satıcılar için</h2>
              <ul>
                {dropshipForSellers.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <Link href="/ucretsiz-uygunluk-raporu">
                Henüz müşterimiz değil misiniz? Ücretsiz rapor isteyin
              </Link>
            </div>
            <div className="dz-card">
              <h2>Üretici ve tedarikçiler için</h2>
              <ul>
                {dropshipForVendors.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <Link href="/tedarikci-ol">Tedarikçi başvurusu</Link>
            </div>
          </div>
        </div>
      </section>
      <section className="sec sec--tint" aria-labelledby="ds-steps">
        <div className="wrap">
          <div className="sec__head">
            <p className="eyebrow">Nasıl çalışır?</p>
            <h2 id="ds-steps">Yüklemeden teslimata dört adım</h2>
          </div>
          <ol className="timeline2">
            {dropshipSteps.map((s) => (
              <li key={s.n}>
                <span className="timeline2__n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <Showcase
        id="ds-vitrin"
        title="Katalogdaki son ürünler"
        intro="Tedarikçiler ürün yükleyip ekip onayladıkça bu liste kendiliğinden güncellenir."
      />
      <section className="sec" aria-labelledby="ds-faq">
        <div className="wrap faq2">
          <div className="sec__head">
            <p className="eyebrow">SSS</p>
            <h2 id="ds-faq">Dropshipping hakkında sık sorulanlar</h2>
          </div>
          {dropshipFaq.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </SitePage>
  );
}
