import Link from "next/link";
import { CATEGORY_LABEL, productCategories } from "@avrupadasat/core/categories";
import { formatEur } from "@avrupadasat/core/pricing";
import { sellerCatalog } from "@/server/catalog-seller";
import { requireClient } from "@/server/session";

export const metadata = { title: "Dropship kataloğu" };

export default async function SellerCatalog({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kategori?: string; gonderim?: string; sayfa?: string }>;
}) {
  const s = await requireClient();
  const sp = await searchParams;
  const category = productCategories.find((c) => c === sp.kategori);
  const shipFrom = sp.gonderim === "tr" || sp.gonderim === "de" ? sp.gonderim : undefined;
  const r = await sellerCatalog(s.actor.tenantId, {
    q: sp.q,
    category,
    shipFrom,
    page: Number(sp.sayfa) || 1,
  });
  const qs = (page: number) =>
    `?${new URLSearchParams({
      ...(sp.q ? { q: sp.q } : {}),
      ...(category ? { kategori: category } : {}),
      ...(shipFrom ? { gonderim: shipFrom } : {}),
      sayfa: String(page),
    })}`;
  return (
    <>
      <h1>Dropship kataloğu</h1>
      <p className="muted">
        Onaylı tedarikçilerin ürünlerini stok tutmadan kendi kanallarınızda satın. Sipariş
        geldiğinde tedarikçi doğrudan alıcıya gönderir; stok ve toptan fiyat otomatik güncellenir.{" "}
        <Link href="/panel/katalog/mutabakat">Aylık mutabakat</Link>
      </p>
      <form className="inline-form" role="search">
        <div className="field">
          <label htmlFor="cq">Ara</label>
          <input id="cq" name="q" defaultValue={sp.q} placeholder="Ürün, marka, SKU" />
        </div>
        <div className="field">
          <label htmlFor="ck">Kategori</label>
          <select id="ck" name="kategori" defaultValue={category ?? ""}>
            <option value="">Tümü</option>
            {productCategories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cg">Gönderim</label>
          <select id="cg" name="gonderim" defaultValue={shipFrom ?? ""}>
            <option value="">Tümü</option>
            <option value="tr">Türkiye&apos;den doğrudan</option>
            <option value="de">Almanya deposundan</option>
          </select>
        </div>
        <button className="btn btn-o btn-sm" type="submit">
          Filtrele
        </button>
      </form>
      <p className="muted">{r.total} ürün</p>
      <div className="cat-grid">
        {r.rows.map((p) => {
          const min = p.variants[0];
          return (
            <Link key={p.id} href={`/panel/katalog/${p.id}`} className="cat-card">
              {p.imageCount > 0 ? (
                // eslint-disable-next-line @next/next/no-img-element -- yayındaki katalog görseli
                <img src={`/api/katalog-gorsel/${p.id}/0`} alt="" loading="lazy" />
              ) : (
                <div className="cat-noimg" />
              )}
              <b>{p.title}</b>
              <small className="muted">
                {p.vendor.name} · {p.vendor.city}
              </small>
              {min && (
                <span>
                  Toptan {formatEur(min.wholesaleCents, { decimals: true })} · önerilen{" "}
                  {formatEur(min.rrpCents, { decimals: true })}
                </span>
              )}
              <span>
                {p.shipFromTr && <span className="tag">TR&apos;den</span>}{" "}
                {p.shipFromDe && p.variants.some((v) => v.stockDe > 0) && (
                  <span className="tag blue">DE depoda · 1–3 gün</span>
                )}{" "}
                {p.linked && <span className="tag ok">Mağazada</span>}
              </span>
            </Link>
          );
        })}
      </div>
      {r.total === 0 && <p className="muted">Bu filtreyle ürün yok.</p>}
      {r.pages > 1 && (
        <nav className="inline-form" aria-label="Sayfalar">
          {r.page > 1 && <Link href={qs(r.page - 1)}>← Önceki</Link>}
          <span>
            {r.page} / {r.pages}
          </span>
          {r.page < r.pages && <Link href={qs(r.page + 1)}>Sonraki →</Link>}
        </nav>
      )}
    </>
  );
}
