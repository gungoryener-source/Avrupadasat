/**
 * Rapor ve teklif sonrası takip e-postaları (Faz 6d) — tek kaynak.
 *
 * Karar (TODO(verify): avukat, UWG § 7 / DSGVO): tanıtım niteliği taşıyabilecek takip dizisi
 * (+2/+7/+14 gün) yalnız pazarlama izni veren taleplere gönderilir. İzin yoksa yalnız hizmet
 * niteliğindeki tek hatırlatma gider: gönderilmiş teklifin geçerliliği dolmadan 2 gün önce.
 * Her takip e-postasında abonelikten çıkma bağlantısı vardır; yanıt (soru, randevu, onay, red)
 * veya kapanış diziyi durdurur.
 */

export const FOLLOW_UP_DAYS = [2, 7, 14] as const;
export const QUOTE_EXPIRY_NOTICE_DAYS = 2;

export type FollowUpKind = "report" | "quote";

const DAY = 86_400_000;

export interface FollowUpState {
  kind: FollowUpKind | null;
  anchorAt: Date | null;
  /** Gönderilmiş adım sayısı (0 = hiç) */
  step: number;
  stoppedAt: Date | null;
  unsubscribedAt: Date | null;
  marketingConsent: boolean;
  /** Teklif dizisinde: gönderilmiş açık teklifin geçerlilik bitişi */
  quoteValidUntil: Date | null;
  /** İzinsiz tek hatırlatma gönderildi mi */
  expiryNoticeSent: boolean;
}

export type FollowUpDecision =
  | { send: false }
  | { send: true; type: "sequence"; kind: FollowUpKind; step: number }
  | { send: true; type: "expiry" };

export function nextFollowUp(s: FollowUpState, now = new Date()): FollowUpDecision {
  if (!s.kind || !s.anchorAt || s.stoppedAt || s.unsubscribedAt) return { send: false };
  const t = now.getTime();
  if (s.marketingConsent) {
    if (s.step >= FOLLOW_UP_DAYS.length) return { send: false };
    const due = s.anchorAt.getTime() + FOLLOW_UP_DAYS[s.step]! * DAY;
    // Teklif dizisinde geçerliliği dolmuş teklif için takip gönderilmez
    if (s.kind === "quote" && s.quoteValidUntil && s.quoteValidUntil.getTime() <= t)
      return { send: false };
    return t >= due
      ? { send: true, type: "sequence", kind: s.kind, step: s.step + 1 }
      : { send: false };
  }
  if (s.kind === "quote" && s.quoteValidUntil && !s.expiryNoticeSent) {
    const v = s.quoteValidUntil.getTime();
    if (t < v && t >= v - QUOTE_EXPIRY_NOTICE_DAYS * DAY) return { send: true, type: "expiry" };
  }
  return { send: false };
}
