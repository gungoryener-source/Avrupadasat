import { verifyTurnstile } from "./turnstile";

export type GuardResult = "ok" | "bot" | "challenge_failed";

/**
 * Herkese açık form koruması (sunucu tarafı):
 * 1. Bal küpü alanı doluysa → "bot" (çağıran sessizce başarı döner; bota ipucu verilmez)
 * 2. TURNSTILE_SECRET_KEY tanımlıysa jeton doğrulanır; değilse bu adım geçer
 *    (o durumda koruma bal küpü + çağıranın rate limit'idir).
 */
export async function guardForm(fd: FormData, ip: string | null): Promise<GuardResult> {
  if (String(fd.get("website") ?? "") !== "") return "bot";
  const ok = await verifyTurnstile(fd.get("cf-turnstile-response")?.toString(), ip);
  return ok ? "ok" : "challenge_failed";
}

export const CHALLENGE_FAILED_MESSAGE =
  "Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.";
