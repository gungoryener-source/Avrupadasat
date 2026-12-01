/**
 * Sözleşme kaydı için hukuki metinlerin sürüm ve özeti (sha256). Onay anında hangi metnin
 * kabul edildiği metin değişse bile kanıtlanabilir. Sürüm: sayfanın güncellenme tarihi;
 * avukat onayı yoksa "-taslak" eki.
 */
import { legal } from "../content/legal";
import { sha256 } from "./tokens";

export type LegalSlug = "hizmet-sartlari" | "avv";

export function legalDoc(slug: LegalSlug): { version: string; hash: string; title: string } {
  const page = legal.find((p) => p.slug === slug);
  if (!page) throw new Error(`Hukuki metin yok: ${slug}`);
  return {
    title: page.title,
    version: `${page.updated}${page.reviewed ? "" : "-taslak"}`,
    hash: sha256(JSON.stringify({ h1: page.h1, sections: page.sections })),
  };
}
