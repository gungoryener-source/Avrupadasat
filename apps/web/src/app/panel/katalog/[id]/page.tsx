import Link from "next/link";
import { notFound } from "next/navigation";
import { CATEGORY_LABEL, type ProductCategory } from "@avrupadasat/core/categories";
import { deliveryEstimate } from "@avrupadasat/core/catalog";
import { dropshipShippingEstimate, formatEur } from "@avrupadasat/core/pricing";
import { imagesOf } from "@/server/catalog";
import { catalogProductForSeller } from "@/server/catalog-seller";
import { requireClient } from "@/server/session";
import { setPriceRuleAction, unlinkAction } from "../actions";
import { AddToStore } from "../forms";

export const metadata = { title: "Katalog ürünü" };

export default async function SellerCatalogProduct({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const s = await requireClient();
  const p = await catalogProductForSeller(s.actor.tenantId, (await params).id);
  if (!p) notFound();
  const imgs = imagesOf(p);
  const linked = p.variants.flatMap((v) =>
    v.stockItems.map((si) => ({ ...si, label: v.optionLabel ?? v.vendorSku })),
  );
  return (
    <>
      <p>
        <Link href="/panel/katalog">← Katalog</Link>
      </p>
      <h1>{p.title}</h1>
      <p className="muted">
        {p.vendor.name} ({p.vendor.city}) ·{" "}
        {CATEGORY_LABEL[p.category as ProductCategory] ?? p.category}
        {p.brand ? ` · ${p.brand}` : ""} · hazırlık {p.handlingDays} iş günü
        {p.shipFromTr ? " · Türkiye'den doğrudan gönderim" : ""}
        {p.shipFromDe ? " · Almanya deposundan gönderim" : ""}
      </p>
      <div className="thumbs">
        {imgs.map((_, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- yayındaki katalog görseli
          <img key={i} src={`/api/katalog-gorsel/${p.id}/${i}`} alt={`${p.title} ${i + 1}`} />
        ))}
      </div>
      <section className="card">
        <h2>Açıklama</h2>
        <p style={{ whiteSpace: "pre-wrap" }}>{p.descriptionTr}</p>
        {p.titleDe ? (
          <p className="muted">
            Almanca içerik taslağı hazır: ürünü eklediğinizde içerik ekranınıza gelir, siz
            onaylarsınız.
          </p>
        ) : (
          <p className="muted">
            Almanca içerik henüz yok: ürünü ekledikten sonra içerik ekranından AI taslağı
            üretebilirsiniz.
          </p>
        )}
        {(p.hsCode || p.gpsrManufacturer) && (
          <p className="muted">
            GTİP: {p.hsCode ?? "—"} · Üretici (GPSR): {p.gpsrManufacturer}
            {p.gpsrResponsible ? ` · AB sorumlu: ${p.gpsrResponsible}` : " · AB sorumlu kişi: yok"}
          </p>
        )}
      </section>
      <section className="card">
        <h2>Gönderim ve teslim (tahmini)</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Gönderim yeri</th>
              <th>Stok</th>
              <th>Alıcıya teslim</th>
              <th>Gönderim maliyeti (paket, net)</th>
            </tr>
          </thead>
          <tbody>
            {(["DE", "TR"] as const)
              .filter((r) => (r === "DE" ? p.shipFromDe : p.shipFromTr))
              .map((r) => {
                const e = deliveryEstimate(
                  r,
                  p.handlingDays,
                  p.variants[0]?.weightGrams ?? 1000,
                  dropshipShippingEstimate,
                );
                const stock = p.variants.reduce(
                  (a, v) => a + (r === "DE" ? v.stockDe : v.stock),
                  0,
                );
                return (
                  <tr key={r}>
                    <td>{r === "DE" ? "Almanya deposu" : "Türkiye'den doğrudan"}</td>
                    <td>{stock}</td>
                    <td>
                      {e.minDays}–{e.maxDays} iş günü
                    </td>
                    <td>
                      {formatEur(e.minCents, { decimals: true })}–
                      {formatEur(e.maxCents, { decimals: true })}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        <p className="muted">
          Sipariş, tüm ürünler Almanya deposunda varsa oradan, yoksa Türkiye&apos;den gönderilir.
          Türkiye&apos;den gönderimde AB&apos;ye girişte gümrük ve ithalat KDV&apos;si
          uygulanabilir. Süre ve maliyetler tahminidir (kargo anlaşmalarıyla kesinleşir).
        </p>
      </section>
      <section className="card">
        <h2>Mağazama ekle ve kâr hesabı</h2>
        <AddToStore
          productId={p.id}
          variants={p.variants.map((v) => ({
            id: v.id,
            label: v.optionLabel ? `${v.optionLabel} (${v.vendorSku})` : v.vendorSku,
            wholesaleCents: v.wholesaleCents,
            rrpCents: v.rrpCents,
            stock: (p.shipFromTr ? v.stock : 0) + (p.shipFromDe ? v.stockDe : 0),
            linked: v.stockItems.length > 0,
          }))}
        />
      </section>
      {linked.length > 0 && (
        <section className="card">
          <h2>Mağazanızdaki karşılıkları</h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Varyant</th>
                <th>Fiyat</th>
                <th>Fiyat kuralı</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {linked.map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/panel/stok/urun/${l.id}`} className="mono">
                      {l.sku}
                    </Link>
                  </td>
                  <td>{l.label}</td>
                  <td>
                    {l.priceCents != null ? formatEur(l.priceCents, { decimals: true }) : "—"}
                  </td>
                  <td>
                    <form action={setPriceRuleAction} className="inline-form">
                      <input type="hidden" name="stockItemId" value={l.id} />
                      <input type="hidden" name="productId" value={p.id} />
                      <input
                        name="markupPct"
                        type="number"
                        min={0}
                        max={500}
                        defaultValue={l.markupPct ?? ""}
                        aria-label={`${l.sku} marj yüzdesi`}
                        style={{ width: 70 }}
                      />
                      %
                      <input
                        name="markupFixed"
                        inputMode="decimal"
                        defaultValue={
                          l.markupFixedCents
                            ? (l.markupFixedCents / 100).toFixed(2).replace(".", ",")
                            : ""
                        }
                        aria-label={`${l.sku} sabit marj`}
                        placeholder="+ €"
                        style={{ width: 70 }}
                      />
                      <label className="check">
                        <input type="checkbox" name="round99" defaultChecked />
                        <span>,99</span>
                      </label>
                      <button className="btn btn-o btn-sm" type="submit">
                        Güncelle
                      </button>
                    </form>
                  </td>
                  <td>
                    <Link href={`/panel/icerik/${encodeURIComponent(l.sku)}`}>İçerik</Link> ·{" "}
                    <form action={unlinkAction} style={{ display: "inline" }}>
                      <input type="hidden" name="stockItemId" value={l.id} />
                      <input type="hidden" name="productId" value={p.id} />
                      <button className="btn btn-o btn-sm" type="submit">
                        Bağlantıyı kaldır
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
