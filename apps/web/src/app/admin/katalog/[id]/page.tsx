import Link from "next/link";
import { notFound } from "next/navigation";
import {
  generateCatalogContentAction,
  reviewProductAction,
  saveCatalogContentAction,
} from "@/app/catalog-actions";
import { ProductEditor } from "@/components/catalog/ProductEditor";
import { Submit } from "@/components/Submit";
import { ownedProduct } from "@/server/catalog";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Katalog ürünü" };

export default async function CatalogAdminProduct({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; hata?: string }>;
}) {
  const s = await requireStaff("vendor.manage");
  const p = await ownedProduct({ kind: "staff", userId: s.actor.userId }, (await params).id);
  if (!p) notFound();
  const q = await searchParams;
  return (
    <>
      <p>
        <Link href="/admin/katalog">← Katalog</Link> · Tedarikçi:{" "}
        <Link href={`/admin/tedarikciler/${p.vendorId}`}>{p.vendor.name}</Link>
      </p>
      <section className="card">
        <h2>İnceleme</h2>
        <p className="muted">
          Kontrol: görseller gerçek ürün mü, açıklamada yasaklı/yanıltıcı iddia var mı (ör. &quot;CE
          onaylı&quot; belge olmadan), GPSR üretici bilgisi tam mı, kategori doğru mu.
        </p>
        <div className="inline-form">
          {p.status !== "APPROVED" && (
            <form action={reviewProductAction}>
              <input type="hidden" name="productId" value={p.id} />
              <input type="hidden" name="decision" value="APPROVE" />
              <Submit>Onayla ve yayına al</Submit>
            </form>
          )}
          <form action={reviewProductAction} className="inline-form">
            <input type="hidden" name="productId" value={p.id} />
            <input type="hidden" name="decision" value="REJECT" />
            <div className="field">
              <label htmlFor="rnote">Düzeltme notu</label>
              <input id="rnote" name="note" required maxLength={1000} size={40} />
            </div>
            <Submit className="btn btn-o">Düzeltme iste</Submit>
          </form>
          {p.status !== "ARCHIVED" && (
            <form action={reviewProductAction}>
              <input type="hidden" name="productId" value={p.id} />
              <input type="hidden" name="decision" value="ARCHIVE" />
              <Submit className="btn btn-danger">Arşivle</Submit>
            </form>
          )}
        </div>
      </section>
      <ProductEditor
        p={p}
        mode="staff"
        msg={{ ok: q.ok?.slice(0, 200), hata: q.hata?.slice(0, 200) }}
      />
    </>
  );
}
