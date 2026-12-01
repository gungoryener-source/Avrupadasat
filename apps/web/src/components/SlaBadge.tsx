import type { SlaState } from "@avrupadasat/core/sales";

/** Uygunluk raporu 48 saat sayacı rozeti (ekip paneli) */
export function SlaBadge({ state, hoursLeft }: { state: SlaState; hoursLeft: number | null }) {
  if (state === "done" || hoursLeft === null) return null;
  if (state === "late")
    return <span className="tag red">Rapor gecikti ({Math.abs(hoursLeft)} sa)</span>;
  return (
    <span className={`tag ${state === "soon" ? "warn" : ""}`}>Rapor için {hoursLeft} sa kaldı</span>
  );
}
