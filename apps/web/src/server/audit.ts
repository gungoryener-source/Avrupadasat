import type { Prisma } from "@avrupadasat/db";
import { db } from "./db";

export type AuditAction =
  | "outbox.requeued"
  | "auth.login"
  | "auth.login_failed"
  | "auth.locked"
  | "auth.logout"
  | "auth.2fa_enabled"
  | "auth.password_set"
  | "lead.created"
  | "lead.status_changed"
  | "lead.assigned"
  | "quote.created"
  | "quote.sent"
  | "supplier.created"
  | "supplier.updated"
  | "supplier.token_rotated"
  | "marketplace.settings_changed"
  | "appointment.requested"
  | "appointment.status_changed"
  | "quote.rejected"
  | "quote.question"
  | "quote.expired"
  | "report.created"
  | "report.updated"
  | "report.researched"
  | "report.quote_requested"
  | "report.sent"
  | "quote.accepted"
  | "tenant.created"
  | "tenant.updated"
  | "user.invited"
  | "role.changed"
  | "registration.updated"
  | "shipment.created"
  | "shipment.updated"
  | "document.uploaded"
  | "document.downloaded"
  | "stock.imported"
  | "order.created"
  | "order.updated"
  | "return.created"
  | "invoice.generated"
  | "data.exported"
  | "user.deleted"
  | "pricing.changed"
  | "message.replied"
  | "ticket.created"
  | "ticket.replied"
  | "ticket.updated"
  | "task.created"
  | "task.updated"
  | "document.reviewed"
  | "company.updated"
  | "tax.updated"
  | "subscription.requested"
  | "subscription.changed"
  | "staff.invited"
  | "stock.adjusted"
  | "stocktake.opened"
  | "stocktake.completed"
  | "stocktake.canceled"
  | "labels.printed"
  | "vendor.applied"
  | "vendor.status_changed"
  | "vendor.updated"
  | "catalog.created"
  | "catalog.updated"
  | "catalog.submitted"
  | "catalog.reviewed"
  | "catalog.imported"
  | "catalog.linked"
  | "catalog.unlinked"
  | "catalog.content"
  | "shop.order_paid";

export interface AuditInput {
  actorUserId?: string | null;
  tenantId?: string | null;
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string | null;
}

type Tx = Prisma.TransactionClient;

/** Kişisel veri (şifre, token, IBAN) meta'ya konmaz */
export async function audit(input: AuditInput, tx?: Tx) {
  const client = tx ?? db();
  await client.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      tenantId: input.tenantId ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      meta: (input.meta ?? {}) as Prisma.InputJsonValue,
      ip: input.ip ?? null,
    },
  });
}
