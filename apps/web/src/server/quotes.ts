import {
  AUTHORITY_STATEMENT,
  QUOTE_REJECT_REASONS,
  QUOTE_VALID_DAYS as VALID_DAYS,
  REJECT_TO_LOST,
  revisionNumber,
  type QuoteRejectReason,
} from "@avrupadasat/core/contract";
import { applicableSteps } from "@avrupadasat/core/registration-rules";
import {
  buildQuoteLines,
  PRICE_LIST_VERSION,
  quoteTotals,
  type CompanyForm,
  type PackageCode,
  type QuoteLine,
} from "@avrupadasat/core/pricing";
import { encryptField } from "@avrupadasat/db/crypto";
import { Prisma, type Quote } from "@avrupadasat/db";
import { audit } from "./audit";
import { issueToken } from "./auth";
import { db } from "./db";
import { startFollowUp, stopFollowUp } from "./followups";
import { legalDoc } from "./legal-docs";
import { moveLead } from "./leads";
import { notifyStaff, notifyUsers } from "./notifications";
import { setPackageFrom } from "./subscriptions";
import { emit } from "./outbox";
import { slugify } from "./slug";
import { randomToken, sha256 } from "./tokens";

/** Güncel hizmet şartları sürümü (content/legal; avukat onayı yoksa "-taslak") */
export const termsVersion = () => legalDoc("hizmet-sartlari").version;
export const QUOTE_VALID_DAYS = VALID_DAYS;

export const QUOTE_STATUS_LABEL = {
  DRAFT: "Taslak",
  SENT: "Gönderildi",
  ACCEPTED: "Onaylandı",
  REJECTED: "Reddedildi",
  EXPIRED: "Süresi doldu",
  SUPERSEDED: "Revize edildi",
} as const;

async function nextNumber(tx: Prisma.TransactionClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `AS-${year}-`;
  const last = await tx.quote.findFirst({
    where: { number: { startsWith: prefix }, revision: 1 },
    orderBy: { number: "desc" },
  });
  const n = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, "0")}`;
}

export async function createQuote(args: {
  leadId: string;
  packageCode: PackageCode;
  companyForm: CompanyForm;
  pallets?: number;
  /** Şirket kurulmadan Almanya KDV kaydı kalemi (yalnız companyForm NONE ile) */
  vatRegistration?: boolean;
  actorUserId: string;
}): Promise<Quote> {
  const lines = buildQuoteLines(args.packageCode, args.companyForm, args.pallets, {
    vatRegistration: args.vatRegistration,
  });
  const totals = quoteTotals(lines);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db().$transaction(async (tx) => {
        const lead = await tx.lead.findUniqueOrThrow({ where: { id: args.leadId } });
        // Açık (taslak/gönderilmiş) teklif varsa yeni teklif onun revizyonudur; eskisi geçersiz olur
        const open = await tx.quote.findFirst({
          where: { leadId: lead.id, status: { in: ["DRAFT", "SENT"] } },
          orderBy: { revision: "desc" },
        });
        if (open) await tx.quote.update({ where: { id: open.id }, data: { status: "SUPERSEDED" } });
        const revision = open ? open.revision + 1 : 1;
        const q = await tx.quote.create({
          data: {
            number: open ? revisionNumber(open.number, revision) : await nextNumber(tx),
            revision,
            revisionOfId: open?.id ?? null,
            attribution: (lead.attribution ?? {}) as Prisma.InputJsonValue,
            leadId: lead.id,
            packageCode: args.packageCode,
            companyForm: args.companyForm,
            lines: lines as unknown as Prisma.InputJsonValue,
            ...totals,
            priceListVersion: PRICE_LIST_VERSION,
            validUntil: new Date(Date.now() + QUOTE_VALID_DAYS * 86_400_000),
            createdById: args.actorUserId,
          },
        });
        if (lead.status !== "WON") await moveLead(tx, lead.id, "QUOTED", args.actorUserId);
        await audit(
          {
            actorUserId: args.actorUserId,
            action: "quote.created",
            entity: "Quote",
            entityId: q.id,
            meta: { number: q.number, revision, supersedes: open?.number ?? null },
          },
          tx,
        );
        return q;
      });
    } catch (e) {
      // Eşzamanlı numara çakışması: yeniden dene
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("Teklif numarası üretilemedi");
}

/** Teklifi gönderir: tek kullanımlık olmayan, tahmin edilemez bağlantı üretir (onaya kadar geçerli) */
export async function sendQuote(quoteId: string, actorUserId: string): Promise<string> {
  const token = randomToken();
  await db().$transaction(async (tx) => {
    const q = await tx.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { lead: true } });
    if (q.status === "ACCEPTED") throw new Error("Onaylanmış teklif yeniden gönderilemez");
    if (q.status === "SUPERSEDED") throw new Error("Bu teklifin yerine revizyon açıldı");
    if (!q.lead) throw new Error("Teklifin bağlı talebi yok");
    await tx.quote.update({
      where: { id: q.id },
      data: { status: "SENT", sentAt: new Date(), publicTokenHash: sha256(token) },
    });
    if (q.lead.status !== "WON") await startFollowUp(tx, q.lead.id, "quote");
    await emit(tx, "quote.sent.v1", {
      quoteId: q.id,
      number: q.number,
      email: q.lead.email,
      tokenEnc: encryptField(token),
    });
    await audit({ actorUserId, action: "quote.sent", entity: "Quote", entityId: q.id }, tx);
  });
  return token;
}

export async function quoteByToken(token: string) {
  if (!token || token.length > 100) return null;
  const q = await db().quote.findUnique({
    where: { publicTokenHash: sha256(token) },
    include: { lead: true },
  });
  if (!q) return null;
  if (q.status === "SENT" && q.validUntil < new Date()) {
    return { ...q, status: "EXPIRED" as const };
  }
  return q;
}

export function linesOf(q: Pick<Quote, "lines">): QuoteLine[] {
  return q.lines as unknown as QuoteLine[];
}

export type AcceptResult =
  { ok: true; tenantId: string; email: string; phone: string } | { ok: false; reason: string };

export interface AcceptInput {
  signerName: string;
  signerTitle?: string;
  legalName: string;
  address: string;
  /** Temsil yetkisi beyanı işaretlendi */
  authorized: boolean;
  /** Hizmet şartları ve AVV kabul edildi */
  terms: boolean;
}

/** Bugünün (UTC) gün başı — abonelik dilimi başlangıcı */
const dayStart = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Teklif onayı: tek işlemde firma (tenant), sözleşme kaydı (belge sürümleri + metin özetleri,
 * firma bilgileri, yetki beyanı), sahip kullanıcı, kuruluş adımları, abonelik dilimi ve olaylar
 * oluşturulur. Ardından davet bağlantısı ve onay kopyası gönderilir.
 */
export async function acceptQuote(
  token: string,
  input: AcceptInput,
  ip: string | null,
): Promise<AcceptResult> {
  const name = input.signerName.trim();
  const legalName = input.legalName.trim();
  const address = input.address.trim();
  const title = input.signerTitle?.trim().slice(0, 80) || null;
  if (name.length < 3 || name.length > 120) return { ok: false, reason: "Ad soyad yazın" };
  if (legalName.length < 2 || legalName.length > 200)
    return { ok: false, reason: "Firmanın ticaret unvanını yazın" };
  if (address.length < 8 || address.length > 300)
    return { ok: false, reason: "Firmanın açık adresini yazın" };
  if (!input.authorized) return { ok: false, reason: "Temsil yetkisi beyanını onaylayın" };
  if (!input.terms) return { ok: false, reason: "Şartları onaylamanız gerekiyor" };
  const q = await quoteByToken(token);
  if (!q || !q.lead) return { ok: false, reason: "Teklif bulunamadı" };
  if (q.status !== "SENT")
    return {
      ok: false,
      reason: q.status === "ACCEPTED" ? "Bu teklif zaten onaylandı" : "Bu teklif artık onaylanamaz",
    };
  const lead = q.lead;
  const terms = legalDoc("hizmet-sartlari");
  const avv = legalDoc("avv");

  const existing = await db().user.findUnique({ where: { email: lead.email } });
  if (existing?.staffRole)
    return { ok: false, reason: "Bu e-posta ekip hesabına ait; lütfen bizimle iletişime geçin" };

  const now = new Date();
  const result = await db()
    .$transaction(async (tx) => {
      // Yarış durumu: durum SENT iken koşullu güncelle
      const upd = await tx.quote.updateMany({
        where: { id: q.id, status: "SENT" },
        data: { status: "ACCEPTED", acceptedAt: now, acceptedByName: name, acceptedIp: ip },
      });
      if (upd.count !== 1) throw new Error("ALREADY");

      const baseSlug = slugify(lead.companyName) || "firma";
      const clash = await tx.tenant.count({ where: { slug: { startsWith: baseSlug } } });
      const tenant = await tx.tenant.create({
        data: {
          name: lead.companyName,
          slug: clash ? `${baseSlug}-${clash + 1}` : baseSlug,
          packageCode: q.packageCode,
          status: "ONBOARDING",
          legalName,
          businessAddress: address,
          // Teklifteki şirket modeli ve ürün kategorisi kuruluş adımlarını belirler
          companyForm: q.companyForm,
          sellsElectronics: lead.category === "elektronik",
        },
      });
      await tx.quote.update({ where: { id: q.id }, data: { tenantId: tenant.id } });
      await tx.lead.update({ where: { id: lead.id }, data: { tenantId: tenant.id } });
      await moveLead(tx, lead.id, "WON", null);
      await tx.contract.create({
        data: {
          tenantId: tenant.id,
          quoteId: q.id,
          termsVersion: terms.version,
          termsHash: terms.hash,
          avvVersion: avv.version,
          avvHash: avv.hash,
          signerName: name,
          signerTitle: title,
          signerEmail: lead.email,
          signerIp: ip,
          signedAt: now,
          legalName,
          address,
          authorityStatement: AUTHORITY_STATEMENT,
        },
      });
      await tx.tenantContact.create({
        data: {
          tenantId: tenant.id,
          name,
          title,
          email: lead.email,
          phone: lead.phone,
          isPrimary: true,
        },
      });
      const user = existing ?? (await tx.user.create({ data: { email: lead.email, name } }));
      await tx.membership.create({
        data: { userId: user.id, tenantId: tenant.id, role: "CLIENT_OWNER" },
      });
      // Koşullu kuruluş adımları (core/registration-rules; TODO(verify) danışman onayı)
      await tx.registrationTask.createMany({
        data: applicableSteps({
          companyForm: q.companyForm,
          sellsElectronics: lead.category === "elektronik",
        }).map((step) => ({ tenantId: tenant.id, step })),
      });
      // Abonelik onay gününden başlar (aylık ücret faturada gün bazlı kıst hesaplanır)
      await setPackageFrom(
        tx,
        tenant.id,
        q.packageCode,
        dayStart(now),
        null,
        `Teklif ${q.number} onayı`,
      );
      await emit(
        tx,
        "quote.accepted.v1",
        { quoteId: q.id, packageCode: q.packageCode },
        { tenantId: tenant.id, idempotencyKey: `quote.accepted:${q.id}` },
      );
      await emit(
        tx,
        "contract.signed.v1",
        {
          quoteId: q.id,
          number: q.number,
          email: lead.email,
          companyName: legalName,
          signerName: name,
          signedAt: now.toISOString(),
          termsVersion: terms.version,
          avvVersion: avv.version,
          tokenEnc: encryptField(token),
        },
        { tenantId: tenant.id, idempotencyKey: `contract.signed:${q.id}` },
      );
      await audit(
        {
          action: "quote.accepted",
          entity: "Quote",
          entityId: q.id,
          tenantId: tenant.id,
          meta: {
            signer: "kayıtlı",
            termsVersion: terms.version,
            termsHash: terms.hash,
            avvVersion: avv.version,
            avvHash: avv.hash,
            authorized: true,
          },
          ip,
        },
        tx,
      );
      await audit(
        {
          action: "tenant.created",
          entity: "Tenant",
          entityId: tenant.id,
          tenantId: tenant.id,
          ip,
        },
        tx,
      );
      return { tenantId: tenant.id, userId: user.id, needsInvite: !existing?.passwordHash };
    })
    .catch((e: unknown) => {
      if (e instanceof Error && e.message === "ALREADY") return null;
      throw e;
    });
  if (!result) return { ok: false, reason: "Bu teklif zaten onaylandı" };
  if (result.needsInvite) await issueToken(result.userId, "INVITE");
  return { ok: true, tenantId: result.tenantId, email: lead.email, phone: lead.phone };
}

/** Sorumluya (yoksa satış yetkililerine) bildirim */
async function notifyLeadOwner(
  lead: { assigneeId: string | null },
  n: { type: string; title: string; body?: string; href: string; email?: boolean },
) {
  if (lead.assigneeId) await notifyUsers([lead.assigneeId], n);
  else await notifyStaff("lead.write", n);
}

/**
 * Müşteri teklifi reddeder. Talebin başka açık teklifi yoksa talep "Kaybedildi" olur
 * (neden eşlenir); sorumluya e-postalı bildirim gider.
 */
export async function rejectQuote(
  token: string,
  reason: string,
  note: string,
  ip: string | null,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!(reason in QUOTE_REJECT_REASONS)) return { ok: false, reason: "Bir neden seçin" };
  const q = await quoteByToken(token);
  if (!q || !q.lead) return { ok: false, reason: "Teklif bulunamadı" };
  if (q.status !== "SENT") return { ok: false, reason: "Bu teklif artık yanıtlanamaz" };
  const lead = q.lead;
  const r = reason as QuoteRejectReason;
  const done = await db().$transaction(async (tx) => {
    const upd = await tx.quote.updateMany({
      where: { id: q.id, status: "SENT" },
      data: {
        status: "REJECTED",
        rejectedAt: new Date(),
        rejectReason: r,
        rejectNote: note.trim().slice(0, 1000) || null,
      },
    });
    if (upd.count !== 1) return false;
    const otherOpen = await tx.quote.count({
      where: { leadId: lead.id, id: { not: q.id }, status: { in: ["DRAFT", "SENT"] } },
    });
    if (!otherOpen && lead.status !== "WON")
      await moveLead(tx, lead.id, "LOST", null, {
        lostReason: REJECT_TO_LOST[r],
        lostNote: `Teklif ${q.number} müşteri tarafından reddedildi${note.trim() ? `: ${note.trim().slice(0, 500)}` : ""}`,
      });
    await audit(
      { action: "quote.rejected", entity: "Quote", entityId: q.id, meta: { reason: r }, ip },
      tx,
    );
    return true;
  });
  if (!done) return { ok: false, reason: "Bu teklif artık yanıtlanamaz" };
  await notifyLeadOwner(lead, {
    type: "lead",
    title: `Teklif reddedildi: ${lead.companyName} (${q.number})`,
    body: `Neden: ${QUOTE_REJECT_REASONS[r]}${note.trim() ? ` — ${note.trim().slice(0, 500)}` : ""}`,
    href: `/admin/teklifler/${q.id}`,
    email: true,
  });
  return { ok: true };
}

/** Müşteri teklif sayfasından soru sorar; ekip e-postayla yanıtlar (soru kayıtta kalır) */
export async function askQuoteQuestion(
  token: string,
  body: string,
  ip: string | null,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const text = body.trim();
  if (text.length < 5 || text.length > 2000)
    return { ok: false, reason: "Sorunuzu yazın (5–2000 karakter)" };
  const q = await quoteByToken(token);
  if (!q || !q.lead) return { ok: false, reason: "Teklif bulunamadı" };
  if (q.status !== "SENT") return { ok: false, reason: "Bu teklif artık yanıtlanamaz" };
  const open = await db().quoteQuestion.count({
    where: { quoteId: q.id, answeredAt: null },
  });
  if (open >= 10) return { ok: false, reason: "Yanıt bekleyen çok sayıda sorunuz var" };
  await db().$transaction(async (tx) => {
    const qq = await tx.quoteQuestion.create({ data: { quoteId: q.id, body: text } });
    await stopFollowUp(tx, q.lead!.id);
    await audit(
      { action: "quote.question", entity: "QuoteQuestion", entityId: qq.id, meta: {}, ip },
      tx,
    );
  });
  await notifyLeadOwner(q.lead, {
    type: "lead",
    title: `Teklif sorusu: ${q.lead.companyName} (${q.number})`,
    body: text.slice(0, 1000),
    href: `/admin/teklifler/${q.id}`,
    email: true,
  });
  return { ok: true };
}

export async function markQuestionAnswered(questionId: string, actorUserId: string) {
  await db().quoteQuestion.update({
    where: { id: questionId },
    data: { answeredAt: new Date(), answeredBy: actorUserId },
  });
}

/** Günlük: geçerliliği dolan gönderilmiş teklifleri "Süresi doldu" yapar */
export async function expireQuotes(now = new Date()): Promise<number> {
  const due = await db().quote.findMany({
    where: { status: "SENT", validUntil: { lt: now } },
    select: { id: true, number: true },
  });
  for (const q of due)
    await db().$transaction(async (tx) => {
      const u = await tx.quote.updateMany({
        where: { id: q.id, status: "SENT" },
        data: { status: "EXPIRED" },
      });
      if (u.count)
        await audit({ action: "quote.expired", entity: "Quote", entityId: q.id, meta: {} }, tx);
    });
  return due.length;
}
