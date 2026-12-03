import { CATALOG_STATUS_LABEL, publishProblems } from "@avrupadasat/core/catalog";
import { formatEur } from "@avrupadasat/core/pricing";
import {
  removeCatalogImageAction,
  saveProductAction,
  submitProductAction,
  uploadCatalogImageAction,
} from "@/app/catalog-actions";
import { ProductForm } from "@/components/catalog/ProductForm";
import { Submit } from "@/components/Submit";
import { imagesOf, MAX_CATALOG_IMAGES, type ownedProduct } from "@/server/catalog";
import { toFormValues } from "@/server/catalog-form";

type P = NonNullable<Awaited<ReturnType<typeof ownedProduct>>>;

const TAG: Record<string, string> = {
  DRAFT: "",
  PENDING: "warn",
  APPROVED: "ok",
  REJECTED: "red",
  ARCHIVED: "",
};

export function StatusTag({ status }: { status: keyof typeof CATALOG_STATUS_LABEL }) {
  return <span className={`tag ${TAG[status]}`}>{CATALOG_STATUS_LABEL[status]}</span>;
}

/** Ürün düzenleme ekranı (tedarikçi ve ekip): görseller, durum, onaya gönderme, form */
export function ProductEditor({
  p,
  mode,
  msg,
}: {
  p: P;
  mode: "vendor" | "staff";
  msg: { ok?: string; hata?: string };
}) {
  const imgs = imagesOf(p);
  const problems = publishProblems(p);
  const canSubmit = mode === "vendor" && (p.status === "DRAFT" || p.status === "REJECTED");
  return (
    <>
      <h1>
        {p.title} <StatusTag status={p.status} />
      </h1>
      {msg.ok && <p className="alert-ok">{msg.ok}</p>}
      {msg.hata && <p className="alert-err">{msg.hata}</p>}
      {p.status === "REJECTED" && p.reviewNote && (
        <p className="alert-err">
          <b>Ekip notu:</b> {p.reviewNote}
        </p>
      )}
      {problems.length > 0 && (
        <p className="alert-info">
          Eksikler: {problems.join(" · ")}. Görsel onay için zorunludur; diğerleri pazaryerlerinde
          listeleme için gereklidir.
        </p>
      )}
      <section className="card">
        <h2>
          Görseller ({imgs.length}/{MAX_CATALOG_IMAGES})
        </h2>
        <div className="thumbs">
          {imgs.map((_, i) => (
            <figure key={i}>
              {/* eslint-disable-next-line @next/next/no-img-element -- korumalı rota, boyut sabit */}
              <img src={`/api/katalog-gorsel/${p.id}/${i}`} alt={`${p.title} görsel ${i + 1}`} />
              <form action={removeCatalogImageAction}>
                <input type="hidden" name="productId" value={p.id} />
                <input type="hidden" name="index" value={i} />
                <button type="submit" className="btn btn-o btn-sm">
                  Kaldır
                </button>
              </form>
            </figure>
          ))}
        </div>
        {imgs.length < MAX_CATALOG_IMAGES && (
          <form action={uploadCatalogImageAction} className="inline-form" style={{ marginTop: 12 }}>
            <input type="hidden" name="productId" value={p.id} />
            <div className="field">
              <label htmlFor="img">
                Görsel ekle (PNG/JPG, en çok 3 MB; beyaz arka plan önerilir)
              </label>
              <input id="img" name="image" type="file" accept="image/png,image/jpeg" required />
            </div>
            <Submit>Yükle</Submit>
          </form>
        )}
      </section>
      {canSubmit && (
        <form action={submitProductAction} className="card">
          <input type="hidden" name="productId" value={p.id} />
          <p>Ürün hazırsa ekip onayına gönderin. Onaylanınca katalogda yayına girer.</p>
          <Submit>Onaya gönder</Submit>
        </form>
      )}
      <section className="card">
        <h2>Ürün bilgileri</h2>
        <p className="muted">
          {p.variants.length} varyant · toptan{" "}
          {formatEur(Math.min(...p.variants.map((v) => v.wholesaleCents)), { decimals: true })}
          ’dan
        </p>
        <ProductForm
          action={saveProductAction}
          initial={toFormValues(p)}
          hidden={{ productId: p.id, vendorId: p.vendorId }}
          note={
            mode === "vendor" && p.status === "APPROVED"
              ? "Fiyat ve stok değişiklikleri hemen geçerli olur. Başlık, açıklama, kategori, GPSR veya varyant listesi değişirse ürün yeniden onaya düşer."
              : undefined
          }
        />
      </section>
    </>
  );
}
