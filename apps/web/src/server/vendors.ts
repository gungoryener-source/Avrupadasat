/**
 * Dropship tedarikçileri (D1): başvuru → ekip incelemesi → onay (davet e-postası) / ret / askı.
 * Tedarikçi kullanıcısı firma (tenant) üyesi değildir; yalnız kendi tedarikçi kaydını görür.
 */
import { vendorApplication } from "@avrupadasat/core/catalog";
import type { VendorStatus } from "@avrupadasat/db";
import { z } from "zod";
import { audit } from "./audit";
import { syncCatalogLinks } from "./catalog-seller";
import { issueToken } from "./auth";
import { db } from "./db";
import { notifyStaff, notifyUsers } from "./notifications";
import { hit } from "./rate-limit";

export type ApplyResult =
  | { ok: true; vendorId: string }
  | { ok: false; reason: "invalid"; fieldErrors: Record<string, string> }
  | { ok: false; reason: "rate_limited" | "exists" };

const MSG: Record<string, string> = {
  name: "Firma adını yazın",
  legalName: "Ticaret unvanını yazın",
  contactName: "Yetkili adını yazın",
  email: "Geçerli bir e-posta yazın",
  phone: "Geçerli bir telefon yazın",
  city: "Şehir yazın",
  website: "Web adresi https:// ile başlamalı",
  consentKvkk: "KVKK aydınlatma metnini onaylayın",
  consentTerms: "Tedarikçi şartlarını onaylayın",
};

export async function applyVendor(raw: unknown, ip: string | null): Promise<ApplyResult> {
  const p = vendorApplication.safeParse(raw);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) {
      const k = String(i.path[0] ?? "form");
      fieldErrors[k] ??= MSG[k] ?? "Geçersiz değer";
    }
    return { ok: false, reason: "invalid", fieldErrors };
  }
  if (!(await hit(`vendor-apply:ip:${ip ?? "?"}`, 3, 3600)))
    return { ok: false, reason: "rate_limited" };
  const email = p.data.email.toLowerCase();
  const existing = await db().user.findUnique({
    where: { email },
    include: { vendorMember: true, memberships: true },
  });
  // Ekip, firma veya başka tedarikçi hesabına ait e-postayla başvuru alınmaz
  if (existing && (existing.staffRole || existing.memberships.length || existing.vendorMember))
    return { ok: false, reason: "exists" };
  const v = await db().$transaction(async (tx) => {
    const vendor = await tx.vendor.create({
      data: {
        name: p.data.name,
        legalName: p.data.legalName,
        taxId: p.data.taxId || null,
        email,
        phone: p.data.phone,
        city: p.data.city,
        website: p.data.website ?? null,
        description: p.data.description || null,
        termsAcceptedAt: new Date(),
      },
    });
    const user = existing ?? (await tx.user.create({ data: { email, name: p.data.contactName } }));
    await tx.vendorMember.create({ data: { vendorId: vendor.id, userId: user.id, role: "OWNER" } });
    await audit({ action: "vendor.applied", entity: "Vendor", entityId: vendor.id, ip }, tx);
    return vendor;
  });
  await notifyStaff("vendor.manage", {
    type: "lead",
    title: `Tedarikçi başvurusu: ${p.data.name} (${p.data.city})`,
    href: `/admin/tedarikciler/${v.id}`,
    email: true,
  });
  return { ok: true, vendorId: v.id };
}

/** Ekip kararı. Onayda şifre belirleme daveti gider; askı/ret ürünleri yayından kaldırır. */
export async function setVendorStatus(
  vendorId: string,
  status: Exclude<VendorStatus, "APPLIED">,
  note: string | null,
  actorUserId: string,
) {
  const v = await db().vendor.findUniqueOrThrow({
    where: { id: vendorId },
    include: { members: { include: { user: true } } },
  });
  await db().$transaction(async (tx) => {
    await tx.vendor.update({
      where: { id: vendorId },
      data: {
        status,
        reviewNote: note?.slice(0, 1000) || null,
        ...(status === "APPROVED" && !v.approvedAt
          ? { approvedAt: new Date(), approvedById: actorUserId }
          : {}),
      },
    });
    if (status !== "APPROVED")
      await tx.catalogProduct.updateMany({
        where: { vendorId, status: "APPROVED" },
        data: { status: "ARCHIVED", reviewNote: "Tedarikçi askıya alındı" },
      });
    await audit(
      {
        actorUserId,
        action: "vendor.status_changed",
        entity: "Vendor",
        entityId: vendorId,
        meta: { from: v.status, to: status },
      },
      tx,
    );
  });
  await syncCatalogLinks({ vendorId });
  const TITLE = {
    APPROVED: "Tedarikçi hesabınız onaylandı",
    SUSPENDED: "Tedarikçi hesabınız askıya alındı",
    REJECTED: "Tedarikçi başvurunuz sonuçlandı",
  } as const;
  for (const m of v.members) {
    // Şifresi olmayan (yeni) kullanıcıya hesap açma daveti; diğerlerine bildirim + e-posta
    if (status === "APPROVED" && !m.user.passwordHash)
      await issueToken(m.userId, "INVITE", 72, "vendor");
    else
      await notifyUsers([m.userId], {
        type: "info",
        title: TITLE[status],
        body: note?.slice(0, 500) || undefined,
        href: "/tedarikci-paneli",
        email: true,
      });
  }
}

const profileInput = z.object({
  phone: z.string().trim().min(7).max(30),
  website: z.url().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
});

/** Tedarikçinin kendi düzenleyebildiği alanlar (unvan ve vergi no ekip tarafından değişir) */
export async function updateVendorProfile(vendorId: string, raw: unknown, actorUserId: string) {
  const p = profileInput.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "Telefon ve web adresini kontrol edin" };
  await db().vendor.update({
    where: { id: vendorId },
    data: {
      phone: p.data.phone,
      website: p.data.website ?? null,
      description: p.data.description || null,
    },
  });
  await audit({ actorUserId, action: "vendor.updated", entity: "Vendor", entityId: vendorId });
  return { ok: true as const };
}
