"use client";
import { useRef, useState } from "react";
import { pickPackAction } from "@/app/admin/pick-actions";
import type { PickState } from "@/server/fulfillment";

/**
 * Okutarak toplama: raf sırasıyla ürünler; her okutma ilgili satırı +1 yapar. Yanlış ürün veya
 * fazla adet uyarılır. Hepsi toplanınca "Paketlendi" ile sipariş paketleme aşamasına geçer.
 * Sayım bu cihazda tutulur (tek siparişi tek kişi toplar).
 */
export function PickConsole({ state }: { state: PickState }) {
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const scan = (raw: string) => {
    const code = raw.trim().toUpperCase();
    const line = state.lines.find((l) => l.codes.includes(code));
    if (!line)
      return setMsg({ tone: "err", text: `${raw}: bu siparişte yok. Ürünü rafa geri koyun.` });
    const n = (picked[line.sku] ?? 0) + 1;
    if (n > line.qty)
      return setMsg({ tone: "err", text: `${line.sku}: fazla. Siparişte ${line.qty} adet var.` });
    setPicked((p) => ({ ...p, [line.sku]: n }));
    setMsg({ tone: "ok", text: `${line.sku}: ${n} / ${line.qty}` });
  };
  const done = state.lines.every((l) => (picked[l.sku] ?? 0) === l.qty);
  return (
    <div className="grid rc">
      <form
        className="card form rc-scan"
        onSubmit={(e) => {
          e.preventDefault();
          const v = input.current?.value ?? "";
          if (input.current) input.current.value = "";
          if (v.trim()) scan(v);
          input.current?.focus();
        }}
      >
        <div className="field">
          <label htmlFor="pk-code">Ürün etiketini veya EAN&apos;ı okutun</label>
          <input id="pk-code" ref={input} autoFocus autoComplete="off" placeholder="Okutun" />
        </div>
        {msg && (
          <p
            className={msg.tone === "ok" ? "alert-ok" : "alert-err"}
            role="status"
            aria-live="polite"
          >
            {msg.text}
          </p>
        )}
        {state.warnings.map((w) => (
          <p key={w} className="alert-warn">
            {w}
          </p>
        ))}
      </form>
      <div className="card">
        <table className="tbl tbl-stack">
          <thead>
            <tr>
              <th>Raf</th>
              <th>Ürün</th>
              <th>Parti önerisi</th>
              <th className="num">Toplanan</th>
            </tr>
          </thead>
          <tbody>
            {state.lines.map((l) => {
              const n = picked[l.sku] ?? 0;
              return (
                <tr key={l.sku} className={n === l.qty ? "rc-done" : ""}>
                  <td data-l="Raf" className="mono">
                    {l.location ?? "—"}
                  </td>
                  <td>
                    <b className="mono">{l.sku}</b>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {l.name}
                    </div>
                  </td>
                  <td data-l="Parti önerisi" style={{ fontSize: 12 }}>
                    {l.lotHint ?? "—"}
                  </td>
                  <td data-l="Toplanan" className="num">
                    <b>{n}</b> / {l.qty}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <form action={pickPackAction} className="row-actions" style={{ marginTop: 10 }}>
          <input type="hidden" name="orderId" value={state.id} />
          <input type="hidden" name="tenantId" value={state.tenantId} />
          {state.status === "ALLOCATED" ? (
            <button className="btn" disabled={!done}>
              {done ? "Toplama tamam: Paketlendi" : "Tüm ürünleri okutun"}
            </button>
          ) : (
            <span className="muted">Bu sipariş zaten paketlendi.</span>
          )}
        </form>
      </div>
    </div>
  );
}
