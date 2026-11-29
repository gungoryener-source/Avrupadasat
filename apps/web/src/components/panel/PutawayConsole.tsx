"use client";
import { useRef, useState, useTransition } from "react";
import { putawayAction } from "@/app/admin/putaway-actions";

/**
 * Raf değişikliği (rafa yerleştirme): 1) ürün etiketini okut 2) raf etiketini (RAF…) okut.
 * Sıra karışırsa (önce raf okutulursa) sistem uyarır.
 */
export function PutawayConsole() {
  const [product, setProduct] = useState("");
  const [log, setLog] = useState<{ ok: boolean; text: string }[]>([]);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const onScan = (v: string) => {
    const isShelf = /^RAF/i.test(v);
    if (!product) {
      if (isShelf) {
        setLog((l) => [{ ok: false, text: "Önce ürün etiketini okutun, sonra rafı." }, ...l]);
        return;
      }
      setProduct(v);
      return;
    }
    start(async () => {
      const r = await putawayAction(product, v);
      setLog((l) =>
        [
          r.ok
            ? {
                ok: true,
                text: `${r.sku} · ${r.name} (${r.tenantName}): ${r.from ?? "rafsız"} → ${r.to}`,
              }
            : { ok: false, text: r.error },
          ...l,
        ].slice(0, 20),
      );
      setProduct("");
      input.current?.focus();
    });
  };

  return (
    <div className="card form" style={{ maxWidth: 640 }}>
      <ol className="pa-steps">
        <li className={product ? "done" : "current"}>Ürün etiketini okutun</li>
        <li className={product ? "current" : ""}>Raf etiketini okutun</li>
      </ol>
      {product && (
        <p className="muted" style={{ margin: 0 }}>
          Ürün: <span className="mono">{product}</span>{" "}
          <button type="button" className="linklike" onClick={() => setProduct("")}>
            vazgeç
          </button>
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = input.current?.value.trim() ?? "";
          if (input.current) input.current.value = "";
          if (v) onScan(v);
        }}
      >
        <label htmlFor="pa-code" className="sr-only">
          Okutun
        </label>
        <input
          id="pa-code"
          ref={input}
          autoFocus
          autoComplete="off"
          placeholder={product ? "Raf etiketi (RAF…) veya raf kodu" : "Ürün etiketi, EAN veya SKU"}
          style={{ fontSize: 18, padding: 12, width: "100%" }}
          disabled={pending}
        />
      </form>
      <ul className="ls" aria-live="polite">
        {log.map((x, i) => (
          <li key={i} className={x.ok ? "" : "muted"}>
            <span className={x.ok ? "tag ok" : "tag red"}>{x.ok ? "Taşındı" : "Hata"}</span>{" "}
            {x.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
