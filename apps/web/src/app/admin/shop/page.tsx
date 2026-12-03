import Link from "next/link";
import { euroDe, SHOP_STATUS_DE, shopProblems, storeEnabled } from "@avrupadasat/core/shop";
import { SHOP_LEGAL_REVIEWED } from "@avrupadasat/core/shop-legal";
import { setShopEnabledAction } from "@/app/catalog-actions";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";
import { shopOrdersForStaff } from "@/server/shop";
import { shopPayments } from "@/server/shop-payments";

export const metadata = { title: "Shop (B2C)" };

export default async function AdminShop({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; hata?: string }>;
}) {
  await requireStaff("vendor.manage");
  const q = await searchParams;
  const [products, orders] = await Promise.all([
    db().catalogProduct.findMany({
      where: { status: "APPROVED", vendor: { status: "APPROVED" } },
      include: { vendor: { select: { name: true } }, variants: { select: { rrpCents: true } } },
      orderBy: [{ shopEnabled: "desc" }, { approvedAt: "desc" }],
      take: 300,
    }),
    shopOrdersForStaff(),
  ]);
  return (
    <>
      <h1>Shop (B2C) — /shop</h1>
      <p className={storeEnabled() ? "alert-info" : "muted"}>
        Mağaza şu an <b>{storeEnabled() ? "AÇIK" : "KAPALI"}</b> (STORE_ENABLED). Ödeme:{" "}
        <b>{shopPayments().name === "mock" ? "test modu (gerçek ödeme yok)" : "Stripe"}</b>. Hukuki
        metinler: {SHOP_LEGAL_REVIEWED ? "onaylı" : "taslak — avukat onayı olmadan açmayın"}.
        {storeEnabled() && (
          <>
            {" "}
            <Link href="/shop" target="_blank">
              Mağazayı aç
            </Link>
          </>
        )}
      </p>
      {q.ok && <p className="alert-ok">{q.ok.slice(0, 200)}</p>}
      {q.hata && <p className="alert-err">{q.hata.slice(0, 300)}</p>}
      <section className="card">
        <h2>Siparişler</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>No</th>
              <th>Tarih</th>
              <th>Alıcı</th>
              <th>Adet</th>
              <th>Tutar</th>
              <th>Durum</th>
              <th>Karşılama</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="mono">{o.number}</td>
                <td>{fmtDate(o.createdAt, true)}</td>
                <td>{o.buyer}</td>
                <td>{o.items}</td>
                <td>{euroDe(o.totalCents)}</td>
                <td>
                  <span
                    className={`tag ${o.status === "SHIPPED" ? "ok" : o.status === "PAID" ? "warn" : ""}`}
                  >
                    {SHOP_STATUS_DE[o.status]}
                  </span>
                </td>
                <td>
                  {o.orderId
                    ? o.trackingNo
                      ? `Kargo: ${o.trackingNo}`
                      : "Tedarikçide / depoda"
                    : "—"}
                </td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  Sipariş yok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2>Mağaza ürünleri</h2>
        <p className="muted">
          Mağaza fiyatı tedarikçinin önerdiği satış fiyatıdır (KDV dahil). Mağazaya alma şartları:
          Almanca içerik, GPSR AB sorumlu kişi, görsel; gıda, kozmetik ve elektronik şimdilik
          kapalı.
        </p>
        <table className="tbl">
          <thead>
            <tr>
              <th>Ürün</th>
              <th>Tedarikçi</th>
              <th>Fiyat</th>
              <th>Durum</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const problems = shopProblems(p);
              return (
                <tr key={p.id}>
                  <td>
                    <Link href={`/admin/katalog/${p.id}`}>{p.titleDe ?? p.title}</Link>
                  </td>
                  <td>{p.vendor.name}</td>
                  <td>
                    {p.variants.length
                      ? euroDe(Math.min(...p.variants.map((v) => v.rrpCents)))
                      : "—"}
                  </td>
                  <td>
                    {p.shopEnabled ? (
                      <span className="tag ok">Mağazada</span>
                    ) : problems.length ? (
                      <span className="muted" style={{ fontSize: 12 }}>
                        Eksik: {problems.join(", ")}
                      </span>
                    ) : (
                      <span className="tag">Hazır</span>
                    )}
                  </td>
                  <td>
                    {(p.shopEnabled || problems.length === 0) && (
                      <form action={setShopEnabledAction}>
                        <input type="hidden" name="productId" value={p.id} />
                        <input type="hidden" name="on" value={p.shopEnabled ? "0" : "1"} />
                        <Submit className="btn btn-o btn-sm">
                          {p.shopEnabled ? "Mağazadan kaldır" : "Mağazaya al"}
                        </Submit>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
