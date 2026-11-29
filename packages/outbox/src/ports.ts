/** Gerçek bağımlılıklarla Ports: veritabanı, e-posta sağlayıcısı, mobil bildirim */
import { siteUrl } from "@avrupadasat/core/site-url";
import { decryptField, getPrisma } from "@avrupadasat/db";
import type { Ports } from "./handlers";
import { createMailer } from "./mailer";
import { createPusher } from "./push";

/** Geriye uyum: tek kaynak @avrupadasat/core/site-url */
export const siteUrlFromEnv = siteUrl;

export function createPorts(env: NodeJS.ProcessEnv = process.env): Ports {
  const push = createPusher();
  return {
    appUrl: siteUrlFromEnv(env),
    decrypt: (t) => decryptField(t),
    sendMail: createMailer(env),
    opsRecipients: (env.OPS_EMAIL ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    async tenantRecipients(tenantId) {
      const owners = await getPrisma().membership.findMany({
        where: { tenantId, role: "CLIENT_OWNER", user: { disabledAt: null } },
        select: { user: { select: { email: true } } },
      });
      return owners.map((o) => o.user.email);
    },
    async sendPush(tenantId, msg) {
      const prisma = getPrisma();
      const members = await prisma.membership.findMany({
        where: { tenantId, user: { disabledAt: null } },
        select: { userId: true },
      });
      const rows = await prisma.apiToken.findMany({
        where: {
          userId: { in: members.map((m) => m.userId) },
          pushToken: { not: null },
          expiresAt: { gt: new Date() },
        },
        select: { pushToken: true },
      });
      const { invalid } = await push(
        rows.map((r) => r.pushToken!),
        msg,
      );
      if (invalid.length)
        await prisma.apiToken.updateMany({
          where: { pushToken: { in: invalid } },
          data: { pushToken: null },
        });
    },
  };
}
