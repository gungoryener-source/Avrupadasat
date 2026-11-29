/**
 * Derleme öncesi yapılandırma uyarıları (derlemeyi DURDURMAZ):
 * - Impressum için eksik şirket bilgileri (COMPANY_*)
 * - Avukat onayı işaretlenmemiş hukuki sayfalar (content/legal.ts → reviewed)
 * - Site adresi (SITE_URL) tanımlı değilse
 * Demo ortamında yalnız bilgi verir.
 */
import { companyProblems } from "@avrupadasat/core/company.config";
import { isDemo } from "@avrupadasat/core/demo";
import { unreviewedLegal } from "../src/content/legal";

const warn = (s: string) => console.warn(`\x1b[33m⚠ ${s}\x1b[0m`);
const demo = isDemo();
const missing = companyProblems();
const unreviewed = unreviewedLegal();
const lines: string[] = [];
if (missing.length) lines.push(`Impressum için eksik şirket bilgisi: ${missing.join(", ")}`);
if (unreviewed.length)
  lines.push(`Avukat onayı işaretlenmemiş hukuki sayfalar: ${unreviewed.join(", ")}`);
if (!process.env.SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL)
  lines.push("SITE_URL tanımlı değil (Vercel production adresi kullanılacak)");
if (lines.length) {
  warn(demo ? "Yapılandırma notları (demo ortamı):" : "YAYIN ÖNCESİ EKSİKLER:");
  for (const l of lines) warn(`  - ${l}`);
}
