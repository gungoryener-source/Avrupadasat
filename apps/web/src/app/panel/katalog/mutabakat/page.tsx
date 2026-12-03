import { formatEur } from "@avrupadasat/core/pricing";
import { ReconView } from "@/components/catalog/ReconView";
import { reconciliation } from "@/server/catalog-seller";
import { requireClient } from "@/server/session";

export const metadata = { title: "Dropship mutabakatı" };

export default async function SellerRecon({
  searchParams,
}: {
  searchParams: Promise<{ ay?: string }>;
}) {
  const s = await requireClient();
  const ym = (await searchParams).ay ?? new Date().toISOString().slice(0, 7);
  const rows = await reconciliation(ym, { tenantId: s.actor.tenantId });
  return (
    <ReconView
      title="Dropship mutabakatı"
      intro={`Ay içinde tedarikçilerin kargoladığı katalog siparişleri. Tutarlar toptan fiyattır ve tedarikçiye doğrudan ödenir; platform ödeme aracılığı yapmaz. Toplam: ${formatEur(
        rows.reduce((a, r) => a + r.valueCents, 0),
        { decimals: true },
      )}`}
      ym={ym}
      rows={rows}
      show="vendor"
      csvHref={`/api/mutabakat?ay=${ym}`}
    />
  );
}
