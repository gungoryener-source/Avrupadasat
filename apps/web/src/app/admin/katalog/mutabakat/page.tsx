import { formatEur } from "@avrupadasat/core/pricing";
import { ReconView } from "@/components/catalog/ReconView";
import { reconciliation } from "@/server/catalog-seller";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Dropship mutabakatı" };

export default async function AdminRecon({
  searchParams,
}: {
  searchParams: Promise<{ ay?: string }>;
}) {
  await requireStaff("vendor.manage");
  const ym = (await searchParams).ay ?? new Date().toISOString().slice(0, 7);
  const rows = await reconciliation(ym);
  return (
    <ReconView
      title="Dropship mutabakatı"
      intro={`Tedarikçi × satıcı, kargolanan katalog siparişleri (toptan fiyatla). Platform ödeme aracılığı yapmaz. Toplam: ${formatEur(
        rows.reduce((a, r) => a + r.valueCents, 0),
        { decimals: true },
      )}`}
      ym={ym}
      rows={rows}
      show="both"
      csvHref={`/api/mutabakat?ay=${ym}`}
    />
  );
}
