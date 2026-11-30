"use server";
import { redirect } from "next/navigation";
import { CHALLENGE_FAILED_MESSAGE, guardForm } from "@/server/form-guard";
import { hit } from "@/server/rate-limit";
import { createReturnRequest, lookupOrderForReturn, MAX_PHOTOS } from "@/server/returns";
import { clientIp } from "@/server/session";

export type RetoureState = { error?: string } | undefined;

const LOOKUP_ERROR: Record<string, string> = {
  not_found:
    "Wir konnten keine Bestellung mit dieser Bestellnummer und Postleitzahl finden. Bitte prüfen Sie Ihre Angaben.",
  not_shipped:
    "Diese Bestellung wurde noch nicht versendet. Eine Rücksendung ist erst nach Erhalt möglich.",
  window_closed: "Die Rückgabefrist für diese Bestellung ist abgelaufen.",
};

/** Bestellnummer + PLZ → süreli anahtar. IP başına 15 dakikada 10 deneme. */
export async function lookupAction(_: RetoureState, fd: FormData): Promise<RetoureState> {
  const ip = await clientIp();
  const g = await guardForm(fd, ip);
  if (g === "bot") return { error: LOOKUP_ERROR.not_found };
  if (g === "challenge_failed") return { error: CHALLENGE_FAILED_MESSAGE };
  if (!(await hit(`retoure:${ip ?? "?"}`, 10, 900)))
    return { error: "Zu viele Versuche. Bitte versuchen Sie es in 15 Minuten erneut." };
  const r = await lookupOrderForReturn(
    String(fd.get("orderNo") ?? ""),
    String(fd.get("zip") ?? ""),
  );
  if (!r.ok) return { error: LOOKUP_ERROR[r.error] };
  redirect(`/retoure/${r.token}`);
}

export async function createAction(_: RetoureState, fd: FormData): Promise<RetoureState> {
  const ip = await clientIp();
  if (!(await hit(`retoure-create:${ip ?? "?"}`, 10, 900)))
    return { error: "Zu viele Versuche. Bitte versuchen Sie es später erneut." };
  const token = String(fd.get("token") ?? "");
  const items = fd
    .getAll("sku")
    .map(String)
    .map((sku) => ({
      sku,
      quantity: Number(fd.get(`q:${sku}`) ?? 0),
      reason: String(fd.get(`r:${sku}`) ?? ""),
    }));
  const photos = await Promise.all(
    fd
      .getAll("photos")
      .filter((f): f is File => f instanceof File && f.size > 0)
      .slice(0, MAX_PHOTOS + 1)
      .map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) })),
  );
  const r = await createReturnRequest(token, {
    items,
    comment: String(fd.get("comment") ?? ""),
    email: String(fd.get("email") ?? ""),
    photos,
  });
  if (!r.ok) return { error: r.error };
  redirect(`/retoure/bestaetigt?rma=${encodeURIComponent(r.rmaCode)}`);
}
