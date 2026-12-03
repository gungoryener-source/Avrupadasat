import Link from "next/link";
import { notFound } from "next/navigation";
import { VENDOR_STATUS_LABEL } from "@avrupadasat/core/catalog";
import { setVendorStatusAction } from "@/app/catalog-actions";
import { fmtDate } from "@/components/AppShell";
import { StatusTag } from "@/components/catalog/ProductEditor";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Tedarikçi" };

export default async function VendorDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  await requireStaff("vendor.manage");
  const v = await db().vendor.findUnique({
    where: { id: (await params).id },
    include: {
      warehouse: { select: { id: true } },
      members: {
        include: {
          user: {
            select: { name: true, email: true, passwordHash: true, twoFactorEnabledAt: true },
          },
        },
      },
      products: {
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: { _count: { select: { variants: true } } },
      },
    },
  });
  if (!v) notFound();
  const ok = (await searchParams).ok;
  const actions: {
    status: "APPROVED" | "SUSPENDED" | "REJECTED";
    label: string;
    danger?: boolean;
  }[] = [];
  if (v.status !== "APPROVED")
    actions.push({ status: "APPROVED", label: "Onayla ve davet gönder" });
  if (v.status === "APPROVED")
    actions.push({ status: "SUSPENDED", label: "Askıya al", danger: true });
  if (v.status === "APPLIED") actions.push({ status: "REJECTED", label: "Reddet", danger: true });
  return (
    <>
      <p>
        <Link href="/admin/tedarikciler">← Tedarikçiler</Link>
      </p>
      <h1>
        {v.name} <span className="tag">{VENDOR_STATUS_LABEL[v.status]}</span>
      </h1>
      {ok && <p className="alert-ok">{ok.slice(0, 200)}</p>}
      <div className="g2">
        <section className="card">
          <h2>Başvuru</h2>
          <dl className="kv">
            <dt>Ticaret unvanı</dt>
            <dd>{v.legalName}</dd>
            <dt>Vergi no</dt>
            <dd>{v.taxId ?? "—"}</dd>
            <dt>Şehir</dt>
            <dd>
              {v.city}, {v.country}
            </dd>
            <dt>E-posta / telefon</dt>
            <dd>
              {v.email} · {v.phone}
            </dd>
            <dt>Web</dt>
            <dd>
              {v.website ? (
                <a href={v.website} target="_blank" rel="noreferrer noopener">
                  {v.website}
                </a>
              ) : (
                "—"
              )}
            </dd>
            <dt>Ürün gamı</dt>
            <dd style={{ whiteSpace: "pre-wrap" }}>{v.description ?? "—"}</dd>
            <dt>Şartlar kabulü</dt>
            <dd>{fmtDate(v.termsAcceptedAt, true)}</dd>
            <dt>Başvuru</dt>
            <dd>{fmtDate(v.createdAt, true)}</dd>
          </dl>
          <p>
            Almanya deposu:{" "}
            {v.warehouse ? (
              <Link href={`/admin/musteriler/${v.warehouse.id}`}>
                depo hesabı (stok, sevkiyat, AB sorumlu kişi)
              </Link>
            ) : (
              "açılmadı"
            )}
          </p>
          <h3>Kullanıcılar</h3>
          <ul>
            {v.members.map((m) => (
              <li key={m.id}>
                {m.user.name} ({m.user.email}) —{" "}
                {m.user.passwordHash ? "hesap açık" : "davet bekliyor"}
                {m.user.twoFactorEnabledAt ? ", 2FA açık" : ""}
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Karar</h2>
          {v.reviewNote && (
            <p className="muted">
              Son not: <i>{v.reviewNote}</i>
            </p>
          )}
          <p className="muted">
            Kontrol: vergi levhası / ticaret sicili, üretim veya yetkili satıcı olduğu, AB&apos;ye
            ürün güvenliği belgeleri sunabilmesi. TODO(verify): tedarikçi doğrulama belgeleri
            listesi hukuk ile netleşecek.
          </p>
          {actions.map((a) => (
            <form
              key={a.status}
              action={setVendorStatusAction}
              className="form"
              style={{ marginBottom: 12 }}
            >
              <input type="hidden" name="vendorId" value={v.id} />
              <input type="hidden" name="status" value={a.status} />
              {a.danger && (
                <div className="field">
                  <label htmlFor={`note-${a.status}`}>Gerekçe (tedarikçiye e-postayla gider)</label>
                  <input id={`note-${a.status}`} name="note" required maxLength={500} />
                </div>
              )}
              <Submit className={a.danger ? "btn btn-danger" : undefined}>{a.label}</Submit>
            </form>
          ))}
        </section>
      </div>
      <section className="card">
        <h2>Ürünler</h2>
        <p>
          <Link className="btn btn-o btn-sm" href={`/admin/katalog/yeni?tedarikci=${v.id}`}>
            Bu tedarikçi adına ürün ekle
          </Link>
        </p>
        <table className="tbl">
          <tbody>
            {v.products.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/admin/katalog/${p.id}`}>{p.title}</Link>
                </td>
                <td>
                  <StatusTag status={p.status} />
                </td>
                <td>{p._count.variants} varyant</td>
              </tr>
            ))}
            {v.products.length === 0 && (
              <tr>
                <td className="muted">Ürün yok.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
