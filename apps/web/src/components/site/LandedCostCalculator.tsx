"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { percentFromDuty } from "@avrupadasat/core/import-check";
import {
  defaultDomesticShippingCents,
  defaultLandedInput,
  defaultParcelShippingCents,
  landedCost,
  LOW_VALUE,
  type LandedInput,
  type Line,
  type SubscriptionChoice,
  type VatRate,
} from "@avrupadasat/core/landed-cost";
import { formatEur, packages } from "@avrupadasat/core/pricing";
import { track } from "@/components/consent";
import type { TaricLookup } from "@/server/taric";

const toCents = (s: string) => Math.round(Number(s.replace(",", ".")) * 100);
const fromCents = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));
const eur = (c: number) => formatEur(c, { decimals: true });

type TariffInfo =
  | { state: "idle" }
  | { state: "busy" }
  | { state: "error"; message: string; suggestions: { code: string; description: string }[] }
  | {
      state: "ok";
      code: string;
      description: string;
      duty: string | null;
      basis: string | null;
      specific: boolean;
      hasDefence: boolean;
      declarable: boolean;
      children: { code: string; description: string }[];
    };

const spaced = (c: string) =>
  `${c.slice(0, 4)} ${c.slice(4, 6)} ${c.slice(6, 8)} ${c.slice(8)}`.trim();

/**
 * Herkese açık hesaplayıcı: GTİP ile gümrük oranı (yerel TARIC), ardından Türkiye'den paketle
 * gönderim ile Almanya deposundan satışı sipariş başına karşılaştırır. Hesap @avrupadasat/core/landed-cost.
 */
export function LandedCostCalculator() {
  const d = defaultLandedInput();
  const [gtip, setGtip] = useState("");
  const [tariff, setTariff] = useState<TariffInfo>({ state: "idle" });
  const [duty, setDuty] = useState("");
  const [value, setValue] = useState(fromCents(d.unitValueCents));
  const [weight, setWeight] = useState("1");
  const [units, setUnits] = useState(String(d.unitsPerOrder));
  const [itemTypes, setItemTypes] = useState(String(d.itemTypesPerOrder));
  const [vat, setVat] = useState<VatRate>(d.vatPct);
  const [orders, setOrders] = useState(String(d.ordersPerMonth));
  const [parcelShip, setParcelShip] = useState<string | null>(null);
  const [clearance, setClearance] = useState("");
  const [perPallet, setPerPallet] = useState(String(d.unitsPerPallet));
  const [palletsShip, setPalletsShip] = useState(String(d.palletsPerShipment));
  const [freight, setFreight] = useState(fromCents(d.palletFreightCents));
  const [broker, setBroker] = useState(fromCents(d.brokerPerShipmentCents));
  const [stockMonths, setStockMonths] = useState(String(d.stockMonths));
  const [domestic, setDomestic] = useState<string | null>(null);
  const [sub, setSub] = useState<SubscriptionChoice>(d.subscription);
  const used = useRef(false);

  const kg = Math.max(0, Number(weight.replace(",", ".")) || 0);
  const parcelShipValue = parcelShip ?? fromCents(defaultParcelShippingCents(kg));
  const domesticValue = domestic ?? fromCents(defaultDomesticShippingCents(kg));

  async function lookup(code: string) {
    setTariff({ state: "busy" });
    try {
      const r = await fetch(`/api/tarife?kod=${encodeURIComponent(code)}`);
      const body = (await r.json()) as TaricLookup;
      if (!body.ok) {
        setTariff({ state: "error", message: body.error, suggestions: body.suggestions ?? [] });
        return;
      }
      const res = body.result;
      const p = percentFromDuty(res.headline?.duty);
      setTariff({
        state: "ok",
        code: res.code,
        description: res.description,
        duty: res.headline?.duty ?? null,
        basis: res.headline?.basis ?? null,
        specific: !!res.headline && p === null,
        hasDefence: res.hasDefence,
        declarable: res.declarable,
        children: res.children,
      });
      if (p !== null && res.declarable) setDuty(String(p));
      track("landed_cost_tariff", { chapter: res.code.slice(0, 2) });
    } catch {
      setTariff({ state: "error", message: "Bağlantı hatası. Tekrar deneyin.", suggestions: [] });
    }
  }

  const pick = (c: string) => {
    setGtip(spaced(c));
    void lookup(c);
  };

  const calc = useMemo(() => {
    const num = (s: string) => Number(s.replace(",", "."));
    const input: LandedInput = {
      unitValueCents: toCents(value),
      unitsPerOrder: Math.floor(num(units)),
      itemTypesPerOrder: Math.floor(num(itemTypes)),
      dutyPct: duty.trim() === "" ? null : num(duty),
      vatPct: vat,
      ordersPerMonth: Math.floor(num(orders)),
      parcelShippingCents: toCents(parcelShipValue),
      parcelClearanceCents: clearance.trim() === "" ? 0 : toCents(clearance),
      unitsPerPallet: Math.floor(num(perPallet)),
      palletsPerShipment: Math.floor(num(palletsShip)),
      palletFreightCents: freight.trim() === "" ? null : toCents(freight),
      brokerPerShipmentCents: broker.trim() === "" ? null : toCents(broker),
      stockMonths: num(stockMonths),
      domesticShippingCents: toCents(domesticValue),
      subscription: sub,
    };
    try {
      return { ok: true as const, r: landedCost(input) };
    } catch (e) {
      return { ok: false as const, error: e instanceof RangeError ? e.message : "Geçersiz değer" };
    }
  }, [
    value,
    units,
    itemTypes,
    duty,
    vat,
    orders,
    parcelShipValue,
    clearance,
    perPallet,
    palletsShip,
    freight,
    broker,
    stockMonths,
    domesticValue,
    sub,
  ]);

  const money = (
    id: string,
    label: string,
    v: string,
    set: (s: string) => void,
    hint?: string,
    placeholder?: string,
  ) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="0.01"
        value={v}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
  const count = (id: string, label: string, v: string, set: (s: string) => void, min = 1) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        value={v}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );

  return (
    <div className="lc">
      <form
        className="card form lc-in"
        onSubmit={(e) => e.preventDefault()}
        onChange={() => {
          if (!used.current) {
            used.current = true;
            track("landed_cost_used");
          }
        }}
      >
        <fieldset>
          <legend>1. Ürün ve gümrük vergisi</legend>
          <div className="field">
            <label htmlFor="lc-gtip">Tarife numarası (GTİP / HS kodu)</label>
            <div className="tl-row">
              <input
                id="lc-gtip"
                inputMode="numeric"
                autoComplete="off"
                placeholder="ör. 6302 10 00"
                maxLength={20}
                value={gtip}
                onChange={(e) => setGtip(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && gtip.trim()) {
                    e.preventDefault();
                    void lookup(gtip);
                  }
                }}
              />
              <button
                className="btn"
                type="button"
                disabled={tariff.state === "busy" || !gtip.trim()}
                onClick={() => void lookup(gtip)}
              >
                {tariff.state === "busy" ? "Sorgulanıyor…" : "Oranı getir"}
              </button>
            </div>
            <small className="muted">
              İlk 8 hane yeterli. Kodu bilmiyorsanız oranı aşağıya elle yazabilirsiniz.
            </small>
          </div>
          <div aria-live="polite">
            {tariff.state === "error" && (
              <div className="note warn" role="alert">
                {tariff.message}
                {tariff.suggestions.length > 0 && (
                  <CodeList items={tariff.suggestions} onPick={pick} />
                )}
              </div>
            )}
            {tariff.state === "ok" && (
              <div className="note">
                <b className="mono">{spaced(tariff.code)}</b> {tariff.description}
                {!tariff.declarable && tariff.children.length > 0 ? (
                  <>
                    <div>Bu kod son seviye değil; ürününüze uyan alt kodu seçin:</div>
                    <CodeList items={tariff.children} onPick={pick} />
                  </>
                ) : tariff.duty ? (
                  <div>
                    Türkiye menşeli için: <b>{tariff.duty}</b>
                    {tariff.basis && <span className="muted"> — {tariff.basis}</span>}
                    {tariff.specific && (
                      <div>
                        Bu ürüne ağırlık/miktar bazlı vergi uygulanıyor; yüzde karşılığını aşağıya
                        elle girin veya bize sorun.
                      </div>
                    )}
                  </div>
                ) : (
                  <div>Bu kod için Türkiye menşeli oran bulunamadı; oranı elle girin.</div>
                )}
                {tariff.hasDefence && (
                  <div>
                    <b>Dikkat:</b> anti-damping veya ek vergi önlemi var; hesaba katılmadı.{" "}
                    <Link href={`/urunum-avrupaya-uygun-mu?gtip=${tariff.code}#tarife`}>
                      Ayrıntılı sorgu →
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="lc-grid">
            <div className="field">
              <label htmlFor="lc-duty">Gümrük vergisi (%)</label>
              <input
                id="lc-duty"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.1"
                value={duty}
                placeholder="GTİP ile gelir"
                onChange={(e) => setDuty(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="lc-vat">Almanya KDV oranı</label>
              <select
                id="lc-vat"
                value={vat}
                onChange={(e) => setVat(Number(e.target.value) as VatRate)}
              >
                <option value={19}>%19 (genel)</option>
                <option value={7}>%7 (indirimli: gıda, kitap vb.)</option>
              </select>
            </div>
            {money("lc-value", "Ürün birim değeri (€, net)", value, setValue)}
            <div className="field">
              <label htmlFor="lc-kg">Sipariş paketi ağırlığı (kg)</label>
              <input
                id="lc-kg"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
            </div>
            {count("lc-units", "Sipariş başına adet", units, setUnits)}
            {count("lc-types", "Siparişte farklı ürün kalemi", itemTypes, setItemTypes)}
            {count("lc-orders", "Aylık sipariş", orders, setOrders, 0)}
          </div>
        </fieldset>

        <fieldset>
          <legend>2. Türkiye&apos;den paketle gönderim</legend>
          <div className="lc-grid">
            {money(
              "lc-pship",
              "TR → DE kargo (sipariş başına, €)",
              parcelShipValue,
              setParcelShip,
              "Ağırlığa göre tahmini; kendi kargo fiyatınızı yazabilirsiniz.",
            )}
            {money(
              "lc-clear",
              "Kargo firması gümrük işlem ücreti (€)",
              clearance,
              setClearance,
              "Biliyorsanız girin; çoğu kargo firması gönderi başına ücret alır.",
              "ör. 5,00",
            )}
          </div>
        </fieldset>

        <fieldset>
          <legend>3. Almanya deposundan satış</legend>
          <div className="lc-grid">
            {count("lc-ppal", "Bir palette adet", perPallet, setPerPallet)}
            {count("lc-pship2", "Sevkiyat başına palet", palletsShip, setPalletsShip)}
            {money(
              "lc-freight",
              "TR → DE navlun (palet başına, €)",
              freight,
              setFreight,
              "Nakliyecinizin palet fiyatı. Bilmiyorsanız teklif isteyin.",
              "ör. 180",
            )}
            {money(
              "lc-broker",
              "Gümrük müşaviri (sevkiyat başına, €)",
              broker,
              setBroker,
              undefined,
              "ör. 90",
            )}
            <div className="field">
              <label htmlFor="lc-stock">Depoda ortalama stok (ay)</label>
              <input
                id="lc-stock"
                type="number"
                inputMode="decimal"
                min={0.5}
                max={24}
                step="0.5"
                value={stockMonths}
                onChange={(e) => setStockMonths(e.target.value)}
              />
            </div>
            {money(
              "lc-dom",
              "Depodan gönderim (sipariş başına, €)",
              domesticValue,
              setDomestic,
              "Toplama, paketleme ve Almanya içi kargo; ağırlığa göre tahmini.",
            )}
            <div className="field">
              <label htmlFor="lc-sub">Aylık hizmet paketi</label>
              <select
                id="lc-sub"
                value={sub}
                onChange={(e) => setSub(e.target.value as SubscriptionChoice)}
              >
                <option value="OPERASYON">
                  {packages.OPERASYON.name} ({formatEur(packages.OPERASYON.monthly)}/ay)
                </option>
                <option value="PAZARA_GIRIS">
                  {packages.PAZARA_GIRIS.name} ({formatEur(packages.PAZARA_GIRIS.monthly)}/ay)
                </option>
                <option value="NONE">Dahil etme</option>
              </select>
            </div>
          </div>
        </fieldset>
      </form>

      <div className="card lc-out" aria-live="polite">
        {!calc.ok ? (
          <p className="alert-err" role="alert">
            {calc.error}
          </p>
        ) : (
          <Results r={calc.r} orders={Math.floor(Number(orders)) || 0} vat={vat} />
        )}
      </div>
    </div>
  );
}

function CodeList({
  items,
  onPick,
}: {
  items: { code: string; description: string }[];
  onPick: (code: string) => void;
}) {
  return (
    <ul className="tl-codes">
      {items.slice(0, 25).map((c) => (
        <li key={c.code}>
          <button type="button" onClick={() => onPick(c.code)}>
            <span className="mono">{spaced(c.code)}</span> {c.description}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Results({
  r,
  orders,
  vat,
}: {
  r: ReturnType<typeof landedCost>;
  orders: number;
  vat: VatRate;
}) {
  const diff = r.monthlyDifferenceCents;
  return (
    <>
      <h2 className="lc-h">Sipariş başına ithalat ve teslim maliyeti</h2>
      <p className="muted">
        Sipariş değeri {eur(r.orderValueCents)} · ürün bedeli hariç · KDV hariç
      </p>
      <div className="lc-models">
        <Model
          title="Türkiye'den paket"
          lines={r.parcel.lines}
          total={r.parcel.perOrderCents}
          missing={r.parcel.missing}
        />
        <Model
          title="Almanya deposundan"
          lines={r.warehouse.lines}
          total={r.warehouse.perOrderCents}
          missing={r.warehouse.missing}
        />
      </div>

      {diff !== null && orders > 0 && (
        <p className={`lc-verdict ${diff > 0 ? "good" : ""}`}>
          {diff > 0 ? (
            <>
              Depo modeli ayda yaklaşık <b>{eur(diff)}</b> daha ekonomik (sipariş başına{" "}
              {eur(Math.round(diff / orders))}).
            </>
          ) : diff < 0 ? (
            <>
              Bu hacimde paketle gönderim ayda yaklaşık <b>{eur(-diff)}</b> daha ekonomik. Hacim
              arttıkça depo modeli avantajlı hale gelir.
            </>
          ) : (
            <>İki model bu hacimde aynı maliyette.</>
          )}
        </p>
      )}
      {diff === null && (
        <p className="note warn">
          Karşılaştırma için eksik:{" "}
          {[...new Set([...r.parcel.missing, ...r.warehouse.missing])].join(", ")}. Toplamlar
          şimdilik yalnız girilen kalemlerden oluşuyor.
        </p>
      )}

      <dl className="lc-facts">
        <div>
          <dt>Depoda gereken palet</dt>
          <dd>{r.warehouse.pallets}</dd>
        </div>
        <div>
          <dt>Aylık sevkiyat</dt>
          <dd>
            {r.warehouse.shipmentsPerMonth > 0
              ? r.warehouse.shipmentsPerMonth.toLocaleString("tr-TR", { maximumFractionDigits: 1 })
              : "—"}
          </dd>
        </div>
        <div>
          <dt>Sevkiyat başına ithalat KDV&apos;si (%{vat}, geri alınır)</dt>
          <dd>
            {r.warehouse.importVatPerShipmentCents === null
              ? "—"
              : eur(r.warehouse.importVatPerShipmentCents)}
          </dd>
        </div>
      </dl>

      <ul className="lc-notes muted">
        {r.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
        {r.parcel.lowValue && (
          <li>
            €3 sabit vergi {LOW_VALUE.from.split("-").reverse().join(".")}–
            {LOW_VALUE.until.split("-").reverse().join(".")} arası geçicidir; sonrasında normal
            oranlar uygulanacak. Türkiye menşeli gönderilerde uygulama gümrük müşavirince teyit
            edilmelidir.
          </li>
        )}
        <li>
          Anti-damping/ek vergiler, ürün belgeleri (CE, ambalaj kaydı vb.) ve mal kabul ücreti
          hesaba katılmadı. Sonuçlar tahmindir; kesin tutar teklifte belirlenir.
        </li>
      </ul>

      <div className="lc-cta">
        <Link className="btn" href="/ucretsiz-uygunluk-raporu">
          Ücretsiz uygunluk raporu al
        </Link>
        <Link className="btn btn-o" href="/fiyatlar">
          Fiyat listesi
        </Link>
      </div>
    </>
  );
}

function Model({
  title,
  lines,
  total,
  missing,
}: {
  title: string;
  lines: Line[];
  total: number;
  missing: string[];
}) {
  return (
    <div className="lc-model">
      <h3>{title}</h3>
      <table className="tbl">
        <tbody>
          {lines.map((l) => (
            <tr key={l.label}>
              <th scope="row">
                {l.label}
                {l.note && <small className="muted lc-note">{l.note}</small>}
              </th>
              <td>{l.cents === null ? "girilmedi" : eur(l.cents)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Sipariş başına{missing.length ? " (eksik kalemler hariç)" : ""}</th>
            <td>
              <b>{eur(total)}</b>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
