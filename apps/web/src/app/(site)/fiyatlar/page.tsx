import Link from "next/link";
import { isDemo } from "@avrupadasat/core/demo";
import { brand } from "@avrupadasat/core/brand.config";
import {
  formatEur,
  operations,
  packages,
  PAZARA_GIRIS_SETUP_DISCOUNT_PCT,
  PRICE_LIST_VALID_FROM,
  PRICE_LIST_VERSION,
} from "@avrupadasat/core/pricing";
import { Calculator } from "@/components/site/Calculator";
import { JsonLd, SITE } from "@/components/site/JsonLd";
import { PlanCards, ThirdPartyFees } from "@/components/site/PlanCards";
import { SitePage } from "@/components/site/SiteChrome";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/fiyatlar", {
  title: "Fiyatlar: Almanya'da Depo, Şirket Kuruluşu ve Satış",
  description:
    "Yayınlanmış fiyat listesi: depolama €13/palet/ay, paketleme, iade, UG ve GmbH kuruluşu, aylık paketler. Kurulum ücreti yok, aylık fesih.",
});

export default function PricesPage() {
  const rows: [string, string][] = [
    ["Depolama (Euro palet)", `${formatEur(operations.storagePerPalletMonth)} / palet / ay`],
    ["Mal kabul", `${formatEur(operations.inboundPerCarton, { decimals: true })} / koli`],
    ...operations.pickPackTiers
      .slice()
      .reverse()
      .map((t, i, arr): [string, string] => [
        `Pick & pack (${i === 0 ? `aylık ${arr[1]!.above} siparişe kadar` : i === arr.length - 1 ? `${t.above}+ sipariş` : `${t.above + 1}–${arr[i + 1]!.above} sipariş`})`,
        `${formatEur(t.perOrder, { decimals: true })} / sipariş`,
      ]),
    [
      "Amazon FBA'ya hazırlık",
      `${formatEur(operations.preFbaPerCarton, { decimals: true })} / koli`,
    ],
    ["İade işleme", `${formatEur(operations.returnPerItem)} / iade`],
    ["Kargo (Almanya içi)", "Taşıyıcı tarifesi, birebir"],
    ["Kurulum ücreti", "Yok"],
    ["Fesih", `${operations.noticePeriodMonths} ay önceden bildirim`],
  ];
  return (
    <SitePage>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "OfferCatalog",
          name: `${brand.name} fiyat listesi`,
          url: `${SITE}/fiyatlar`,
          itemListElement: [
            {
              "@type": "Offer",
              name: packages.BASLANGIC.name,
              price: packages.BASLANGIC.oneTime.UG / 100,
              priceCurrency: "EUR",
            },
            {
              "@type": "Offer",
              name: packages.OPERASYON.name,
              price: packages.OPERASYON.monthly / 100,
              priceCurrency: "EUR",
            },
            {
              "@type": "Offer",
              name: packages.PAZARA_GIRIS.name,
              price: packages.PAZARA_GIRIS.monthly / 100,
              priceCurrency: "EUR",
            },
          ],
        }}
      />
      <div className="wrap page-head">
        <p className="eyebrow">Fiyatlandırma</p>
        <h1>Tek ve tutarlı fiyat listesi</h1>
        <p className="lead">
          Site, hesaplayıcı ve teklifleriniz aynı listeden hesaplanır. Fiyatlar KDV hariçtir;
          kurulum ücreti yoktur, {operations.noticePeriodMonths} ay önceden bildirimle fesih
          edebilirsiniz.
        </p>
      </div>
      <div className="wrap">
        <PlanCards />
        <ThirdPartyFees />
      </div>
      <section className="sec">
        <div className="wrap">
          <div className="sec__head">
            <p className="eyebrow">Operasyon fiyatları</p>
            <h2>Kullandığınız kadar ödediğiniz kalemler</h2>
          </div>
          <div className="g2">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Depo ve fulfillment</h3>
              <div className="tbl-wrap">
                <table className="tbl">
                  <tbody>
                    {rows.map(([k, v]) => (
                      <tr key={k}>
                        <th scope="row">{k}</th>
                        <td>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Paketler ve kuruluş</h3>
              <div className="tbl-wrap">
                <table className="tbl">
                  <tbody>
                    <tr>
                      <th scope="row">Başlangıç — UG kuruluşu</th>
                      <td>{formatEur(packages.BASLANGIC.oneTime.UG)}&apos;dan, tek sefer</td>
                    </tr>
                    <tr>
                      <th scope="row">Başlangıç — GmbH kuruluşu</th>
                      <td>{formatEur(packages.BASLANGIC.oneTime.GMBH)}&apos;dan, tek sefer</td>
                    </tr>
                    <tr>
                      <th scope="row">Operasyon</th>
                      <td>{formatEur(packages.OPERASYON.monthly)}/ay + kuruluş</td>
                    </tr>
                    <tr>
                      <th scope="row">Pazara Giriş</th>
                      <td>
                        {formatEur(packages.PAZARA_GIRIS.monthly)}/ay (
                        {packages.PAZARA_GIRIS.largeFromPallets}+ palette{" "}
                        {formatEur(packages.PAZARA_GIRIS.monthlyLarge)}/ay), kuruluş %
                        {PAZARA_GIRIS_SETUP_DISCOUNT_PCT} indirimli
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="note">
                <b>Pilot sevkiyat:</b> Almanya&apos;yı ilk 1–2 paletle, uzun sözleşme olmadan test
                edebilirsiniz.
              </p>
            </div>
          </div>
        </div>
      </section>
      <section className="sec sec--tint" id="hesaplayici">
        <div className="wrap">
          <div className="sec__head">
            <p className="eyebrow">Hesaplayıcı</p>
            <h2>Aylık maliyetinizi hemen görün</h2>
          </div>
          <Calculator />
          <p className="note" style={{ marginTop: 16 }}>
            Gümrük vergisi ve kargo dahil sipariş başına maliyet için:{" "}
            <Link href="/almanya-ithalat-maliyeti-hesaplama">
              ithalat maliyeti hesaplayıcı (paket mi, depo mu?)
            </Link>
          </p>
          {isDemo() ? (
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              Fiyat listesi sürümü: {PRICE_LIST_VERSION}
            </p>
          ) : PRICE_LIST_VALID_FROM ? (
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              Geçerlilik:{" "}
              {new Date(`${PRICE_LIST_VALID_FROM}T00:00:00Z`).toLocaleDateString("tr-TR", {
                day: "numeric",
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
            </p>
          ) : null}
        </div>
      </section>
    </SitePage>
  );
}
