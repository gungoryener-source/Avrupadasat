import Link from "next/link";
import { VENDOR_STATUS_LABEL } from "@avrupadasat/core/catalog";
import { fmtDate } from "@/components/AppShell";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Dropship tedarikçileri" };

type St = keyof typeof VENDOR_STATUS_LABEL;
const TAG: Record<St, string> = { APPLIED: "warn", APPROVED: "ok", SUSPENDED: "red", REJECTED: "" };

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string }>;
}) {
  await requireStaff("vendor.manage");
  const durum = (await searchParams).durum;
  const status = durum && durum in VENDOR_STATUS_LABEL ? (durum as St) : undefined;
  const rows = await db().vendor.findMany({
    where: status ? { status } : {},
    include: { _count: { select: { products: { where: { status: "APPROVED" } } } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 500,
  });
  return (
    <>
      <h1>Dropship tedarikçileri</h1>
      <p className="muted">
        Başvurular <code>/tedarikci-ol</code> sayfasından gelir. Onaylanan tedarikçiye hesap açma
        bağlantısı e-postayla gider.
      </p>
      <nav className="inline-form" aria-label="Durum filtresi">
        <Link href="/admin/tedarikciler">Tümü</Link>
        {(Object.keys(VENDOR_STATUS_LABEL) as St[]).map((k) => (
          <Link key={k} href={`?durum=${k}`} aria-current={status === k ? "page" : undefined}>
            {VENDOR_STATUS_LABEL[k]}
          </Link>
        ))}
      </nav>
      <table className="tbl">
        <thead>
          <tr>
            <th>Tedarikçi</th>
            <th>Şehir</th>
            <th>Durum</th>
            <th>Yayındaki ürün</th>
            <th>Başvuru</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.id}>
              <td>
                <Link href={`/admin/tedarikciler/${v.id}`}>{v.name}</Link>
                <br />
                <small className="muted">{v.legalName}</small>
              </td>
              <td>{v.city}</td>
              <td>
                <span className={`tag ${TAG[v.status]}`}>{VENDOR_STATUS_LABEL[v.status]}</span>
              </td>
              <td>{v._count.products}</td>
              <td>{fmtDate(v.createdAt)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                Kayıt yok.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
