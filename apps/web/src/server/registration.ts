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
import { applicableSteps } from "@avrupadasat/core/registration-rules";
import { can, canAccessTenant, type Actor } from "@avrupadasat/core/roles";
import { encryptField, type Prisma, type StepStatus } from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { emit } from "./outbox";
import { generateTaxCalendar } from "./tax-calendar";

export type StepResult =
  { ok: true } | { ok: false; error: string; fieldErrors?: Partial<Record<CompanyField, string>> };

/**
 * Firmaya uygulanan adımlar eksikse oluşturur (şirket türü / elektronik değişince yeni adım eklenir).
 * Artık uygulanmayan adımlar silinmez; müşteri görünümünde gizlenir (applicable=false).
 */
export async function ensureRegistrationSteps(tenantId: string) {
  const t = await db().tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { companyForm: true, sellsElectronics: true },
  });
  const steps = applicableSteps({
    companyForm: t.companyForm,
    sellsElectronics: t.sellsElectronics,
  });
  await db().registrationTask.createMany({
    data: steps.map((step) => ({ tenantId, step })),
    skipDuplicates: true,
  });
  return steps;
}

export async function updateRegistrationStep(
  actor: Actor,
  input: {
    tenantId: string;
    step: RegistrationStepKey;
    status: StepStatus;
    note?: string;
    values?: Partial<Record<CompanyField, string>>;
    /** Hedef tarih (YYYY-AA-GG; boş = kaldır) */
    dueAt?: string;
    /** Sorumlu ekip üyesi (boş = atanmadı) */
    assigneeId?: string;
    /** Adım belgesi (firmanın belgelerinden; boş = yok) */
    documentId?: string;
    /** Bu firmada gerekli değil */
    notRequired?: boolean;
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
      ibanEnc: true,
      weeeNumber: true,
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
    iban: current.ibanEnc,
    weeeNumber: current.weeeNumber,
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
    else if (f === "iban") data.ibanEnc = encryptField(r.value);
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
  const extra: Prisma.RegistrationTaskUncheckedUpdateInput = {};
  if (input.dueAt !== undefined) {
    if (input.dueAt && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueAt))
      return { ok: false, error: "Hedef tarih geçersiz" };
    extra.dueAt = input.dueAt ? new Date(`${input.dueAt}T12:00:00Z`) : null;
  }
  if (input.assigneeId !== undefined) {
    if (input.assigneeId) {
      const u = await db().user.findFirst({
        where: { id: input.assigneeId, staffRole: { not: null }, disabledAt: null },
        select: { id: true },
      });
      if (!u) return { ok: false, error: "Sorumlu ekip üyesi değil" };
    }
    extra.assigneeId = input.assigneeId || null;
  }
  if (input.documentId !== undefined) {
    if (input.documentId) {
      // IDOR koruması: belge aynı firmaya ait olmalı
      const d = await db().document.findFirst({
        where: { id: input.documentId, tenantId: input.tenantId },
        select: { id: true },
      });
      if (!d) return { ok: false, error: "Belge bu firmaya ait değil" };
    }
    extra.documentId = input.documentId || null;
  }
  if (input.notRequired !== undefined) extra.notRequired = input.notRequired;

  await db().$transaction(async (tx) => {
    const before = await tx.registrationTask.findUnique({
      where: { tenantId_step: { tenantId: input.tenantId, step: input.step } },
    });
    await tx.registrationTask.upsert({
      where: { tenantId_step: { tenantId: input.tenantId, step: input.step } },
      create: {
        ...(extra as Omit<Prisma.RegistrationTaskUncheckedCreateInput, "tenantId" | "step">),
        tenantId: input.tenantId,
        step: input.step,
        status: input.status,
        note,
      },
      update: { status: input.status, note, ...extra },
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
        meta: { status: input.status, fields: Object.keys(data), extra: Object.keys(extra) },
      },
      tx,
    );
  });
  // USt-IdNr. kaydı tamamlanınca beyan takvimi kendiliğinden oluşur (yalnız eksik satırlar)
  if (input.step === "UST_ID" && input.status === "TAMAM")
    await generateTaxCalendar(input.tenantId);
  return { ok: true };
}
