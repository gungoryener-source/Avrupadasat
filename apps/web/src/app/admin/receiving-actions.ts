"use server";
import { revalidatePath } from "next/cache";
import {
  assignReceiveLocations,
  completeCounted,
  receivingState,
  scanReceive,
  setLineCount,
  setLineLot,
  type ReceivingState,
  type ScanOutcome,
} from "@/server/receiving";
import { requireStaff } from "@/server/session";

export type ConsoleResult = {
  state: ReceivingState | null;
  scan?: ScanOutcome;
  error?: string;
  done?: boolean;
};

async function actor() {
  return (await requireStaff("shipment.write")).actor;
}

export async function scanReceiveAction(
  shipmentId: string,
  code: string,
  qty: number,
  damaged: boolean,
): Promise<ConsoleResult> {
  const a = await actor();
  const scan = await scanReceive(a, shipmentId, code, qty, damaged);
  return { scan, state: await receivingState(a, shipmentId) };
}

export async function setLineCountAction(
  shipmentId: string,
  lineId: string,
  counted: number,
  damaged: number,
): Promise<ConsoleResult> {
  const a = await actor();
  const r = await setLineCount(a, shipmentId, lineId, counted, damaged);
  return { error: r.ok ? undefined : r.error, state: await receivingState(a, shipmentId) };
}

export async function setLineLocationAction(
  shipmentId: string,
  sku: string,
  location: string,
): Promise<ConsoleResult> {
  const a = await actor();
  const st = await receivingState(a, shipmentId);
  if (!st) return { state: null, error: "Yetki yok" };
  const tenantId = st.tenantId;
  const r = await assignReceiveLocations(a, tenantId, [], { [sku]: location });
  return { error: r.ok ? undefined : r.error, state: await receivingState(a, shipmentId) };
}

export async function setLineLotAction(
  shipmentId: string,
  lineId: string,
  lotNo: string,
  expiresAt: string,
): Promise<ConsoleResult> {
  const a = await actor();
  const r = await setLineLot(a, shipmentId, lineId, lotNo, expiresAt);
  return { error: r.ok ? undefined : r.error, state: await receivingState(a, shipmentId) };
}

export async function completeReceiveAction(
  shipmentId: string,
  acceptDiff: boolean,
): Promise<ConsoleResult> {
  const a = await actor();
  const r = await completeCounted(a, shipmentId, acceptDiff);
  if (r.ok) revalidatePath(`/admin/sevkiyatlar/${shipmentId}`);
  return { error: r.error, done: r.ok, state: await receivingState(a, shipmentId) };
}
