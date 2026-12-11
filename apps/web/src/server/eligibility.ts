/**
 * Ücretsiz Avrupa Uygunluk Raporu (Faz 6b): taslak → ekip düzenler → onaylayıp gönderir.
 * Gönderilen sürüm kilitlidir; düzeltme yeni sürüm açar (eski bağlantı geçerli kalır, sayfada
 * "daha yeni sürüm var" uyarısı yoktur — müşteriye yeni bağlantı gider).
 * İçerik hesapları core/eligibility'de; kontrol listesi sitedeki ön kontrol kurallarından (content/wizard).
 */
import {
  REPORT_VALID_DAYS,
  reportContent,
  suggestChannels,
  type ReportAnswers,
  type ReportContent,
} from "@avrupadasat/core/eligibility";
import { leadProfile } from "@avrupadasat/core/events";
import {
  gtipRules,
  mergeChecklist,
  normalizeGtip,
  percentFromDuty,
  type TariffSnapshot,
} from "@avrupadasat/core/import-check";
import { isDemo } from "@avrupadasat/core/demo";
import { SCENARIOS } from "@avrupadasat/core/offer";
import type { Prisma } from "@avrupadasat/db";
import { encryptField } from "@avrupadasat/db/crypto";
import { evaluate } from "../content/wizard";
import { audit } from "./audit";
import { db } from "./db";
import { startFollowUp } from "./followups";
import { notifyStaff } from "./notifications";
import { lookupTariff } from "./taric";
import { moveLead } from "./leads";
import { emit } from "./outbox";
import { randomToken, sha256 } from "./tokens";

type LeadLike = { category: string; profile: unknown };

/** Talep formundaki yanıtlardan rapor girdilerinin ilk hali (ekip düzeltir) */
export function initialAnswers(lead: LeadLike): ReportAnswers {
  const p = leadProfile.safeParse(lead.profile);
  const channels = p.success ? (p.data.channels ?? []) : [];
  const b2b = channels.includes("b2b");
  const other = channels.some((c) => c !== "b2b" && c !== "unsure");
  const cats = ["tekstil", "mobilya", "gida", "kozmetik", "ev-mutfak", "elektronik", "oyuncak"];
  return {
    category: (cats.includes(lead.category) ? lead.category : "diger") as ReportAnswers["category"],
    electric: lead.category === "elektronik",
    battery: false,
    foodContact: lead.category === "ev-mutfak",
    buyers: b2b && other ? "both" : b2b ? "B2B" : "B2C",
    stockInGermany: true,
  };
}

/** Yanıtlardan ve GTİP'ten türeyen kısımları (kontrol listesi) yeniden üretir */
export function withDerived(c: ReportContent): ReportContent {
  const base = evaluate(c.answers);
  const g = normalizeGtip(c.product?.gtip ?? "");
  const extra = g
    ? gtipRules(g, {
        consumer: c.answers.buyers !== "B2B",
        electric: c.answers.electric,
        battery: c.answers.battery,
        foodContact: c.answers.foodContact,
      })
    : [];
  return { ...c, checklist: mergeChecklist(base, extra) };
}

/** GTİP için yerel TARIC verisinden rapora konacak özet; bulunamazsa null */
export async function tariffFor(gtip: string, now = new Date()): Promise<TariffSnapshot | null> {
  const g = normalizeGtip(gtip);
  if (!g) return null;
  const r = await lookupTariff(g.taric10, now);
  if (!r.ok) return null;
  const t = r.result;
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return {
    code: t.code,
    description: cut(t.description, 500),
    declarable: t.declarable,
    headline: t.headline ? { duty: t.headline.duty, basis: t.headline.basis } : null,
    thirdCountryDuty: t.thirdCountryDuty,
    defence: t.measures
      .filter((m) => m.group === "defence" && !m.upcoming && m.duty)
      .slice(0, 10)
      .map((m) => ({
        label: cut(`${m.typeLabel}${m.originName ? ` (${m.originName})` : ""}`, 200),
        duty: cut(m.duty ?? "", 200),
      })),
    controls: t.measures
      .filter((m) => m.group === "control" && !m.upcoming)
      .slice(0, 15)
      .map((m) => ({
        label: cut(m.typeLabel, 300),
        certificates: cut(m.certificates.map((c) => `${c.code} ${c.text}`.trim()).join("; "), 600),
      })),
    dataMonth: t.meta.folder,
    sourceUrl: t.meta.sourceUrl,
    lookedUpAt: now.toISOString(),
  };
}

/**
 * Kaydederken GTİP değiştiyse TARIC özetini yeniler; vergi oranı boşsa ve TARIC'teki öne çıkan
 * oran basit yüzde ise onu doldurur (ekip elle girdiği oranı korur).
 */
export async function withTariff(next: ReportContent, prev: ReportContent): Promise<ReportContent> {
  const gtip = next.product?.gtip ?? "";
  const g = normalizeGtip(gtip);
  if (!g) return { ...next, tariff: null };
  const same = normalizeGtip(prev.product?.gtip ?? "")?.taric10 === g.taric10 && prev.tariff;
  const tariff = same ? prev.tariff! : await tariffFor(gtip);
  const pct = percentFromDuty(tariff?.headline?.duty);
  const customs =
    next.customs.dutyRatePct === null && pct !== null
      ? { ...next.customs, dutyRatePct: pct }
      : next.customs;
  return { ...next, tariff, customs };
}

export function initialContent(lead: LeadLike): ReportContent {
  const answers = initialAnswers(lead);
  const p = leadProfile.safeParse(lead.profile);
  const wanted = p.success ? (p.data.channels ?? []) : [];
  const consumer = answers.buyers !== "B2B";
  return withDerived({
    answers,
    checklist: [],
    customs: { goodsValueCents: 0, freightCents: 0, dutyRatePct: null, reducedVat: false },
    companyModel: answers.stockInGermany && consumer ? "UG" : "NONE",
    companyReason:
      answers.stockInGermany && consumer
        ? "Almanya'da stok tutup tüketiciye satış için Alman şirketi yaygın modeldir; sermaye ihtiyacı düşük olduğu için UG ile başlanabilir. Kesin karar Steuerberater görüşüyle verilir."
        : "Başlangıçta Türk firmanızla satış değerlendirilebilir. Kesin karar Steuerberater görüşüyle verilir.",
    channels: suggestChannels(answers, wanted),
    cost: {
      pallets: 5,
      ordersPerMonth: 200,
      skus: 20,
      marketplace: wanted.some((c) => c === "amazon" || c === "ebay") || consumer,
      customerService: false,
      accounting: false,
    },
    summary: "",
    offer: {
      recommended: answers.stockInGermany && consumer ? "UG" : "VAT_ONLY",
      shipmentsPerYear: 4,
      palletsPerShipment: 5,
      freightPerPalletCents: null,
      brokerPerShipmentCents: null,
      transitNote: "",
      sellGrossCents: 0,
      unitCostCents: 0,
      shipToBuyerCents: 0,
    },
    product: {
      description: p.success ? (p.data.product ?? "") : "",
      gtip: p.success ? (p.data.gtip ?? "") : "",
      material: "",
      use: "",
    },
  });
}

export function contentOf(r: { content: unknown }): ReportContent {
  return reportContent.parse(r.content);
}

/** Talep için açık taslağı döner; yoksa (son gönderilenden kopyalayarak) yeni sürüm açar */
export async function ensureDraft(leadId: string, actorUserId: string) {
  return db().$transaction(async (tx) => {
    const last = await tx.eligibilityReport.findFirst({
      where: { leadId },
      orderBy: { version: "desc" },
    });
    if (last?.status === "DRAFT") return last;
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId } });
    const content = last ? contentOf(last) : initialContent(lead);
    const r = await tx.eligibilityReport.create({
      data: {
        leadId,
        version: (last?.version ?? 0) + 1,
        content: content as unknown as Prisma.InputJsonValue,
        createdById: actorUserId,
      },
    });
    if (!last && (lead.status === "NEW" || lead.status === "CONTACTED"))
      await moveLead(tx, leadId, "REPORT_IN_PROGRESS", actorUserId);
    await audit(
      {
        actorUserId,
        action: "report.created",
        entity: "EligibilityReport",
        entityId: r.id,
        meta: { version: r.version },
      },
      tx,
    );
    return r;
  });
}

export interface ResearchEdit {
  include: boolean;
  title: string;
  finding: string;
  level: string;
}

/** Saklanan araştırmaya ekip düzenlemelerini uygular (boş metin eskisini korur) */
export function applyResearchEdits(
  research: ReportContent["research"],
  edits: ResearchEdit[],
): ReportContent["research"] {
  if (!research) return research ?? null;
  const levels = ["gerekli", "muhtemel", "kontrol"] as const;
  return {
    ...research,
    items: research.items.map((it, i) => {
      const e = edits[i];
      if (!e) return it;
      return {
        ...it,
        include: e.include,
        title: e.title.slice(0, 200) || it.title,
        finding: e.finding.slice(0, 1200) || it.finding,
        level: (levels as readonly string[]).includes(e.level)
          ? (e.level as (typeof levels)[number])
          : it.level,
      };
    }),
  };
}

export async function saveReport(
  reportId: string,
  input: unknown,
  actorUserId: string,
  researchEdits: ResearchEdit[] = [],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = reportContent.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Rapor alanlarını kontrol edin" };
  const r = await db().eligibilityReport.findUniqueOrThrow({ where: { id: reportId } });
  if (r.status !== "DRAFT") return { ok: false, error: "Gönderilmiş rapor değiştirilemez" };
  const prev = contentOf(r);
  const next = await withTariff(
    { ...parsed.data, research: applyResearchEdits(prev.research, researchEdits) },
    prev,
  );
  await db().$transaction(async (tx) => {
    await tx.eligibilityReport.update({
      where: { id: reportId },
      data: { content: withDerived(next) as unknown as Prisma.InputJsonValue },
    });
    await audit(
      { actorUserId, action: "report.updated", entity: "EligibilityReport", entityId: reportId },
      tx,
    );
  });
  return { ok: true };
}

/**
 * Raporu onaylayıp gönderir: sürüm kilitlenir, süreli bağlantı üretilir, talep "Rapor gönderildi"
 * aşamasına geçer. Ham token yalnız dönüş değerinde ve şifreli olay yükünde bulunur.
 */
export async function sendReport(
  reportId: string,
  actorUserId: string,
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const token = randomToken();
  const now = new Date();
  const validUntil = new Date(now.getTime() + REPORT_VALID_DAYS * 86_400_000);
  return db().$transaction(async (tx) => {
    const r = await tx.eligibilityReport.findUniqueOrThrow({
      where: { id: reportId },
      include: { lead: true },
    });
    if (r.status !== "DRAFT") return { ok: false as const, error: "Rapor zaten gönderildi" };
    const c = contentOf(r);
    if (!c.summary.trim()) return { ok: false as const, error: "Göndermeden önce özet yazın" };
    // Demo sağlayıcının ürettiği bulgular gerçek müşteriye gitmez (yalnız demo ortamında izinli)
    if (c.research?.demo && c.research.items.some((i) => i.include) && !isDemo())
      return {
        ok: false as const,
        error:
          "Demo araştırma bulguları müşteriye gönderilemez: işaretleri kaldırın veya gerçek yapay zekâ anahtarıyla yeniden araştırın",
      };
    const upd = await tx.eligibilityReport.updateMany({
      where: { id: reportId, status: "DRAFT" },
      data: {
        status: "SENT",
        sentAt: now,
        sentById: actorUserId,
        publicTokenHash: sha256(token),
        tokenExpiresAt: validUntil,
      },
    });
    if (upd.count !== 1) return { ok: false as const, error: "Rapor zaten gönderildi" };
    if (!["QUOTED", "WON", "LOST"].includes(r.lead.status)) {
      await moveLead(tx, r.leadId, "REPORT_SENT", actorUserId);
      await startFollowUp(tx, r.leadId, "report", now);
    }
    await emit(tx, "report.sent.v1", {
      reportId,
      companyName: r.lead.companyName,
      email: r.lead.email,
      tokenEnc: encryptField(token),
      validUntil: validUntil.toISOString(),
    });
    await audit(
      {
        actorUserId,
        action: "report.sent",
        entity: "EligibilityReport",
        entityId: reportId,
        meta: { version: r.version },
      },
      tx,
    );
    return { ok: true as const, token };
  });
}

/** Müşteri bağlantısı: süresi dolmuşsa veya hiç yoksa null. İlk görüntüleme zamanı kaydedilir. */
export async function reportByToken(token: string, markViewed = false) {
  if (!token || token.length > 100) return null;
  const r = await db().eligibilityReport.findUnique({
    where: { publicTokenHash: sha256(token) },
    include: { lead: { select: { id: true, companyName: true, email: true } } },
  });
  if (!r || r.status !== "SENT" || !r.tokenExpiresAt || r.tokenExpiresAt < new Date()) return null;
  if (markViewed && !r.viewedAt)
    await db().eligibilityReport.update({ where: { id: r.id }, data: { viewedAt: new Date() } });
  return r;
}

/**
 * Müşteri rapor sayfasından "bu senaryo için teklif iste": ekip bildirim (ve e-posta) alır,
 * talebe ait denetim kaydı yazılır. Teklif ekip tarafından hazırlanır (fiyatı belirsiz kalem olabilir).
 */
export async function requestScenarioQuote(
  token: string,
  scenario: string,
  ip: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await reportByToken(token);
  if (!r) return { ok: false, error: "Rapor bağlantısı geçersiz veya süresi dolmuş" };
  if (!(scenario in SCENARIOS)) return { ok: false, error: "Senaryo seçin" };
  const code = scenario as keyof typeof SCENARIOS;
  const name = SCENARIOS[code];
  await db().$transaction(async (tx) => {
    await audit(
      {
        action: "report.quote_requested",
        entity: "EligibilityReport",
        entityId: r.id,
        meta: { scenario: code, leadId: r.lead.id },
        ip,
      },
      tx,
    );
    await notifyStaff(
      "quote.write",
      {
        type: "report.quote_requested",
        title: `${r.lead.companyName} teklif istedi: ${name}`,
        body: `Uygunluk raporu (sürüm ${r.version}) üzerinden "${name}" senaryosu için teklif istendi.`,
        href: `/admin/talepler/${r.lead.id}`,
        email: true,
      },
      tx,
    );
  });
  return { ok: true };
}
