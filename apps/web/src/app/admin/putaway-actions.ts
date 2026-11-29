"use server";
import { putaway, type PutawayOutcome } from "@/server/receiving";
import { requireStaff } from "@/server/session";

/** Raf değişikliği: ürün okutulur, ardından hedef raf okutulur */
export async function putawayAction(product: string, shelf: string): Promise<PutawayOutcome> {
  const s = await requireStaff("stock.write");
  return putaway(s.actor, product, shelf);
}
