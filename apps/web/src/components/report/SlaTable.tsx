import { SLA_TARGETS, type SlaResult } from "@avrupadasat/core/reports";
import { SlaValue } from "./Bars";

/** Servis düzeyi tablosu (ekip ve müşteri raporu aynı görünümü kullanır) */
export function SlaTable({ sla }: { sla: SlaResult }) {
  const T = SLA_TARGETS;
  return (
    <table className="tbl tbl-stack">
      <thead>
        <tr>
          <th>Ölçüt</th>
          <th>Hedef</th>
          <th>Sonuç</th>
          <th className="num">Kayıt</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Mal kabul süresi (varıştan)</td>
          <td data-l="Hedef">≤ {T.receivingBusinessDays} iş günü</td>
          <td data-l="Sonuç">
            <SlaValue
              value={sla.receiving.withinPct}
              unit="% hedefte"
              good={sla.receiving.withinPct == null ? null : sla.receiving.withinPct >= 95}
            />
            {sla.receiving.avgDays != null && (
              <span className="muted">
                {" "}
                · ort. {sla.receiving.avgDays.toLocaleString("tr-TR")} gün
              </span>
            )}
          </td>
          <td data-l="Kayıt" className="num">
            {sla.receiving.count}
          </td>
        </tr>
        <tr>
          <td>Zamanında kargo (14:00 kesimi)</td>
          <td data-l="Hedef">≥ %{T.sameDayShipPct}</td>
          <td data-l="Sonuç">
            <SlaValue
              value={sla.shipping.onTimePct}
              unit="%"
              good={
                sla.shipping.onTimePct == null ? null : sla.shipping.onTimePct >= T.sameDayShipPct
              }
            />
          </td>
          <td data-l="Kayıt" className="num">
            {sla.shipping.count}
          </td>
        </tr>
        <tr>
          <td>İade işleme süresi (depoya ulaştıktan)</td>
          <td data-l="Hedef">≤ {T.returnBusinessDays} iş günü</td>
          <td data-l="Sonuç">
            <SlaValue
              value={sla.returns.withinPct}
              unit="% hedefte"
              good={sla.returns.withinPct == null ? null : sla.returns.withinPct >= 95}
            />
            {sla.returns.avgDays != null && (
              <span className="muted">
                {" "}
                · ort. {sla.returns.avgDays.toLocaleString("tr-TR")} gün
              </span>
            )}
          </td>
          <td data-l="Kayıt" className="num">
            {sla.returns.count}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
