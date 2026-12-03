import Link from "next/link";
import { CATALOG_STATUS_LABEL } from "@avrupadasat/core/catalog";
import { formatEur } from "@avrupadasat/core/pricing";
import { StatusTag } from "@/components/catalog/ProductEditor";
import { db } from "@/server/db";
import { requireVendor } from "@/server/session";

export const metadata = { title: "Ürünlerim" };

type St = keyof typeof CATALOG_STATUS_LABEL;

export default async function VendorProducts({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string }>;
}) {
  const s = await requireVendor();
  const durum = (await searchParams).durum;
  const status = durum && durum in CATALOG_STATUS_LABEL ? (durum as St) : undefined;
  const rows = await db().catalogProduct.findMany({
    where: { vendorId: s.vendorId, ...(status ? { status } : { status: { not: "ARCHIVED" } }) },
    include: { variants: { select: { wholesaleCents: true, stock: true } } },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });
  return (
    <>
      <h1>Ürünlerim</h1>
      <p>
        <Link className="btn" href="/tedarikci-paneli/urunler/yeni">
          Ürün ekle
        </Link>{" "}
        <Link className="btn btn-o" href="/tedarikci-paneli/toplu-yukle">
          CSV ile yükle
        </Link>
      </p>
      <nav className="inline-form" aria-label="Durum filtresi">
        <Link href="/tedarikci-paneli/urunler" aria-current={!status ? "page" : undefined}>
          Tümü
        </Link>
        {(Object.keys(CATALOG_STATUS_LABEL) as St[]).map((k) => (
          <Link key={k} href={`?durum=${k}`} aria-current={status === k ? "page" : undefined}>
            {CATALOG_STATUS_LABEL[k]}
          </Link>
        ))}
      </nav>
      <table className="tbl">
        <thead>
          <tr>
            <th>Ürün</th>
            <th>Durum</th>
            <th>Varyant</th>
            <th>Toptan (en düşük)</th>
            <th>Toplam stok</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <Link href={`/tedarikci-paneli/urunler/${p.id}`}>{p.title}</Link>
              </td>
              <td>
                <StatusTag status={p.status} />
              </td>
              <td>{p.variants.length}</td>
              <td>
                {p.variants.length
                  ? formatEur(Math.min(...p.variants.map((v) => v.wholesaleCents)), {
                      decimals: true,
                    })
                  : "—"}
              </td>
              <td>{p.variants.reduce((a, v) => a + v.stock, 0)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                Ürün yok.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
