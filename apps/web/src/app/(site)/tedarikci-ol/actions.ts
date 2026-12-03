"use server";
import { CHALLENGE_FAILED_MESSAGE, guardForm } from "@/server/form-guard";
import { clientIp } from "@/server/session";
import { applyVendor } from "@/server/vendors";

export type VendorApplyState =
  { ok: true } | { ok: false; error?: string; fieldErrors?: Record<string, string> } | undefined;

export async function applyVendorAction(
  _: VendorApplyState,
  fd: FormData,
): Promise<VendorApplyState> {
  const ip = await clientIp();
  const guard = await guardForm(fd, ip);
  if (guard === "bot") return { ok: false, error: "Gönderilemedi." };
  if (guard === "challenge_failed") return { ok: false, error: CHALLENGE_FAILED_MESSAGE };
  const opt = (k: string) => {
    const v = String(fd.get(k) ?? "").trim();
    return v ? v : undefined;
  };
  const r = await applyVendor(
    {
      name: String(fd.get("name") ?? ""),
      legalName: String(fd.get("legalName") ?? ""),
      taxId: opt("taxId"),
      contactName: String(fd.get("contactName") ?? ""),
      email: String(fd.get("email") ?? "")
        .trim()
        .toLowerCase(),
      phone: String(fd.get("phone") ?? ""),
      city: String(fd.get("city") ?? ""),
      // "website" adı bal küpü alanına ayrıldı
      website: opt("webAddress"),
      description: opt("description"),
      consentKvkk: fd.get("consentKvkk") === "on",
      consentTerms: fd.get("consentTerms") === "on",
    },
    ip,
  );
  if (r.ok) return { ok: true };
  if (r.reason === "invalid") return { ok: false, fieldErrors: r.fieldErrors };
  if (r.reason === "rate_limited")
    return {
      ok: false,
      error: "Kısa sürede çok fazla başvuru gönderildi. Daha sonra tekrar deneyin.",
    };
  // Hesap var: e-postanın kayıtlı olduğunu ifşa etmeden yönlendir
  return {
    ok: false,
    error:
      "Bu e-postayla başvuru alınamadı. Hesabınız varsa giriş yapın ya da bizimle iletişime geçin.",
  };
}
