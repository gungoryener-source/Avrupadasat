/**
 * D4 — Ödeme sağlayıcı adaptörü. STRIPE_SECRET_KEY yoksa "mock": ödeme sayfası uygulama
 * içindeki test ekranıdır (yalnız mock modda erişilebilir). Stripe Checkout REST ile çalışır
 * (SDK yok); dönüşte oturum sunucudan doğrulanır.
 * TODO(verify): Stripe webhook (checkout.session.completed) — dönüş sayfasını kapatan alıcı için.
 */
export interface CheckoutRequest {
  orderId: string;
  number: string;
  email: string;
  items: { title: string; quantity: number; unitCents: number }[];
  shippingCents: number;
  successUrl: string;
  cancelUrl: string;
}

export interface PaymentProvider {
  name: "mock" | "stripe";
  createCheckout(r: CheckoutRequest): Promise<{ url: string; ref: string }>;
  /** Ödeme tamamlandı mı (ref: sağlayıcı oturum kimliği) */
  isPaid(ref: string, orderId: string): Promise<boolean>;
}

export const mockPayments: PaymentProvider = {
  name: "mock",
  async createCheckout(r) {
    // Test ödeme ekranı: /shop/bestellung/<token> → /shop/zahlung-test/<token>
    return {
      url: r.successUrl.replace("/shop/bestellung/", "/shop/zahlung-test/"),
      ref: `mock_${r.orderId}`,
    };
  },

  async isPaid() {
    // Mock modda ödeme, test ekranındaki onayla işaretlenir (markPaid doğrudan çağrılır)
    return false;
  },
};

export function stripePayments(key: string, fetchImpl: typeof fetch = fetch): PaymentProvider {
  const auth = { Authorization: `Bearer ${key}` };
  return {
    name: "stripe",
    async createCheckout(r) {
      const f = new URLSearchParams();
      f.set("mode", "payment");
      f.set(
        "success_url",
        `${r.successUrl}${r.successUrl.includes("?") ? "&" : "?"}session_id={CHECKOUT_SESSION_ID}`,
      );
      f.set("cancel_url", r.cancelUrl);
      f.set("customer_email", r.email);
      f.set("client_reference_id", r.orderId);
      f.set("metadata[order]", r.number);
      f.set("locale", "de");
      const items = [
        ...r.items,
        ...(r.shippingCents > 0
          ? [{ title: "Versand", quantity: 1, unitCents: r.shippingCents }]
          : []),
      ];
      items.forEach((it, i) => {
        f.set(`line_items[${i}][quantity]`, String(it.quantity));
        f.set(`line_items[${i}][price_data][currency]`, "eur");
        f.set(`line_items[${i}][price_data][unit_amount]`, String(it.unitCents));
        f.set(`line_items[${i}][price_data][product_data][name]`, it.title.slice(0, 250));
      });
      const res = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/x-www-form-urlencoded" },
        body: f.toString(),
      });
      const j = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
      if (!res.ok || !j.id || !j.url) throw new Error(j.error?.message ?? `Stripe ${res.status}`);
      return { url: j.url, ref: j.id };
    },
    async isPaid(ref, orderId) {
      if (!/^cs_[A-Za-z0-9_]+$/.test(ref)) return false;
      const res = await fetchImpl(`https://api.stripe.com/v1/checkout/sessions/${ref}`, {
        headers: auth,
      });
      if (!res.ok) return false;
      const j = (await res.json()) as { payment_status?: string; client_reference_id?: string };
      return j.payment_status === "paid" && j.client_reference_id === orderId;
    },
  };
}

export function shopPayments(env: NodeJS.ProcessEnv = process.env): PaymentProvider {
  const key = env.STRIPE_SECRET_KEY?.trim();
  return key ? stripePayments(key) : mockPayments;
}
