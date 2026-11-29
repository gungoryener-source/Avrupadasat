"use client";
import { useRef, useState, useTransition } from "react";
import {
  completeReceiveAction,
  scanReceiveAction,
  setLineCountAction,
  setLineLocationAction,
  setLineLotAction,
  type ConsoleResult,
} from "@/app/admin/receiving-actions";
import type { ReceivingState } from "@/server/receiving";

/**
 * Okutarak mal kabul: el tipi okuyucu klavye gibi yazar ve Enter gönderir.
 * Her okutma sevkiyat satırına sayılır (sunucuda taslak; sayfa yenilense de kaybolmaz).
 * Raf: satırdaki alana raf etiketi (RAF…) okutulur veya yazılır. Tamamlarken raf zorunlu.
 * Parti/SKT: ASN'de bildirildiyse dolu gelir; gıda/kozmetikte zorunlu (boşsa sarı).
 */
export function ReceiveConsole({ initial }: { initial: ReceivingState }) {
  const [state, setState] = useState(initial);
  const [qty, setQty] = useState(1);
  const [damaged, setDamaged] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [acceptDiff, setAcceptDiff] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const apply = (r: ConsoleResult) => {
    if (r.state) setState(r.state);
    if (r.error) setMsg({ tone: "err", text: r.error });
  };
  const beep = (ok: boolean) => {
    try {
      const ctx = new AudioContext();
      const o = ctx.createOscillator();
      o.frequency.value = ok ? 880 : 220;
      o.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + (ok ? 0.08 : 0.25));
    } catch {
      // ses yok
    }
  };

  const scan = (code: string) =>
    start(async () => {
      const r = await scanReceiveAction(state.shipmentId, code, qty, damaged);
      apply(r);
      if (r.scan?.ok) {
        setMsg({
          tone: "ok",
          text: `${r.scan.sku} · ${r.scan.name}: +${r.scan.added}${r.scan.damaged ? " (hasarlı)" : ""}`,
        });
        beep(true);
        setQty(1);
        setDamaged(false);
      } else if (r.scan) {
        setMsg({ tone: "err", text: r.scan.error });
        beep(false);
      }
      input.current?.focus();
    });

  const declared = state.lines.reduce((a, l) => a + l.quantity, 0);
  const counted = state.lines.reduce((a, l) => a + l.counted, 0);
  const diffLines = state.lines.filter((l) => l.counted !== l.quantity || l.damaged > 0);

  if (state.received)
    return (
      <p className="alert-ok" role="status">
        Mal kabulü tamamlandı; stoğa işlendi.
      </p>
    );

  return (
    <div className="grid rc">
      <form
        className="card form rc-scan"
        onSubmit={(e) => {
          e.preventDefault();
          const v = input.current?.value.trim() ?? "";
          if (!v) return;
          if (input.current) input.current.value = "";
          scan(v);
        }}
      >
        <div className="field">
          <label htmlFor="rc-code">Ürün etiketi, EAN veya SKU okutun</label>
          <input
            id="rc-code"
            ref={input}
            autoFocus
            autoComplete="off"
            inputMode="text"
            placeholder="Okutun veya yazıp Enter"
          />
        </div>
        <div className="row-actions">
          <label className="field" style={{ margin: 0 }}>
            <span className="muted" style={{ fontSize: 13 }}>
              Adet
            </span>
            <input
              type="number"
              min={1}
              max={1000}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
              style={{ width: 90 }}
            />
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={damaged}
              onChange={(e) => setDamaged(e.target.checked)}
            />{" "}
            Hasarlı
          </label>
          <button className="btn" disabled={pending}>
            {pending ? "…" : "Say"}
          </button>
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
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          Sayılan {counted} / bildirilen {declared}
        </p>
      </form>

      <div className="card">
        <div className="tw" style={{ border: 0 }}>
          <table className="tbl tbl-stack">
            <thead>
              <tr>
                <th>Ürün</th>
                <th>Bildirilen</th>
                <th>Sayılan</th>
                <th>Hasarlı</th>
                <th>Raf</th>
                <th>Parti / SKT</th>
              </tr>
            </thead>
            <tbody>
              {state.lines.map((l) => {
                const diff = l.counted - l.quantity;
                return (
                  <tr key={l.id} className={l.counted > 0 && diff === 0 ? "rc-done" : ""}>
                    <td>
                      <b className="mono">{l.sku}</b>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {l.name}
                      </div>
                    </td>
                    <td data-l="Bildirilen">{l.quantity}</td>
                    <td data-l="Sayılan">
                      <input
                        key={`c${l.counted}`}
                        type="number"
                        min={0}
                        defaultValue={l.counted}
                        aria-label={`${l.sku} sayılan`}
                        style={{ width: 80 }}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v !== l.counted)
                            start(async () =>
                              apply(await setLineCountAction(state.shipmentId, l.id, v, l.damaged)),
                            );
                        }}
                      />{" "}
                      {l.counted > 0 && diff !== 0 && (
                        <span className={diff < 0 ? "tag red" : "tag warn"}>
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      )}
                    </td>
                    <td data-l="Hasarlı">
                      <input
                        key={`d${l.damaged}`}
                        type="number"
                        min={0}
                        defaultValue={l.damaged}
                        aria-label={`${l.sku} hasarlı`}
                        style={{ width: 70 }}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v !== l.damaged)
                            start(async () =>
                              apply(await setLineCountAction(state.shipmentId, l.id, l.counted, v)),
                            );
                        }}
                      />
                    </td>
                    <td data-l="Raf">
                      <input
                        key={`l${l.location ?? ""}`}
                        defaultValue={l.location ?? ""}
                        placeholder="Raf okutun"
                        aria-label={`${l.sku} raf`}
                        style={{ width: 120 }}
                        className={!l.location && l.counted > l.damaged ? "rc-need" : ""}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v && v !== l.location)
                            start(async () =>
                              apply(await setLineLocationAction(state.shipmentId, l.sku, v)),
                            );
                        }}
                      />
                    </td>
                    <td data-l="Parti / SKT">
                      <input
                        key={`n${l.lotNo ?? ""}`}
                        defaultValue={l.lotNo ?? ""}
                        placeholder="Parti no"
                        maxLength={40}
                        aria-label={`${l.sku} parti no`}
                        style={{ width: 110 }}
                        className={
                          l.lotRequired && !l.lotNo && l.counted > l.damaged ? "rc-need" : ""
                        }
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v !== (l.lotNo ?? ""))
                            start(async () =>
                              apply(
                                await setLineLotAction(
                                  state.shipmentId,
                                  l.id,
                                  v,
                                  l.expiresAt ?? "",
                                ),
                              ),
                            );
                        }}
                      />{" "}
                      <input
                        key={`e${l.expiresAt ?? ""}`}
                        type="date"
                        defaultValue={l.expiresAt ?? ""}
                        aria-label={`${l.sku} SKT`}
                        className={
                          l.lotRequired && !l.expiresAt && l.counted > l.damaged ? "rc-need" : ""
                        }
                        onBlur={(e) => {
                          const v = e.target.value;
                          if (v !== (l.expiresAt ?? ""))
                            start(async () =>
                              apply(
                                await setLineLotAction(state.shipmentId, l.id, l.lotNo ?? "", v),
                              ),
                            );
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {diffLines.length > 0 && counted > 0 && (
          <label className="chk" style={{ display: "block", margin: "10px 0" }}>
            <input
              type="checkbox"
              checked={acceptDiff}
              onChange={(e) => setAcceptDiff(e.target.checked)}
            />{" "}
            {diffLines.length} satırdaki farkı (eksik/fazla/hasarlı) onaylıyorum; müşteriye fark
            raporu gider
          </label>
        )}
        <button
          className="btn"
          disabled={pending || counted === 0}
          onClick={() =>
            start(async () => {
              const r = await completeReceiveAction(state.shipmentId, acceptDiff);
              apply(r);
              if (r.done) setMsg({ tone: "ok", text: "Mal kabulü tamamlandı; stoğa işlendi." });
            })
          }
        >
          Mal kabulü tamamla (stoğa işle)
        </button>
      </div>
    </div>
  );
}
