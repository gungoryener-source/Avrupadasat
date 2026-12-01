/**
 * Satış hunisi raporu: talep → rapor → teklif → kazanılan. Hesap core/sales `funnel`
 * fonksiyonunda; burada yalnız veri okunur (aşama geçmişi + kaynak bilgisi).
 */
import { funnel, leadSource, type FunnelLead, type LeadStage } from "@avrupadasat/core/sales";
import { db } from "./db";

export const FUNNEL_PERIODS = [30, 90, 365] as const;

export async function salesFunnel(days: number, now = new Date()) {
  const since = new Date(now.getTime() - days * 86_400_000);
  const leads = await db().lead.findMany({
    where: { createdAt: { gte: since } },
    select: {
      createdAt: true,
      status: true,
      closedAt: true,
      lostReason: true,
      attribution: true,
      stageChanges: { select: { toStatus: true } },
    },
  });
  const rows: FunnelLead[] = leads.map((l) => {
    const a = (l.attribution ?? {}) as Record<string, string>;
    return {
      createdAt: l.createdAt,
      status: l.status as LeadStage,
      closedAt: l.closedAt,
      lostReason: l.lostReason,
      source: leadSource(a),
      campaign: a.utmCampaign?.trim() || null,
      variant: a.landingVariant?.trim() || null,
      reached: new Set<LeadStage>([
        l.status as LeadStage,
        ...l.stageChanges.map((c) => c.toStatus as LeadStage),
      ]),
    };
  });
  return { since, report: funnel(rows) };
}
