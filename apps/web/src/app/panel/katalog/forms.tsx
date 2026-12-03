"use client";
import { startTransition, useActionState, useMemo, useState } from "react";
import { CHANNEL_FEE_PCT, parseEuro, sellPriceCents, unitProfit } from "@avrupadasat/core/catalog";
import { addToStoreAction, type AddState } from "./actions";

const eur = (c: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(c / 100);

type V = {
  id: string;
  label: string;
  wholesaleCents: number;
  rrpCents: number;
  stock: number;
  linked: boolean;
};

/**
 * Mağazama ekle + kâr hesaplayıcı: marj kuralı değiştikçe her varyantın satış fiyatı ve
 * seçili kanal komisyonu/gönderim maliyetiyle tahmini birim kârı anında görünür.
 */
export function AddToStore({ productId, variants }: { productId: string; variants: V[] }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addToStoreAction, undefined);
  const [pct, setPct] = useState("60");
  const [fixed, setFixed] = useState("");
  const [round99, setRound99] = useState(true);
  const [channel, setChannel] = useState<keyof typeof CHANNEL_FEE_PCT>("AMAZON");
  const [ship, setShip] = useState("0");
  const rule = useMemo(
    () => ({
      markupPct: pct.trim() === "" ? null : Number.parseInt(pct, 10) || 0,
      markupFixedCents: fixed.trim() === "" ? null : (parseEuro(fixed) ?? 0),
      round99,
    }),
    [pct, fixed, round99],
  );
  const shipCents = parseEuro(ship) ?? 0;
  return (
    <form
      className="form"
      id="magazama-ekle"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="productId" value={productId} />
      {state?.ok && (
        <p className="alert-ok" role="status">
          {state.ok}
        </p>
      )}
      {state?.error && <p className="alert-err">{state.error}</p>}
      <div className="g3">
        <div className="field">
          <label htmlFor="k-pct">Marj (% , toptan üzerine)</label>
          <input
            id="k-pct"
            name="markupPct"
            type="number"
            min={0}
            max={500}
            value={pct}
            onChange={(e) => setPct(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="k-fixed">Sabit marj (€, net)</label>
          <input
            id="k-fixed"
            name="markupFixed"
            inputMode="decimal"
            value={fixed}
            onChange={(e) => setFixed(e.target.value)}
            placeholder="0,00"
          />
        </div>
        <label className="check" style={{ alignSelf: "end" }}>
          <input
            type="checkbox"
            name="round99"
            checked={round99}
            onChange={(e) => setRound99(e.target.checked)}
          />
          <span>Fiyatı ,99 ile bitir</span>
        </label>
      </div>
      <div className="g3">
        <div className="field">
          <label htmlFor="k-ch">Kâr hesabı: kanal</label>
          <select
            id="k-ch"
            value={channel}
            onChange={(e) => setChannel(e.target.value as keyof typeof CHANNEL_FEE_PCT)}
          >
            {Object.entries(CHANNEL_FEE_PCT).map(([k, v]) => (
              <option key={k} value={k}>
                {k === "WEBSHOP" ? "Kendi mağazanız" : k === "AMAZON" ? "Amazon" : "eBay"} (~%{v}{" "}
                komisyon)
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="k-ship">Sizin ödediğiniz kargo (€/adet)</label>
          <input
            id="k-ship"
            inputMode="decimal"
            value={ship}
            onChange={(e) => setShip(e.target.value)}
          />
        </div>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th />
            <th>Varyant</th>
            <th>Toptan (net)</th>
            <th>Önerilen</th>
            <th>Sizin fiyatınız</th>
            <th>Tahmini kâr / adet</th>
            <th>Stok</th>
          </tr>
        </thead>
        <tbody>
          {variants.map((v) => {
            const price = sellPriceCents(v.wholesaleCents, rule);
            const p = unitProfit({
              sellGrossCents: price,
              wholesaleCents: v.wholesaleCents,
              feePct: CHANNEL_FEE_PCT[channel],
              shippingCents: shipCents,
            });
            return (
              <tr key={v.id}>
                <td>
                  {v.linked ? (
                    <span className="tag ok">Mağazada</span>
                  ) : (
                    <input
                      type="checkbox"
                      name="variantId"
                      value={v.id}
                      defaultChecked
                      aria-label={`${v.label} seç`}
                    />
                  )}
                </td>
                <td>{v.label}</td>
                <td>{eur(v.wholesaleCents)}</td>
                <td>{eur(v.rrpCents)}</td>
                <td>
                  <b>{eur(price)}</b>
                </td>
                <td>
                  <span className={`tag ${p.profitCents > 0 ? "ok" : "red"}`}>
                    {eur(p.profitCents)} (%{p.marginPct})
                  </span>
                </td>
                <td>{v.stock}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted">
        Tahmin: KDV&apos;siz satış − kanal komisyonu − toptan fiyat − kargo. Komisyonun KDV&apos;si,
        ödeme ücretleri ve iadeler dahil değildir.
      </p>
      {variants.some((v) => !v.linked) && (
        <button type="submit" className="btn" disabled={pending} aria-busy={pending}>
          {pending ? "Ekleniyor…" : "Mağazama ekle"}
        </button>
      )}
    </form>
  );
}
