import { notFound } from "next/navigation";
import { ProductEditor } from "@/components/catalog/ProductEditor";
import { ownedProduct } from "@/server/catalog";
import { requireVendor } from "@/server/session";

export const metadata = { title: "Ürün" };

export default async function VendorProduct({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; hata?: string }>;
}) {
  const s = await requireVendor();
  const p = await ownedProduct(
    { kind: "vendor", vendorId: s.vendorId, userId: s.userId },
    (await params).id,
  );
  if (!p) notFound();
  const q = await searchParams;
  return (
    <ProductEditor
      p={p}
      mode="vendor"
      msg={{ ok: q.ok?.slice(0, 200), hata: q.hata?.slice(0, 200) }}
    />
  );
}
