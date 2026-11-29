"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/server/session";
import {
  cancelStocktake,
  completeStocktake,
  countScan,
  openStocktake,
  setCount,
  stocktakeState,
  type CountScanOutcome,
  type StocktakeState,
} from "@/server/stocktake";

export type StocktakeResult = {
  state: StocktakeState | null;
  scan?: CountScanOutcome;
  error?: string;
  done?: string;
};

async function actor() {
  return (await requireStaff("stock.write")).actor;
}

export async function openStocktakeAction(fd: FormData) {
  const a = await actor();
  const tenantId = z.string().min(1).parse(fd.get("tenantId"));
  const r = await openStocktake(
    a,
    tenantId,
    String(fd.get("scope") ?? ""),
    String(fd.get("note") ?? ""),
  );
  if (!r.ok) redirect(`/admin/stok/sayim?hata=${encodeURIComponent(r.error)}`);
  redirect(`/admin/stok/sayim/${r.id}`);
}

export async function countScanAction(
  id: string,
  code: string,
  location: string | null,
  qty: number,
  lineId?: string,
): Promise<StocktakeResult> {
  const a = await actor();
  const scan = await countScan(a, id, code, location, qty, lineId);
  return { scan, state: await stocktakeState(a, id) };
}

export async function setCountAction(
  id: string,
  lineId: string,
  counted: number | null,
): Promise<StocktakeResult> {
  const a = await actor();
  const r = await setCount(a, id, lineId, counted);
  return { error: r.ok ? undefined : r.error, state: await stocktakeState(a, id) };
}

export async function completeStocktakeAction(
  id: string,
  uncountedAsZero: boolean,
): Promise<StocktakeResult> {
  const a = await actor();
  const r = await completeStocktake(a, id, uncountedAsZero);
  if (r.ok) revalidatePath("/admin/stok/sayim");
  return {
    error: r.ok ? undefined : r.error,
    done: r.ok ? `Sayım stoğa işlendi: ${r.adjusted} satırda düzeltme yapıldı.` : undefined,
    state: await stocktakeState(a, id),
  };
}

export async function cancelStocktakeAction(id: string): Promise<StocktakeResult> {
  const a = await actor();
  const r = await cancelStocktake(a, id);
  revalidatePath("/admin/stok/sayim");
  return { error: r.ok ? undefined : r.error, state: await stocktakeState(a, id) };
}
