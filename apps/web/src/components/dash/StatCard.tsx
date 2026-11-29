import Link from "next/link";
import type { ReactNode } from "react";
import { IconArrowRight, IconTrendDown, IconTrendUp } from "@/components/site/Icons";
import { CountUp } from "./CountUp";
import { Sparkline } from "./Sparkline";

/** Mini grafik yalnız yeterli veri varken çizilir (tek bir sivri tepe yanıltıcıdır) */
export function meaningfulLine(line: number[] | undefined): boolean {
  if (!line || line.length < 7) return false;
  return line.filter((v) => v !== 0).length >= 5 && new Set(line).size >= 3;
}

/**
 * KPI kartı: etiket, büyük rakam (tabular), tek satır bağlam.
 * Bağlam: önceki döneme göre değişim (ok + yüzde + metin; yalnız renge dayanmaz) veya
 * karşılaştırma yoksa sade açıklama ("Son 30 gün"). Kartın tamamı ilgili sayfaya gider.
 */
export function StatCard({
  href,
  icon,
  label,
  value,
  format = "num",
  change,
  compareLabel,
  context,
  line,
  invert = false,
  intlLocale = "tr-TR",
  goLabel,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  value: number;
  format?: "num" | "eur";
  /** Önceki döneme göre % değişim; null ise karşılaştırma gösterilmez */
  change: number | null;
  compareLabel: string;
  /** Karşılaştırma yokken gösterilecek açıklama */
  context: ReactNode;
  line?: number[];
  /** Artışın kötü olduğu metrikler için renkleri ters çevir */
  invert?: boolean;
  intlLocale?: string;
  /** Ekran okuyucu için bağlantı amacı (ör. "Siparişlere git") */
  goLabel: string;
}) {
  const dir = change === null || change === 0 ? "flat" : change > 0 ? "up" : "down";
  const good = dir === "flat" ? null : (dir === "up") !== invert;
  const spark = meaningfulLine(line);
  return (
    <Link href={href} className="kpi">
      <div className="kpi-h">
        <span className="kpi-ic" aria-hidden="true">
          {icon}
        </span>
        <span className="kpi-l">{label}</span>
        <IconArrowRight size={14} className="kpi-go" aria-hidden="true" />
      </div>
      <div className="kpi-row">
        <span className="kpi-v">
          <CountUp value={value} format={format} locale={intlLocale} />
        </span>
        {spark && (
          <span className="kpi-sp">
            <Sparkline values={line!} tone={good === false ? "err" : "accent"} />
          </span>
        )}
      </div>
      <div className="kpi-f">
        {change !== null ? (
          <>
            <span className={`kpi-ch ${good === null ? "" : good ? "is-good" : "is-bad"}`}>
              {dir === "up" && <IconTrendUp size={13} />}
              {dir === "down" && <IconTrendDown size={13} />}
              {new Intl.NumberFormat(intlLocale, {
                style: "percent",
                signDisplay: "exceptZero",
                maximumFractionDigits: 0,
              }).format(change / 100)}
            </span>
            <span className="kpi-cmp">{compareLabel}</span>
          </>
        ) : (
          <span className="kpi-cmp">{context}</span>
        )}
      </div>
      <span className="sr-only">{goLabel}</span>
    </Link>
  );
}
