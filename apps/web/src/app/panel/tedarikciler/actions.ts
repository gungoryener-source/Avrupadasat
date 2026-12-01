"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSupplier,
  rotateSupplierToken,
  setProductFulfillment,
  setSupplierActive,
} from "@/server/dropship";
import { env } from "@/server/env";
import { requireClient } from "@/server/session";

export type LinkState = { link?: string; error?: string } | undefined;

/** Tedarikçi ekleme: portal bağlantısı yalnız bir kez gösterilir */
export async function createSupplierAction(_: LinkState, fd: FormData): Promise<LinkState> {
  const s = await requireClient("catalog.write");
  const r = await createSupplier(
    s.actor.tenantId,
    {
      name: String(fd.get("name") ?? ""),
      email: String(fd.get("email") ?? ""),
      country: String(fd.get("country") ?? "TR"),
      leadTimeDays: Number(fd.get("leadTimeDays") ?? 3),
    },
    s.userId,
  );
  revalidatePath("/panel/tedarikciler");
  return r.ok ? { link: `${env.appUrl}/tedarikci/${r.token}` } : { error: r.error };
}

export async function rotateSupplierAction(_: LinkState, fd: FormData): Promise<LinkState> {
  const s = await requireClient("catalog.write");
  const t = await rotateSupplierToken(s.actor.tenantId, z.string().parse(fd.get("id")), s.userId);
  return t ? { link: `${env.appUrl}/tedarikci/${t}` } : { error: "Tedarikçi bulunamadı" };
}

export async function toggleSupplierAction(fd: FormData) {
  const s = await requireClient("catalog.write");
  await setSupplierActive(
    s.actor.tenantId,
    z.string().parse(fd.get("id")),
    fd.get("active") === "1",
    s.userId,
  );
  revalidatePath("/panel/tedarikciler");
}

export type FulfillState = { ok?: true; error?: string } | undefined;

export async function productFulfillmentAction(
  _: FulfillState,
  fd: FormData,
): Promise<FulfillState> {
  const s = await requireClient("catalog.write");
  const id = z.string().parse(fd.get("id"));
  const mode = z.enum(["WAREHOUSE", "DROPSHIP"]).parse(fd.get("mode"));
  const r = await setProductFulfillment(
    s.actor.tenantId,
    id,
    mode,
    String(fd.get("supplierId") ?? "") || null,
    String(fd.get("supplierSku") ?? "") || null,
    s.userId,
  );
  revalidatePath(`/panel/stok/urun/${id}`);
  return r.ok ? { ok: true } : { error: r.error };
}
