"use client";
/**
 * Günlük ciro: kanal bazında yığılmış çubuk grafik (bağımlılıksız SVG).
 * Çubuk, seyrek satışlarda alan grafiğinin uydurduğu "eğimleri" göstermez; her gün ayrı okunur.
 * Y ekseni yuvarlak değerlerle etiketlenir. Fare/dokunma ile ipucu; klavyede ← → ile gezilir.
 * Kanal etiketleri gerçek açma/kapama düğmeleridir (aria-pressed).
 */
import { useEffect, useMemo, useRef, useState } from "react";

type Bucket = { d: string; total: number; byChannel: Record<string, number> };

const NAME: Record<string, string> = {
  AMAZON: "Amazon.de",
  EBAY: "eBay.de",
  WEBSHOP: "Shopify",
  MANUAL: "Elle / B2B",
};
const COLOR: Record<string, string> = {
  AMAZON: "var(--chart-1)",
  EBAY: "var(--chart-2)",
  WEBSHOP: "var(--chart-3)",
  MANUAL: "var(--chart-4)",
};

const PAD = { l: 48, r: 4, t: 10, b: 26 };

/** 1-2-5 dizisinden yuvarlak üst sınır ve adım */
export function niceScale(max: number, ticks = 4) {
  if (max <= 0) return { top: 1, step: 1 };
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
  return { top: Math.ceil(max / step) * step, step };
}

export function SalesChart({
  buckets,
  channels,
  locale = "tr-TR",
  seriesLabel = "Kanal serileri",
  summaryTpl = "Son {n} günde {sum} ciro. En yüksek gün {day}: {peak}.",
}: {
  buckets: Bucket[];
  channels: string[];
  locale?: string;
  seriesLabel?: string;
  summaryTpl?: string;
}) {
  const fmt = useMemo(
    () => ({
      day: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }),
      // € tutarları her dilde de-DE biçiminde (478 €); tarih kullanıcının dilinde
      eur: new Intl.NumberFormat("de-DE", {
        style: "currency",
        currency: "EUR",
        maximumFractionDigits: 0,
      }),
      axis: new Intl.NumberFormat("de-DE", {
        style: "currency",
        currency: "EUR",
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    }),
    [locale],
  );
  // SVG kendi genişliğinde çizilir: dar ekranda ölçeklenip yazılar küçülmez
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setW(Math.max(260, Math.round(e.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 480 ? 200 : 232;
  const [hidden, setHidden] = useState<string[]>([]);
  const [idx, setIdx] = useState<number | null>(null);
  const shown = channels.filter((c) => !hidden.includes(c));
  const n = buckets.length;
  const sums = buckets.map((b) => shown.reduce((s, c) => s + (b.byChannel[c] ?? 0), 0));
  const { top, step } = niceScale(Math.max(0, ...sums));
  const band = (W - PAD.l - PAD.r) / n;
  const bw = Math.max(2, Math.min(28, band * 0.66));
  const bx = (i: number) => PAD.l + i * band + (band - bw) / 2;
  const y = (v: number) => H - PAD.b - (v / top) * (H - PAD.t - PAD.b);
  const yTicks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const xTicks = [0, Math.floor((n - 1) / 3), Math.floor((2 * (n - 1)) / 3), n - 1].filter(
    (v, i, a) => a.indexOf(v) === i,
  );
  const total = sums.reduce((a, b) => a + b, 0);
  const peak = sums.reduce((best, v, i) => (v > (sums[best] ?? 0) ? i : best), 0);
  const summary = summaryTpl
    .replace("{n}", String(n))
    .replace("{sum}", fmt.eur.format(total / 100))
    .replace("{day}", fmt.day.format(new Date(buckets[peak]!.d)))
    .replace("{peak}", fmt.eur.format((sums[peak] ?? 0) / 100));
  const cur = idx !== null ? buckets[idx] : null;

  function pick(clientX: number, el: SVGSVGElement) {
    const r = el.getBoundingClientRect();
    const rel = ((clientX - r.left) / r.width) * W;
    const i = Math.floor((rel - PAD.l) / band);
    setIdx(Math.max(0, Math.min(n - 1, i)));
  }

  return (
    <div className="chart">
      <div className="chart-legend" role="group" aria-label={seriesLabel}>
        {channels.map((c) => {
          const on = !hidden.includes(c);
          return (
            <button
              key={c}
              type="button"
              className="legend-btn"
              aria-pressed={on}
              disabled={on && shown.length === 1}
              onClick={() => setHidden((h) => (on ? [...h, c] : h.filter((x) => x !== c)))}
            >
              <span
                className="legend-sw"
                style={{ background: on ? COLOR[c] : "transparent", borderColor: COLOR[c] }}
              />
              {NAME[c] ?? c}
            </button>
          );
        })}
      </div>
      <div className="chart-box" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="chart-svg"
          role="img"
          aria-label={summary}
          tabIndex={0}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setIdx(null)}
          onBlur={() => setIdx(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setIdx((i) => Math.min(n - 1, (i ?? -1) + 1));
            if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, (i ?? n) - 1));
          }}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={y(v)}
                y2={y(v)}
                className={v === 0 ? "chart-axis" : "chart-grid"}
              />
              <text x={PAD.l - 8} y={y(v) + 4} className="chart-tick" textAnchor="end">
                {fmt.axis.format(v / 100)}
              </text>
            </g>
          ))}
          {idx !== null && (
            <rect
              x={PAD.l + idx * band}
              y={PAD.t}
              width={band}
              height={H - PAD.t - PAD.b}
              className="chart-hover"
            />
          )}
          {buckets.map((b, i) => {
            let acc = 0;
            const segs = shown
              .map((c) => {
                const v = b.byChannel[c] ?? 0;
                const y0 = acc;
                acc += v;
                return { c, v, y0, y1: acc };
              })
              .filter((s) => s.v > 0);
            return (
              <g key={b.d} className={idx !== null && idx !== i ? "is-dim" : undefined}>
                {segs.map((s, k) => (
                  <rect
                    key={s.c}
                    x={bx(i)}
                    y={y(s.y1)}
                    width={bw}
                    height={Math.max(1, y(s.y0) - y(s.y1))}
                    rx={k === segs.length - 1 ? Math.min(3, bw / 3) : 0}
                    fill={COLOR[s.c]}
                  />
                ))}
              </g>
            );
          })}
          {xTicks.map((i) => (
            <text
              key={i}
              x={PAD.l + i * band + band / 2}
              y={H - 7}
              className="chart-tick"
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
            >
              {fmt.day.format(new Date(buckets[i]!.d))}
            </text>
          ))}
        </svg>
        {cur && idx !== null && (
          <div
            className="chart-tip"
            style={{ left: `${((PAD.l + idx * band + band / 2) / W) * 100}%` }}
            role="status"
            aria-live="polite"
          >
            <b>{fmt.day.format(new Date(cur.d))}</b>
            <span className="chart-tip-total">{fmt.eur.format((sums[idx] ?? 0) / 100)}</span>
            {shown.map((c) => (
              <span key={c} className="chart-tip-row">
                <span
                  className="legend-sw"
                  style={{ background: COLOR[c], borderColor: COLOR[c] }}
                />
                {NAME[c]} <b>{fmt.eur.format((cur.byChannel[c] ?? 0) / 100)}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}
