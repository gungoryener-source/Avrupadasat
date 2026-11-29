/**
 * Kuruluş/kayıt adımı güncelleme — şirket bilgisiyle tek işlemde.
 * "Tamam" yapılan adımın resmî değeri (sicil, vergi no, USt-IdNr., EORI, LUCID) zorunludur ve
 * Tenant kaydına yazılır; Şirketim, Vergi ve ekip paneli aynı kayıttan okur.
 */
import {
  COMPANY_FIELD_LABEL,
  normalizeCompanyField,
  STEP_FIELDS,
  type CompanyField,
  type RegistrationStepKey,
} from "@avrupadasat/core/registration";
import { can, canAccessTenant, type Actor } from "@avrupadasat/core/roles";
import { encryptField, type Prisma, type StepStatus } from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { emit } from "./outbox";

export type StepResult =
  { ok: true } | { ok: false; error: string; fieldErrors?: Partial<Record<CompanyField, string>> };

export async function updateRegistrationStep(
  actor: Actor,
  input: {
    tenantId: string;
    step: RegistrationStepKey;
    status: StepStatus;
    note?: string;
    values?: Partial<Record<CompanyField, string>>;
  },
): Promise<StepResult> {
  if (!can(actor.role, "tenant.manage") || !canAccessTenant(actor, input.tenantId))
    return { ok: false, error: "Yetki yok" };
  const fields = STEP_FIELDS[input.step] as readonly CompanyField[];
  const current = await db().tenant.findUniqueOrThrow({
    where: { id: input.tenantId },
    select: {
      registerNumber: true,
      registerCourt: true,
      registeredAt: true,
      taxNumberEnc: true,
      vatId: true,
      eoriNumber: true,
      lucidNumber: true,
    },
  });
  const stored: Record<CompanyField, unknown> = {
    registerNumber: current.registerNumber,
    registerCourt: current.registerCourt,
    registeredAt: current.registeredAt,
    taxNumber: current.taxNumberEnc,
    vatId: current.vatId,
    eoriNumber: current.eoriNumber,
    lucidNumber: current.lucidNumber,
  };
  const data: Prisma.TenantUpdateInput = {};
  const fieldErrors: Partial<Record<CompanyField, string>> = {};
  for (const f of fields) {
    const raw = input.values?.[f] ?? "";
    // Boş bırakılan alan: kayıtlı değer korunur. "Tamam" için kayıtlı değer de yoksa zorunlu.
    // (Vergi no gibi şifreli alanlar formda yeniden gösterilmez; boşsa mevcut değer geçerli.)
    if (!raw.trim() && (input.status !== "TAMAM" || stored[f])) continue;
    const r = normalizeCompanyField(f, raw);
    if (!r.ok) {
      fieldErrors[f] = r.error;
      continue;
    }
    if (f === "taxNumber") data.taxNumberEnc = encryptField(r.value);
    else if (f === "registeredAt") data.registeredAt = new Date(`${r.value}T00:00:00Z`);
    else data[f] = r.value;
  }
  if (Object.keys(fieldErrors).length)
    return {
      ok: false,
      error:
        input.status === "TAMAM"
          ? `Adımı tamamlamak için ${fields.map((f) => COMPANY_FIELD_LABEL[f]).join(", ")} girilmeli`
          : "Değerleri kontrol edin",
      fieldErrors,
    };

  const note = input.note?.trim() || null;
  await db().$transaction(async (tx) => {
    const before = await tx.registrationTask.findUnique({
      where: { tenantId_step: { tenantId: input.tenantId, step: input.step } },
    });
    await tx.registrationTask.upsert({
      where: { tenantId_step: { tenantId: input.tenantId, step: input.step } },
      create: { tenantId: input.tenantId, step: input.step, status: input.status, note },
      update: { status: input.status, note },
    });
    if (Object.keys(data).length) await tx.tenant.update({ where: { id: input.tenantId }, data });
    if (before?.status !== input.status)
      await emit(
        tx,
        "registration.status_changed.v1",
        { step: input.step, status: input.status, note: note ?? undefined },
        { tenantId: input.tenantId },
      );
    await audit(
      {
        actorUserId: actor.userId,
        tenantId: input.tenantId,
        action: "registration.updated",
        entity: "RegistrationTask",
        entityId: input.step,
        // Değerler loglanmaz (vergi no şifreli alandır); yalnız hangi alanların yazıldığı
        meta: { status: input.status, fields: Object.keys(data) },
      },
      tx,
    );
  });
  return { ok: true };
}
