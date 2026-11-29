/**
 * Şirket profili ve vergi takvimi.
 * Resmî alanları (unvan, sicil, vergi no) yalnız ekip günceller; müşteri değişiklik TALEP eder.
 * Vergi takvimi bilgilendirme amaçlıdır; beyanları vergi danışmanı iş ortağı verir.
 */
import { z } from "zod";
import {
  COMPANY_FIELD_LABEL,
  maskIban,
  missingStepValues,
  normalizeCompanyField,
  type CompanyField,
  type RegistrationStepKey,
} from "@avrupadasat/core/registration";
import { can, canAccessTenant, type Actor } from "@avrupadasat/core/roles";
import {
  decryptField,
  encryptField,
  forTenant,
  maskTail,
  type Prisma,
  type WorkStatus,
} from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { notifyTenant } from "./notifications";

export const COMPANY_FORM_LABEL = {
  UG: "UG (haftungsbeschränkt)",
  GMBH: "GmbH",
  NONE: "Türk şirketi (Almanya'da şube/şirket yok)",
} as const;

/** Tablolar için kısa ad */
export const COMPANY_FORM_SHORT = {
  UG: "UG",
  GMBH: "GmbH",
  NONE: "Türk şirketi",
} as const;

/** Yetkili rol önerileri (serbest metin de kabul edilir) */
export const REPRESENTATIVE_ROLES = [
  "Geschäftsführer",
  "Prokurist",
  "Gesellschafter",
  "Gesellschafter-Geschäftsführer",
] as const;

export type Representative = { name: string; role: string };

export async function getCompany(tenantId: string, opts: { revealTax?: boolean } = {}) {
  const t = await db().tenant.findUniqueOrThrow({ where: { id: tenantId } });
  let taxNumber: string | null = null;
  if (t.taxNumberEnc) {
    const plain = decryptField(t.taxNumberEnc);
    taxNumber = opts.revealTax ? plain : maskTail(plain);
  }
  const ibanPlain = t.ibanEnc ? decryptField(t.ibanEnc) : null;
  const reps = Array.isArray(t.representatives) ? (t.representatives as Representative[]) : [];
  return {
    id: t.id,
    name: t.name,
    legalName: t.legalName,
    companyForm: t.companyForm,
    registerNumber: t.registerNumber,
    registerCourt: t.registerCourt,
    businessAddress: t.businessAddress,
    vatId: t.vatId,
    eoriNumber: t.eoriNumber,
    lucidNumber: t.lucidNumber,
    weeeNumber: t.weeeNumber,
    /** IBAN yalnız maskeli (son 4) */
    iban: ibanPlain ? maskIban(ibanPlain) : null,
    vatFrequency: t.vatFrequency as "MONTHLY" | "QUARTERLY" | null,
    intraEuSupplies: t.intraEuSupplies,
    sellsElectronics: t.sellsElectronics,
    taxNumber,
    registeredAt: t.registeredAt,
    status: t.status,
    packageCode: t.packageCode,
    representatives: reps,
    city: t.city,
  };
}

/** Resmî numara alanı: boş bırakılabilir; doluysa kayıt adımıyla aynı kural (core/registration) */
const officialField = (f: CompanyField) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return "";
      const r = normalizeCompanyField(f, v);
      if (!r.ok) {
        ctx.addIssue({ code: "custom", message: r.error });
        return z.NEVER;
      }
      return r.value;
    })
    .optional();

/** Kayıt adımlarının ürettiği değerler (ekip formu varsayılanları; vergi no yalnız maskeli ipucu) */
export function stepValues(c: Awaited<ReturnType<typeof getCompany>>) {
  return {
    registerNumber: c.registerNumber ?? "",
    registerCourt: c.registerCourt ?? "",
    registeredAt: c.registeredAt ? c.registeredAt.toISOString().slice(0, 10) : "",
    taxNumber: "",
    vatId: c.vatId ?? "",
    eoriNumber: c.eoriNumber ?? "",
    lucidNumber: c.lucidNumber ?? "",
    weeeNumber: c.weeeNumber ?? "",
    iban: "",
  };
}

/** "Tamam" görünen ama şirket kaydında değeri olmayan adımlar (tutarsızlık uyarısı) */
export function stepGaps(
  c: Awaited<ReturnType<typeof getCompany>>,
  steps: { step: RegistrationStepKey; status: string }[],
) {
  const values = {
    registerNumber: c.registerNumber,
    registerCourt: c.registerCourt,
    registeredAt: c.registeredAt,
    taxNumber: c.taxNumber,
    vatId: c.vatId,
    eoriNumber: c.eoriNumber,
    lucidNumber: c.lucidNumber,
    weeeNumber: c.weeeNumber,
    iban: c.iban,
  };
  const out = new Map<RegistrationStepKey, string[]>();
  for (const s of steps)
    if (s.status === "TAMAM") {
      const miss = missingStepValues(s.step, values);
      if (miss.length)
        out.set(
          s.step,
          miss.map((f) => COMPANY_FIELD_LABEL[f]),
        );
    }
  return out;
}

/** Adımın müşteriye gösterilecek resmî değeri (ör. "DE123456789"); vergi no maskeli */
export function stepValueText(
  c: Awaited<ReturnType<typeof getCompany>>,
  step: RegistrationStepKey,
): string | null {
  switch (step) {
    case "TICARET_SICILI":
      return c.registerNumber
        ? `${c.registerNumber}${c.registerCourt ? ` · ${c.registerCourt}` : ""}`
        : null;
    case "VERGI_NO":
      return c.taxNumber;
    case "UST_ID":
      return c.vatId;
    case "EORI":
      return c.eoriNumber;
    case "LUCID":
      return c.lucidNumber;
    case "WEEE":
      return c.weeeNumber;
    case "BANKA":
      return c.iban;
    default:
      return null;
  }
}

/**
 * Müşteriye gösterilecek durum: "Tamam" ama değeri şirket kaydında yoksa "Sürüyor" gösterilir —
 * böylece "Tamamlandı" ile "Henüz girilmedi" aynı anda görünmez.
 */
export function effectiveStepStatus<S extends string>(
  c: Awaited<ReturnType<typeof getCompany>>,
  step: RegistrationStepKey,
  status: S,
): S | "SURUYOR" {
  if (status !== "TAMAM") return status;
  return stepGaps(c, [{ step, status }]).has(step) ? "SURUYOR" : status;
}

const companyInput = z.object({
  legalName: z.string().trim().max(200).optional(),
  companyForm: z.enum(["UG", "GMBH", "NONE"]).optional(),
  registerNumber: z.string().trim().max(40).optional(),
  registerCourt: z.string().trim().max(80).optional(),
  businessAddress: z.string().trim().max(300).optional(),
  vatId: officialField("vatId"),
  taxNumber: z.string().trim().max(30).optional(),
  eoriNumber: officialField("eoriNumber"),
  lucidNumber: officialField("lucidNumber"),
  weeeNumber: officialField("weeeNumber"),
  vatFrequency: z.enum(["MONTHLY", "QUARTERLY"]).optional(),
  intraEuSupplies: z.boolean().optional(),
  sellsElectronics: z.boolean().optional(),
  registeredAt: z.union([z.literal(""), z.coerce.date()]).optional(),
  status: z.enum(["ONBOARDING", "ACTIVE", "PAUSED", "CLOSED"]).optional(),
  representatives: z
    .array(z.object({ name: z.string().trim().min(2).max(120), role: z.string().trim().max(80) }))
    .max(10)
    .optional(),
});

/** Ekip: şirket profilini günceller (tenant.manage) */
export async function updateCompany(
  actor: Actor,
  tenantId: string,
  input: unknown,
  ip?: string | null,
) {
  if (!can(actor.role, "tenant.manage") || !canAccessTenant(actor, tenantId))
    return { ok: false as const, error: "Yetki yok" };
  const p = companyInput.safeParse(input);
  if (!p.success) {
    const fe: Record<string, string> = {};
    for (const i of p.error.issues) fe[String(i.path[0])] ??= i.message;
    return { ok: false as const, error: "Formu kontrol edin", fieldErrors: fe };
  }
  const d = p.data;
  const data: Prisma.TenantUpdateInput = {};
  for (const k of [
    "legalName",
    "registerNumber",
    "registerCourt",
    "businessAddress",
    "vatId",
    "eoriNumber",
    "lucidNumber",
    "weeeNumber",
  ] as const)
    if (d[k] !== undefined) data[k] = d[k] || null;
  if (d.companyForm) data.companyForm = d.companyForm;
  if (d.vatFrequency) data.vatFrequency = d.vatFrequency;
  if (d.intraEuSupplies !== undefined) data.intraEuSupplies = d.intraEuSupplies;
  if (d.sellsElectronics !== undefined) data.sellsElectronics = d.sellsElectronics;
  if (d.status) data.status = d.status;
  if (d.registeredAt !== undefined)
    data.registeredAt = d.registeredAt === "" ? null : d.registeredAt;
  if (d.taxNumber !== undefined) data.taxNumberEnc = d.taxNumber ? encryptField(d.taxNumber) : null;
  if (d.representatives) data.representatives = d.representatives;
  await db().tenant.update({ where: { id: tenantId }, data });
  await audit({
    actorUserId: actor.userId,
    tenantId,
    action: "company.updated",
    entity: "Tenant",
    entityId: tenantId,
    // Vergi numarası değeri loglanmaz
    meta: { fields: Object.keys(d) },
    ip,
  });
  return { ok: true as const };
}

/* ---------------- Vergi takvimi ---------------- */

export const TAX_KIND_LABEL: Record<string, string> = {
  UST_VA: "KDV ön beyanı (USt-Voranmeldung)",
  ZM: "Özet beyan (Zusammenfassende Meldung)",
  UST_JAHR: "Yıllık KDV beyanı",
  JAHRESABSCHLUSS: "Yıllık bilanço",
  DIGER: "Diğer",
};

const filingInput = z.object({
  kind: z.enum(Object.keys(TAX_KIND_LABEL) as [string, ...string[]]),
  period: z
    .string()
    .trim()
    .regex(/^\d{4}(-(0[1-9]|1[0-2]|Q[1-4]))?$/, "Dönem: 2026, 2026-11 veya 2026-Q4"),
  dueAt: z.coerce.date(),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "ATTENTION"]).default("PENDING"),
  note: z.string().trim().max(1000).optional(),
});

export async function listFilings(tenantId: string) {
  return forTenant(db(), tenantId).taxFiling.findMany({ orderBy: { dueAt: "desc" }, take: 60 });
}

/** Finans: beyan ekle/güncelle (aynı tür + dönem tekildir) */
export async function upsertFiling(
  actor: Actor,
  tenantId: string,
  input: unknown,
  ip?: string | null,
) {
  if (!can(actor.role, "tax.write") || !canAccessTenant(actor, tenantId))
    return { ok: false as const, error: "Yetki yok" };
  const p = filingInput.safeParse(input);
  if (!p.success) {
    const fe: Record<string, string> = {};
    for (const i of p.error.issues) fe[String(i.path[0])] ??= i.message;
    return { ok: false as const, error: "Formu kontrol edin", fieldErrors: fe };
  }
  const prev = await db().taxFiling.findUnique({
    where: { tenantId_kind_period: { tenantId, kind: p.data.kind, period: p.data.period } },
  });
  const f = await db().taxFiling.upsert({
    where: { tenantId_kind_period: { tenantId, kind: p.data.kind, period: p.data.period } },
    create: {
      tenantId,
      ...p.data,
      status: p.data.status as WorkStatus,
      note: p.data.note || null,
      updatedById: actor.userId,
    },
    update: {
      dueAt: p.data.dueAt,
      status: p.data.status as WorkStatus,
      note: p.data.note || null,
      updatedById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    tenantId,
    action: "tax.updated",
    entity: "TaxFiling",
    entityId: f.id,
    meta: { kind: f.kind, period: f.period, status: f.status },
    ip,
  });
  if (!prev || prev.status !== f.status)
    await notifyTenant(tenantId, {
      type: "tax",
      title: `${TAX_KIND_LABEL[f.kind] ?? f.kind} ${f.period}: ${f.status === "COMPLETED" ? "verildi" : f.status === "ATTENTION" ? "ilgi gerekiyor" : f.status === "IN_PROGRESS" ? "hazırlanıyor" : "planlandı"}`,
      href: "/panel/vergi",
      email: f.status === "ATTENTION",
    });
  return { ok: true as const, id: f.id };
}

/** Bir sonraki ayların aylık KDV ön beyanı son tarihleri (ertesi ayın 10'u) — ekip tek tıkla ekler */
export function nextMonthlyVatDeadlines(from: Date, months = 3) {
  const out: { period: string; dueAt: Date }[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
    const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const due = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 10, 12));
    out.push({ period, dueAt: due });
  }
  return out;
}
