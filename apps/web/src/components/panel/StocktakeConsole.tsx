"use client";
import { useRef, useState, useTransition } from "react";
import { formatExpiry } from "@avrupadasat/core/lots";
import {
  cancelStocktakeAction,
  completeStocktakeAction,
  countScanAction,
  setCountAction,
  type StocktakeResult,
} from "@/app/admin/stocktake-actions";
import type { CountScanOutcome, StocktakeState } from "@/server/stocktake";

type Choice = Extract<CountScanOutcome, { kind: "choose_lot" }>;

/**
 * Envanter sayımı: önce raf etiketi (RAF…) okutulur, sonra o raftaki ürünler.
 * Her okutma satırın sayılanını artırır (sunucuda; birden çok cihaz aynı sayımı yürütebilir).
 * Aynı rafta birden çok parti varsa hangi partinin okutulduğu seçilir.
 */
export function StocktakeConsole({ initial }: { initial: StocktakeState }) {
  const [state, setState] = useState(initial);
  const [shelf, setShelf] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [choice, setChoice] = useState<{ c: Choice; code: string } | null>(null);
  const [zero, setZero] = useState(false);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const apply = (r: StocktakeResult) => {
    if (r.state) setState(r.state);
    if (r.error) setMsg({ tone: "err", text: r.error });
    if (r.done) setMsg({ tone: "ok", text: r.done });
  };
  const handle = (r: StocktakeResult, code: string) => {
    apply(r);
    const s = r.scan;
    if (!s) return;
    if (s.ok && s.kind === "shelf") {
      setShelf(s.location);
      setMsg({ tone: "ok", text: `Raf ${s.location}: bu raftaki ürünleri okutun` });
    } else if (s.ok) {
      setMsg({ tone: "ok", text: `${s.sku}: +${s.added}` });
      setQty(1);
      setChoice(null);
    } else if (s.kind === "choose_lot") {
      setChoice({ c: s, code });
      setMsg({ tone: "err", text: s.error });
    } else setMsg({ tone: "err", text: s.error });
    input.current?.focus();
  };
  const scan = (code: string, lineId?: string) =>
    start(async () => handle(await countScanAction(state.id, code, shelf, qty, lineId), code));

  const lines = state.lines;
  const countedN = lines.filter((l) => l.counted !== null).length;
  const diffs = lines.filter((l) => l.counted !== null && l.counted !== l.expected);
  const shown = (onlyDiff ? diffs : lines).filter(
    (l) => !shelf || onlyDiff || l.location === shelf,
  );
  const open = state.status === "OPEN";

  return (
    <div className="grid rc">
      <div className="grid" style={{ alignContent: "start" }}>
        {open ? (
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
            <p style={{ margin: 0 }}>
              Raf: <b className="mono">{shelf ?? "seçilmedi"}</b>{" "}
              {shelf && (
                <button type="button" className="linklike" onClick={() => setShelf(null)}>
                  Rafı bırak
                </button>
              )}
            </p>
            <div className="field">
              <label htmlFor="st-code">Raf etiketi veya ürün etiketi okutun</label>
              <input
                id="st-code"
                ref={input}
                autoFocus
                autoComplete="off"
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
                  max={10000}
                  value={qty}
                  onChange={(e) =>
                    setQty(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))
                  }
                  style={{ width: 90 }}
                />
              </label>
              <button className="btn" disabled={pending}>
                {pending ? "…" : "Say"}
              </button>
            </div>
            {choice && (
              <div role="group" aria-label="Parti seçimi" className="row-actions">
                {choice.c.options.map((o) => (
                  <button
                    key={o.lineId}
                    type="button"
                    className="btn btn-o btn-sm"
                    onClick={() => scan(choice.code, o.lineId)}
                  >
                    {o.lotNo ?? "partisiz"}
                    {o.expiresAt ? ` · SKT ${formatExpiry(new Date(o.expiresAt))}` : ""}
                  </button>
                ))}
              </div>
            )}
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
              Sayılan satır {countedN} / {lines.length} · Farklı {diffs.length}
            </p>
          </form>
        ) : (
          <p className={state.status === "DONE" ? "alert-ok" : "alert-warn"} role="status">
            {msg?.text ??
              (state.status === "DONE"
                ? "Sayım tamamlandı; stoğa işlendi."
                : "Sayım iptal edildi.")}
          </p>
        )}
      </div>
      <div className="card">
        <label className="chk" style={{ display: "block", marginBottom: 8 }}>
          <input
            type="checkbox"
            checked={onlyDiff}
            onChange={(e) => setOnlyDiff(e.target.checked)}
          />{" "}
          Yalnız farkları göster
        </label>
        <div className="tw" style={{ border: 0 }}>
          <table className="tbl tbl-stack">
            <thead>
              <tr>
                <th>Raf</th>
                <th>Ürün</th>
                <th>Parti / SKT</th>
                <th className="num">Beklenen</th>
                <th className="num">Sayılan</th>
                <th className="num">Fark</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => {
                const d = l.counted === null ? null : l.counted - l.expected;
                return (
                  <tr key={l.id} className={d === 0 ? "rc-done" : ""}>
                    <td data-l="Raf" className="mono">
                      {l.location ?? "—"}
                    </td>
                    <td>
                      <b className="mono">{l.sku}</b>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {l.name}
                      </div>
                    </td>
                    <td data-l="Parti / SKT" style={{ fontSize: 13 }}>
                      <span className="mono">{l.lotNo ?? "—"}</span>
                      {l.expiresAt && <> · {formatExpiry(new Date(l.expiresAt))}</>}
                    </td>
                    <td data-l="Beklenen" className="num">
                      {l.expected}
                    </td>
                    <td data-l="Sayılan" className="num">
                      {open ? (
                        <input
                          key={`c${l.counted ?? ""}`}
                          type="number"
                          min={0}
                          defaultValue={l.counted ?? ""}
                          placeholder="—"
                          aria-label={`${l.sku} ${l.lotNo ?? ""} sayılan`}
                          style={{ width: 80 }}
                          onBlur={(e) => {
                            const raw = e.target.value.trim();
                            const v = raw === "" ? null : Number(raw);
                            if (v !== l.counted)
                              start(async () => apply(await setCountAction(state.id, l.id, v)));
                          }}
                        />
                      ) : (
                        (l.counted ?? "—")
                      )}
                    </td>
                    <td data-l="Fark" className="num">
                      {d === null ? (
                        <span className="muted">sayılmadı</span>
                      ) : d === 0 ? (
                        "0"
                      ) : (
                        <span className={d < 0 ? "tag red" : "tag warn"}>
                          {d > 0 ? `+${d}` : d}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {open && (
          <>
            {countedN < lines.length && (
              <label className="chk" style={{ display: "block", margin: "10px 0" }}>
                <input type="checkbox" checked={zero} onChange={(e) => setZero(e.target.checked)} />{" "}
                Sayılmayan {lines.length - countedN} satırı 0 kabul et (rafta yok)
              </label>
            )}
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button
                className="btn"
                disabled={pending}
                onClick={() =>
                  start(async () => apply(await completeStocktakeAction(state.id, zero)))
                }
              >
                Sayımı tamamla (farkları stoğa işle)
              </button>
              <button
                className="btn btn-o"
                disabled={pending}
                onClick={() => start(async () => apply(await cancelStocktakeAction(state.id)))}
              >
                Sayımı iptal et
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
