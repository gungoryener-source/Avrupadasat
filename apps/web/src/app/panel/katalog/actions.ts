"use server";
import { revalidatePath } from "next/cache";
import { parseEuro, type PriceRule } from "@avrupadasat/core/catalog";
import { addToStore, setPriceRule, unlinkFromStore } from "@/server/catalog-seller";
import { requireClient } from "@/server/session";

export type AddState = { ok?: string; error?: string } | undefined;

function ruleFrom(fd: FormData): PriceRule | null {
  const pct = String(fd.get("markupPct") ?? "").trim();
  const fixed = String(fd.get("markupFixed") ?? "").trim();
  const markupPct = pct === "" ? null : Number.parseInt(pct, 10);
  const markupFixedCents = fixed === "" ? null : parseEuro(fixed);
  if (markupPct !== null && !Number.isFinite(markupPct)) return null;
  if (fixed !== "" && markupFixedCents === null) return null;
  if (markupPct === null && markupFixedCents === null) return null;
  return { markupPct, markupFixedCents, round99: fd.get("round99") === "on" };
}

export async function addToStoreAction(_: AddState, fd: FormData): Promise<AddState> {
  const s = await requireClient("catalog.write");
  const rule = ruleFrom(fd);
  if (!rule) return { error: "Marj yüzdesi veya sabit marj girin" };
  const ids = fd.getAll("variantId").map(String);
  const r = await addToStore(s.actor.tenantId, s.userId, ids, rule);
  if (!r.ok) return { error: r.error };
  revalidatePath(`/panel/katalog/${String(fd.get("productId") ?? "")}`);
  return {
    ok:
      r.added > 0
        ? `${r.added} ürün mağazanıza eklendi.${r.skipped ? ` ${r.skipped} zaten ekliydi.` : ""} Almanca içeriği onayladıktan sonra kanallara gönderebilirsiniz.`
        : "Seçilen ürünler zaten mağazanızda.",
  };
}

export async function setPriceRuleAction(fd: FormData) {
  const s = await requireClient("catalog.write");
  const rule = ruleFrom(fd);
  if (rule)
    await setPriceRule(s.actor.tenantId, String(fd.get("stockItemId") ?? ""), rule, s.userId);
  revalidatePath(`/panel/katalog/${String(fd.get("productId") ?? "")}`);
}

export async function unlinkAction(fd: FormData) {
  const s = await requireClient("catalog.write");
  await unlinkFromStore(s.actor.tenantId, String(fd.get("stockItemId") ?? ""), s.userId);
  revalidatePath(`/panel/katalog/${String(fd.get("productId") ?? "")}`);
}
