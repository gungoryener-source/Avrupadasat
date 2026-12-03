import type { Metadata } from "next";
import { can, isExternal, type Permission, ROLE_LABEL } from "@avrupadasat/core/roles";
import { AppShell, type NavGroup } from "@/components/AppShell";
import type { IconKey } from "@/components/panel/ShellNav";
import { db } from "@/server/db";
import { unreadCount } from "@/server/notifications";
import { kickOutbox } from "@/server/outbox";
import { requireStaff } from "@/server/session";
import "../app.css";

export const metadata: Metadata = { title: "Ekip paneli", robots: { index: false, follow: false } };

type Item = {
  href: string;
  label: string;
  icon: IconKey;
  perm?: Permission;
  exact?: boolean;
  badge?: number;
};

const EXTERNAL_NAV: Partial<Record<string, string[]>> = {
  PARTNER: [
    "/admin",
    "/admin/stok",
    "/admin/okut",
    "/admin/sevkiyatlar",
    "/admin/siparisler",
    "/admin/iadeler",
  ],
  TAX_ADVISOR: ["/admin", "/admin/musteriler", "/admin/vergi", "/admin/belgeler"],
  CUSTOMS_BROKER: ["/admin", "/admin/musteriler", "/admin/sevkiyatlar", "/admin/belgeler"],
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff();
  // Ekip paneli açıkken vadesi gelen yeniden denemeler de işlenir (yanıt sonrasında)
  kickOutbox();
  const r = s.actor.role;
  const [unread, openTickets, pendingDocs, myTasks, pendingCatalog, newVendors] = await Promise.all(
    [
      unreadCount(s.actor.userId),
      can(r, "ticket.read")
        ? db().ticket.count({ where: { status: { in: ["OPEN", "WAITING_TEAM"] } } })
        : 0,
      can(r, "document.review") ? db().document.count({ where: { review: "PENDING" } }) : 0,
      can(r, "task.read")
        ? db().task.count({ where: { assigneeId: s.actor.userId, status: { not: "COMPLETED" } } })
        : 0,
      can(r, "vendor.manage") ? db().catalogProduct.count({ where: { status: "PENDING" } }) : 0,
      can(r, "vendor.manage") ? db().vendor.count({ where: { status: "APPLIED" } }) : 0,
    ],
  );
  const raw: { title?: string; items: Item[] }[] = [
    { items: [{ href: "/admin", label: "Panel", icon: "home", exact: true }] },
    {
      title: "Müşteri",
      items: [
        { href: "/admin/musteriler", label: "Müşteriler", icon: "users", perm: "tenant.read" },
        { href: "/admin/talepler", label: "Satış hattı", icon: "inbox", perm: "lead.read" },
        { href: "/admin/teklifler", label: "Teklifler", icon: "file", perm: "lead.read" },
        { href: "/admin/randevular", label: "Görüşmeler", icon: "message", perm: "lead.read" },
      ],
    },
    {
      title: "Operasyon",
      items: [
        {
          href: "/admin/gorevler",
          label: "Görevler",
          icon: "checklist",
          perm: "task.read",
          badge: myTasks,
        },
        {
          href: "/admin/sirket-islemleri",
          label: "Şirket işlemleri",
          icon: "layers",
          perm: "tenant.read",
        },
        { href: "/admin/vergi", label: "Vergi işlemleri", icon: "receipt", perm: "tax.read" },
        {
          href: "/admin/belgeler",
          label: "Belgeler",
          icon: "folder",
          perm: "document.review",
          badge: pendingDocs,
        },
        { href: "/admin/stok", label: "Depo ve stok", icon: "box", perm: "stock.read" },
        { href: "/admin/okut", label: "Barkod okut", icon: "scan", perm: "stock.read" },
        {
          href: "/admin/sevkiyatlar",
          label: "Sevkiyatlar",
          icon: "truck",
          perm: "shipment.read",
        },
        { href: "/admin/siparisler", label: "Siparişler", icon: "cart", perm: "order.read" },
        { href: "/admin/kanallar", label: "Kanal senkronu", icon: "layers", perm: "order.read" },
        {
          href: "/admin/katalog",
          label: "Dropship kataloğu",
          icon: "box",
          perm: "vendor.manage",
          badge: pendingCatalog,
        },
        { href: "/admin/shop", label: "Shop (B2C)", icon: "cart", perm: "vendor.manage" },
        {
          href: "/admin/tedarikciler",
          label: "Dropship tedarikçileri",
          icon: "users",
          perm: "vendor.manage",
          badge: newVendors,
        },
        { href: "/admin/iadeler", label: "İadeler", icon: "return", perm: "order.read" },
        {
          href: "/admin/destek",
          label: "Destek talepleri",
          icon: "lifebuoy",
          perm: "ticket.read",
          badge: openTickets,
        },
        {
          href: "/admin/mesajlar",
          label: "Alıcı mesajları",
          icon: "message",
          perm: "message.read",
        },
      ],
    },
    {
      title: "Finans",
      items: [
        { href: "/admin/abonelikler", label: "Abonelikler", icon: "card", perm: "invoice.read" },
        {
          href: "/admin/faturalar",
          label: "Ödemeler ve faturalar",
          icon: "receipt",
          perm: "invoice.read",
        },
      ],
    },
    {
      title: "Yönetim",
      items: [
        {
          href: "/admin/personel",
          label: "Personel ve yetkiler",
          icon: "shield",
          perm: "staff.manage",
        },
        { href: "/admin/raporlar", label: "Raporlar", icon: "chart", perm: "tenant.read" },
        { href: "/admin/ayarlar", label: "Ayarlar", icon: "settings", perm: "audit.read" },
      ],
    },
  ];
  const groups: NavGroup[] = raw
    .map((g) => ({
      title: g.title,
      items: g.items
        .filter((i) => !i.perm || can(r, i.perm))
        // Dış kullanıcılar yalnız rollerine ait ekranları görür (veriler atandıkları firmalarla sınırlı)
        .filter((i) => !isExternal(r) || (EXTERNAL_NAV[r] ?? []).includes(i.href))
        .map((i) => ({
          href: i.href,
          label: i.label,
          icon: i.icon,
          exact: i.exact,
          badge: i.badge,
        })),
    }))
    .filter((g) => g.items.length);
  return (
    <AppShell
      groups={groups}
      user={s.name}
      subtitle={ROLE_LABEL[r]}
      context="Ekip paneli"
      unread={unread}
      bellHref="/admin/bildirimler"
      home="/admin"
      root="Ekip paneli"
    >
      {children}
    </AppShell>
  );
}
