import Link from "next/link";
import { CATALOG_STATUS_LABEL } from "@avrupadasat/core/catalog";
import { fmtDate } from "@/components/AppShell";
import { StatusTag } from "@/components/catalog/ProductEditor";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Dropship kataloğu" };

type St = keyof typeof CATALOG_STATUS_LABEL;

export default async function CatalogAdmin({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string; q?: string }>;
}) {
  await requireStaff("vendor.manage");
  const sp = await searchParams;
  // Varsayılan görünüm: onay kuyruğu
  const status: St | undefined =
    sp.durum === "hepsi"
      ? undefined
      : sp.durum && sp.durum in CATALOG_STATUS_LABEL
        ? (sp.durum as St)
        : "PENDING";
  const q = sp.q?.trim().slice(0, 80);
  const rows = await db().catalogProduct.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { variants: { some: { vendorSku: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : {}),
    },
    include: { vendor: { select: { name: true } }, _count: { select: { variants: true } } },
    orderBy: status === "PENDING" ? { submittedAt: "asc" } : { updatedAt: "desc" },
    take: 300,
  });
  return (
    <>
      <h1>Dropship kataloğu</h1>
      <p>
        <Link className="btn btn-o btn-sm" href="/admin/katalog/yeni">
          Ürün ekle
        </Link>{" "}
        <Link className="btn btn-o btn-sm" href="/admin/katalog/toplu-yukle">
          CSV ile yükle
        </Link>{" "}
        <Link className="btn btn-o btn-sm" href="/admin/katalog/mutabakat">
          Aylık mutabakat
        </Link>
      </p>
      <form className="inline-form" role="search">
        <input type="hidden" name="durum" value={status ?? "hepsi"} />
        <div className="field">
          <label htmlFor="kq">Ara (ürün adı, SKU)</label>
          <input id="kq" name="q" defaultValue={q} />
        </div>
        <button className="btn btn-o btn-sm" type="submit">
          Ara
        </button>
      </form>
      <nav className="inline-form" aria-label="Durum filtresi">
        {(Object.keys(CATALOG_STATUS_LABEL) as St[]).map((k) => (
          <Link key={k} href={`?durum=${k}`} aria-current={status === k ? "page" : undefined}>
            {CATALOG_STATUS_LABEL[k]}
          </Link>
        ))}
        <Link href="?durum=hepsi" aria-current={!status ? "page" : undefined}>
          Tümü
        </Link>
      </nav>
      <table className="tbl">
        <thead>
          <tr>
            <th>Ürün</th>
            <th>Tedarikçi</th>
            <th>Durum</th>
            <th>Varyant</th>
            <th>Gönderildi</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <Link href={`/admin/katalog/${p.id}`}>{p.title}</Link>
              </td>
              <td>
                <Link href={`/admin/tedarikciler/${p.vendorId}`}>{p.vendor.name}</Link>
              </td>
              <td>
                <StatusTag status={p.status} />
              </td>
              <td>{p._count.variants}</td>
              <td>{fmtDate(p.submittedAt)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                {status === "PENDING" ? "Onay bekleyen ürün yok." : "Ürün yok."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
