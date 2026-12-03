/**
 * Demo hesapları (scripts/demo-data.ts bu adresleri kullanır).
 * Giriş sayfasında gösterim yalnız demo ortamında ve 2FA kapalıyken yapılır:
 * DEMO_ENVIRONMENT=1 + AUTH_2FA_OFF=1 + DEMO_PASSWORD tanımlı. Gerçek ortamda hiçbir şey gösterilmez.
 */
import { isDemo } from "@avrupadasat/core/demo";
import { twoFactorOff } from "./auth";

export const DEMO_ACCOUNTS = {
  admin: "demo-yonetici@avrupadasat.local",
  owner: "zeynep@yildiztekstil.demo",
  vendor: "murat@demohali.demo",
} as const;

export interface DemoLogin {
  label: string;
  desc: string;
  email: string;
}

export function demoLogins(): { password: string; accounts: DemoLogin[] } | null {
  const password = process.env.DEMO_PASSWORD;
  if (!isDemo() || !twoFactorOff() || !password) return null;
  return {
    password,
    accounts: [
      {
        label: "Müşteri (firma sahibi)",
        desc: "Müşteri paneli: stok, sevkiyat, sipariş, fatura",
        email: DEMO_ACCOUNTS.owner,
      },
      {
        label: "Ekip yöneticisi",
        desc: "Ekip paneli: müşteriler, depo, barkod, operasyon",
        email: DEMO_ACCOUNTS.admin,
      },
      {
        label: "Dropship tedarikçisi",
        desc: "Tedarikçi paneli: ürün yükleme, CSV, onay durumu",
        email: DEMO_ACCOUNTS.vendor,
      },
    ],
  };
}
