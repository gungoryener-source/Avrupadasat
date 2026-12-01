"use server";
import { acceptQuote, askQuoteQuestion, rejectQuote } from "@/server/quotes";
import { hit } from "@/server/rate-limit";
import { clientIp } from "@/server/session";

export type AcceptState = { ok?: true; error?: string } | undefined;

export async function acceptQuoteAction(_: AcceptState, fd: FormData): Promise<AcceptState> {
  const ip = await clientIp();
  if (!(await hit(`accept:ip:${ip ?? "?"}`, 10, 3600)))
    return { error: "Çok fazla deneme. Biraz sonra tekrar deneyin." };
  const r = await acceptQuote(
    String(fd.get("token") ?? ""),
    {
      signerName: String(fd.get("name") ?? ""),
      signerTitle: String(fd.get("title") ?? ""),
      legalName: String(fd.get("legalName") ?? ""),
      address: String(fd.get("address") ?? ""),
      authorized: fd.get("authorized") === "on",
      terms: fd.get("terms") === "on",
    },
    ip,
  );
  return r.ok ? { ok: true } : { error: r.reason };
}

export type ReplyState = { ok?: true; error?: string } | undefined;

export async function rejectQuoteAction(_: ReplyState, fd: FormData): Promise<ReplyState> {
  const ip = await clientIp();
  if (!(await hit(`reject:ip:${ip ?? "?"}`, 10, 3600)))
    return { error: "Çok fazla deneme. Biraz sonra tekrar deneyin." };
  const r = await rejectQuote(
    String(fd.get("token") ?? ""),
    String(fd.get("reason") ?? ""),
    String(fd.get("note") ?? ""),
    ip,
  );
  return r.ok ? { ok: true } : { error: r.reason };
}

export async function askQuestionAction(_: ReplyState, fd: FormData): Promise<ReplyState> {
  const ip = await clientIp();
  if (!(await hit(`question:ip:${ip ?? "?"}`, 10, 3600)))
    return { error: "Çok fazla deneme. Biraz sonra tekrar deneyin." };
  const r = await askQuoteQuestion(String(fd.get("token") ?? ""), String(fd.get("body") ?? ""), ip);
  return r.ok ? { ok: true } : { error: r.reason };
}
