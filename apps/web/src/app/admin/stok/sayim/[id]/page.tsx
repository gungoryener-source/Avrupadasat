import { notFound } from "next/navigation";
import { StocktakeConsole } from "@/components/panel/StocktakeConsole";
import { PageHeader } from "@/components/panel/ui";
import { requireStaff } from "@/server/session";
import { stocktakeState } from "@/server/stocktake";

export const metadata = { title: "Envanter sayımı" };

export default async function StocktakePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff("stock.write");
  const { id } = await params;
  const st = await stocktakeState(s.actor, id);
  if (!st) notFound();
  return (
    <>
      <PageHeader
        title={`Sayım · ${st.tenantName}`}
        crumbs={[
          { href: "/admin/stok", label: "Depo ve stok" },
          { href: "/admin/stok/sayim", label: "Envanter sayımı" },
        ]}
        desc={`${st.scope ? `Raf ${st.scope}…` : "Tüm stok"} · Önce raf etiketini, sonra raftaki ürünleri okutun.`}
      />
      <StocktakeConsole initial={st} />
    </>
  );
}
