/**
 * Tarife numarasıyla Türkiye menşeli ithalat sorgusu (yerel TARIC verisi).
 * Veri: apps/web/data/taric — Avrupa Komisyonu TARIC aylık verisinden (scripts/taric/build.py)
 * yalnız Türkiye'yi ve Türkiye'yi kapsayan ülke gruplarını ilgilendiren önlemler.
 * TARIC önlemleri hiyerarşiktir: fasıl veya başlık düzeyindeki bir önlem alt kodların hepsine uygulanır.
 * Sonuçlar ön bilgidir; kesin sınıflandırma gümrük müşaviri veya bağlayıcı tarife bilgisi (vZTA) ile yapılır.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

type NomRow = [code: string, suffix: string, depth: number, leaf: 0 | 1, desc: string];
type MeasRow = [
  code: string,
  origin: string,
  type: string,
  duty: string,
  start: string | null,
  end: string | null,
  order: string | null,
  addCode: string | null,
  legal: string | null,
];
interface Chapter {
  n: NomRow[];
  m: MeasRow[];
}
export interface TaricMeta {
  folder: string;
  builtOn: string;
  source: string;
  sourceUrl: string;
  licence: string;
}

/**
 * Veri klasörü: TARIC_DIR tanımlıysa oradan (sunucuda aylık yenilenen veri, deploy/vps/taric-refresh.sh),
 * değilse imaja gömülü apps/web/data/taric.
 */
const DIR = process.env.TARIC_DIR?.trim() || path.join(process.cwd(), "data", "taric");
const cache = new Map<string, Promise<unknown>>();

function load<T>(rel: string): Promise<T> {
  let p = cache.get(rel) as Promise<T> | undefined;
  if (!p) {
    // TARIC açıklamalarında "|" bölünmez boşluk işaretidir
    p = readFile(path.join(DIR, rel), "utf8").then((s) => JSON.parse(s.replace(/\|/g, " ")) as T);
    p.catch(() => cache.delete(rel));
    cache.set(rel, p);
  }
  return p;
}

export const taricMeta = () => load<TaricMeta>("meta.json");

/** Önlem türleri: Türkçe ad ve gruplama. Listede olmayanlar İngilizce adıyla "Kontroller"e düşer. */
const TYPE_TR: Record<string, { label: string; group: Group; hidden?: boolean }> = {
  "103": { label: "Üçüncü ülke gümrük vergisi (genel oran)", group: "duty" },
  "106": { label: "Gümrük Birliği vergisi (A.TR ile)", group: "duty" },
  "142": { label: "Tercihli tarife", group: "duty" },
  "143": { label: "Tercihli tarife kotası", group: "duty" },
  "145": { label: "Tercihli tarife (özel kullanım)", group: "duty" },
  "146": { label: "Tercihli tarife kotası (özel kullanım)", group: "duty" },
  "112": { label: "Otonom vergi askıya alma", group: "duty" },
  "122": { label: "Tercihsiz tarife kotası", group: "duty" },
  "105": { label: "Özel kullanım vergisi", group: "duty", hidden: true },
  "115": { label: "Özel kullanımda vergi askıya alma", group: "duty", hidden: true },
  "117": { label: "Gemi/platform için askıya alma", group: "duty", hidden: true },
  "119": { label: "Uçuşa elverişlilik askıya alma", group: "duty", hidden: true },
  "123": { label: "Özel kullanım tarife kotası", group: "duty", hidden: true },
  "551": { label: "Geçici anti-damping vergisi", group: "defence" },
  "552": { label: "Kesin anti-damping vergisi", group: "defence" },
  "553": { label: "Geçici telafi edici vergi", group: "defence" },
  "554": { label: "Kesin telafi edici vergi", group: "defence" },
  "555": { label: "Anti-damping/telafi edici vergi (taahhüt)", group: "defence" },
  "561": { label: "Anti-damping bildirimi", group: "defence", hidden: true },
  "564": { label: "Anti-damping/telafi edici vergi (askıda)", group: "defence" },
  "565": { label: "Anti-damping/telafi edici vergi (yeniden inceleme)", group: "defence" },
  "566": { label: "Anti-damping istatistiği", group: "defence", hidden: true },
  "570": { label: "Anti-damping kontrolü", group: "defence", hidden: true },
  "695": { label: "Ek vergi", group: "defence" },
  "696": { label: "Ek vergi", group: "defence" },
  "107": { label: "Düşük değerli gönderi gümrük vergisi", group: "other" },
  "800": { label: "AB işlem ücreti", group: "other" },
  "109": { label: "Ek ölçü birimi", group: "other" },
  "110": { label: "Ek ölçü birimi (ithalat)", group: "other" },
};

export type Group = "duty" | "defence" | "control" | "other";

export interface TaricMeasure {
  type: string;
  typeLabel: string;
  typeEn: string;
  group: Group;
  origin: string;
  originName: string;
  duty: string | null;
  conditional: boolean;
  certificates: { code: string; text: string }[];
  start: string | null;
  end: string | null;
  quota: string | null;
  additionalCode: string | null;
  legal: string | null;
  appliesAt: string;
  upcoming: boolean;
}

export interface TaricResult {
  code: string;
  description: string;
  path: { code: string; description: string }[];
  declarable: boolean;
  children: { code: string; description: string }[];
  /** Türkiye menşeli ürün için öne çıkan gümrük vergisi */
  headline: { duty: string; basis: string; type: string } | null;
  /** Anti-damping, telafi edici veya ek vergi var mı (öne çıkan oranın üstüne eklenebilir) */
  hasDefence: boolean;
  thirdCountryDuty: string | null;
  measures: TaricMeasure[];
  meta: TaricMeta;
}

/** "12.000 %" → "%12", "93.100 EUR DTN" → "93,1 €/100 kg" */
export function formatDuty(raw: string): string {
  const units: Record<string, string> = {
    DTN: "/100 kg",
    TNE: "/ton",
    KGM: "/kg",
    NAR: "/adet",
    LTR: "/litre",
    HLT: "/hektolitre",
    MTQ: "/m³",
    MTK: "/m²",
    KNI: "/kg N",
    KPO: "/kg K₂O",
  };
  const num = (s: string) =>
    Number(s).toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false });
  return raw
    .trim()
    .replace(/(\d+\.\d+)\s*%/g, (_, n: string) => `%${num(n)}`)
    .replace(
      /(\d+\.\d+)\s*EUR(?:\s+([A-Z]{3}))?(?:\s+([A-Z]))?/g,
      (_, n: string, u?: string) => `${num(n)} €${u ? (units[u] ?? ` / ${u}`) : ""}`,
    )
    .replace(/\s+/g, " ");
}

/** Koşullu satırdaki oranlar: "Cond: A cert: D-008 (01):7.300 % ; A (01):7.300 %" → "%7,3" */
export function conditionalDuty(raw: string): string | null {
  const amounts = [...raw.matchAll(/\(\d{2}\):\s*([^;]*?(?:%|EUR)[^;]*?)\s*(?:;|$)/g)].map((m) =>
    formatDuty(m[1]!),
  );
  const unique = [...new Set(amounts.filter(Boolean))];
  return unique.length ? unique.join(" / ") : null;
}

function parseCerts(duty: string, certs: Record<string, string>) {
  const out = new Map<string, string>();
  for (const [, a, b] of duty.matchAll(/cert:\s*([A-Z0-9])-(\w{3})/g)) {
    const code = `${a}${b}`;
    out.set(code, certs[code] ?? "");
  }
  return [...out].map(([code, text]) => ({ code, text }));
}

export type TaricLookup =
  | { ok: true; result: TaricResult }
  | { ok: false; error: string; suggestions?: { code: string; description: string }[] };

export async function lookupTariff(input: string, today = new Date()): Promise<TaricLookup> {
  const digits = input.replace(/[\s.\-/]/g, "");
  if (!/^\d{4,10}$/.test(digits))
    return { ok: false, error: "Tarife numarası 4–10 rakam olmalı (ör. 6302 10 00)." };
  const ch = digits.slice(0, 2);
  const target = digits.padEnd(10, "0");
  let chapter: Chapter;
  try {
    chapter = await load<Chapter>(`ch/${ch}.json`);
  } catch {
    return { ok: false, error: `${ch}. fasıl tarifede bulunamadı.` };
  }
  const [meta, types, geo, certs] = await Promise.all([
    taricMeta(),
    load<Record<string, string>>("types.json"),
    load<Record<string, string>>("geo.json"),
    load<Record<string, string>>("certs.json"),
  ]);

  // Hedef satır ve hiyerarşideki üst satırlar (girinti derinliğine göre yığın)
  const stack: NomRow[] = [];
  let idx = -1;
  for (let i = 0; i < chapter.n.length; i++) {
    const row = chapter.n[i]!;
    while (stack.length && stack[stack.length - 1]![2] >= row[2]) stack.pop();
    if (row[0] === target && row[1] === "80") {
      idx = i;
      break;
    }
    stack.push(row);
  }
  if (idx < 0) {
    const prefix = digits.replace(/0+$/, "") || digits;
    const suggestions = chapter.n
      .filter((r) => r[1] === "80" && r[0].startsWith(prefix) && r[3] === 1)
      .slice(0, 25)
      .map((r) => ({ code: r[0], description: r[4] }));
    return {
      ok: false,
      error: `${target} tarifede yok. ${suggestions.length ? "Benzer kodlardan birini seçin." : "Numarayı kontrol edin."}`,
      suggestions,
    };
  }
  const node = chapter.n[idx]!;
  const ancestors = stack.filter((r) => r[1] === "80" || r[0] !== node[0]);
  const children: { code: string; description: string }[] = [];
  if (!node[3]) {
    for (let i = idx + 1; i < chapter.n.length && children.length < 40; i++) {
      const r = chapter.n[i]!;
      if (r[2] <= node[2]) break;
      if (r[3] === 1 && r[1] === "80") children.push({ code: r[0], description: r[4] });
    }
  }

  const codes = new Set([node[0], ...ancestors.map((a) => a[0])]);
  const todayIso = today.toISOString().slice(0, 10);
  const measures: TaricMeasure[] = chapter.m
    .filter((m) => codes.has(m[0]))
    .filter((m) => !m[5] || m[5] >= todayIso)
    .map((m) => {
      const t = TYPE_TR[m[2]];
      const conditional = m[3].startsWith("Cond:");
      return {
        type: m[2],
        typeLabel: t?.label ?? types[m[2]] ?? m[2],
        typeEn: types[m[2]] ?? m[2],
        group: t?.group ?? ("control" as Group),
        origin: m[1],
        originName: m[1] === "TR" ? "Türkiye" : (geo[m[1]] ?? m[1]),
        duty: m[3] ? (conditional ? conditionalDuty(m[3]) : formatDuty(m[3])) : null,
        conditional,
        certificates: conditional ? parseCerts(m[3], certs) : [],
        start: m[4],
        end: m[5],
        quota: m[6],
        additionalCode: m[7],
        legal: m[8],
        appliesAt: m[0],
        upcoming: !!m[4] && m[4] > todayIso,
      };
    })
    .filter((m) => !TYPE_TR[m.type]?.hidden);

  const current = measures.filter((m) => !m.upcoming);
  const pick = (type: string, origin?: string) =>
    current.find((m) => m.type === type && (!origin || m.origin === origin) && m.duty);
  const cu = pick("106", "TR");
  const pref = pick("142", "TR");
  const third = pick("103");
  const headline = cu
    ? { duty: cu.duty!, basis: "AB–Türkiye Gümrük Birliği; A.TR dolaşım belgesiyle", type: "106" }
    : pref
      ? {
          duty: pref.duty!,
          basis: "Türkiye için tercihli tarife; menşe ispatı (EUR.1 vb.) ile",
          type: "142",
        }
      : third
        ? {
            duty: third.duty!,
            basis: "Genel (üçüncü ülke) oran; Türkiye'ye özel indirim bulunmadı",
            type: "103",
          }
        : null;

  const order: Record<Group, number> = { duty: 0, defence: 1, other: 2, control: 3 };
  measures.sort(
    (a, b) =>
      order[a.group] - order[b.group] ||
      Number(a.upcoming) - Number(b.upcoming) ||
      Number(b.origin === "TR") - Number(a.origin === "TR") ||
      a.type.localeCompare(b.type),
  );

  return {
    ok: true,
    result: {
      code: node[0],
      description: node[4],
      path: ancestors.filter((a) => a[1] === "80").map((a) => ({ code: a[0], description: a[4] })),
      declarable: node[3] === 1,
      children,
      headline,
      thirdCountryDuty: third?.duty ?? null,
      hasDefence: current.some((m) => m.group === "defence"),
      measures,
      meta,
    },
  };
}
