import Link from "next/link";
import { validTemplate } from "@avrupadasat/core/feed";
import { Card, PageHeader } from "@/components/panel/ui";
import { catalogFeed } from "@/server/catalog-feed";
import { requireClient } from "@/server/session";

export const metadata = { title: "Katalog feed'i" };

/**
 * Google Merchant Center ve Meta Commerce için ürün feed'i. Feed dosyası indirilir ve ilgili
 * platforma yüklenir (otomatik gönderim yok). Eksik ürünler nedenleriyle listelenir.
 */
export default async function CatalogFeedPage({
  searchParams,
}: {
  searchParams: Promise<{ link?: string; gorsel?: string; marka?: string }>;
}) {
  const s = await requireClient("stock.read");
  const q = await searchParams;
  const link = q.link ?? "";
  const ok = validTemplate(link) && (!q.gorsel || validTemplate(q.gorsel));
  const preview = ok
    ? await catalogFeed(s.actor.tenantId, {
        brand: q.marka || "-",
        linkTemplate: link,
        imageTemplate: q.gorsel || undefined,
      })
    : null;
  const qs = new URLSearchParams({
    link,
    ...(q.gorsel ? { gorsel: q.gorsel } : {}),
    ...(q.marka ? { marka: q.marka } : {}),
  }).toString();
  return (
    <>
      <p>
        <Link href="/panel/stok">← Stok</Link>
      </p>
      <PageHeader
        title="Katalog feed'i"
        desc="Google Merchant Center ve Meta Commerce Manager için ürün listesi. Yalnız Almanca içeriği onaylanmış, satış fiyatı ve geçerli EAN'ı olan ürünler girer."
      />
      <Card title="Ayarlar">
        <form className="form" method="get">
          <div className="field">
            <label htmlFor="link">Mağazanızdaki ürün adresi şablonu</label>
            <input
              id="link"
              name="link"
              placeholder="https://magazaniz.de/products/{sku}"
              defaultValue={link}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="gorsel">Herkese açık ürün görseli şablonu (isteğe bağlı)</label>
            <input
              id="gorsel"
              name="gorsel"
              placeholder="https://magazaniz.de/img/{sku}.jpg"
              defaultValue={q.gorsel ?? ""}
            />
          </div>
          <div className="field">
            <label htmlFor="marka">Marka (boşsa firma unvanı)</label>
            <input id="marka" name="marka" maxLength={70} defaultValue={q.marka ?? ""} />
          </div>
          <button className="btn" type="submit">
            Önizle
          </button>
        </form>
        {link && !ok && (
          <p className="alert-err">Adresler https ile başlamalı ve {"{sku}"} içermeli.</p>
        )}
      </Card>
      {preview && (
        <div style={{ marginTop: 16 }}>
          <Card title={`Feed'e giren ürün: ${preview.items.length}`}>
            <p className="row" style={{ gap: 12 }}>
              <a className="btn btn-sm" href={`/panel/stok/katalog/indir?${qs}&bicim=tsv`}>
                TSV indir (Google Merchant)
              </a>
              <a className="btn btn-o btn-sm" href={`/panel/stok/katalog/indir?${qs}&bicim=xml`}>
                XML indir (Merchant / Meta)
              </a>
            </p>
            {preview.skipped.length > 0 && (
              <>
                <h3>Eksik bilgi nedeniyle girmeyen ürünler ({preview.skipped.length})</h3>
                <table className="tbl">
                  <tbody>
                    {preview.skipped.map((x) => (
                      <tr key={x.sku}>
                        <td className="mono">{x.sku}</td>
                        <td>{x.missing.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
