/**
 * Ödeme sağlayıcı adaptörü. PAYMENT_PROVIDER = bank (varsayılan: havale/EFT, anahtar gerekmez)
 * | stripe | gocardless (henüz bağlı değil: açık hata). Ödeme durumu şimdilik finansın elle
 * "Ödendi" işaretlemesiyle güncellenir; sağlayıcı bağlanınca webhook ile otomatik olacak.
 */
import { company } from "@avrupadasat/core/company.config";

export type PaymentInstructions = {
  method: "bank_transfer";
  accountHolder: string;
  iban: string;
  bic: string;
  bank: string;
  /** Ödeme açıklamasına yazılacak referans (fatura numarası) */
  reference: string;
  amountCents: number;
};

export interface PaymentProvider {
  mode: "bank" | "stripe" | "gocardless";
  instructions(i: { number: string; grossCents: number }): PaymentInstructions;
}

export const bankTransfer: PaymentProvider = {
  mode: "bank",
  instructions({ number, grossCents }) {
    const c = company();
    return {
      method: "bank_transfer",
      accountHolder: c.name,
      iban: c.iban,
      bic: c.bic,
      bank: c.bank,
      reference: number,
      amountCents: grossCents,
    };
  },
};

export function paymentProvider(env: NodeJS.ProcessEnv = process.env): PaymentProvider {
  const mode = env.PAYMENT_PROVIDER ?? "bank";
  if (mode === "bank") return bankTransfer;
  // TODO: Stripe (SEPA Lastschrift + kart) veya GoCardless (SEPA) sözleşmesi gelince:
  // STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET ya da GOCARDLESS_ACCESS_TOKEN / GOCARDLESS_WEBHOOK_SECRET.
  throw new Error(`PAYMENT_PROVIDER=${mode} henüz bağlı değil; "bank" kullanın`);
}
