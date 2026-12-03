import type { Metadata } from "next";
import { AppShell, type NavGroup } from "@/components/AppShell";
import { db } from "@/server/db";
import { requireVendor } from "@/server/session";
import "../app.css";

export const metadata: Metadata = {
  title: "Tedarikçi paneli",
  robots: { index: false, follow: false },
};

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const s = await requireVendor();
  const vendor = await db().vendor.findUniqueOrThrow({
    where: { id: s.vendorId },
    select: { name: true },
  });
  const groups: NavGroup[] = [
    { items: [{ href: "/tedarikci-paneli", label: "Özet", icon: "home", exact: true }] },
    {
      title: "Katalog",
      items: [
        { href: "/tedarikci-paneli/urunler", label: "Ürünlerim", icon: "box" },
        { href: "/tedarikci-paneli/toplu-yukle", label: "CSV ile yükle", icon: "file" },
      ],
    },
    {
      title: "Hesap",
      items: [{ href: "/tedarikci-paneli/firma", label: "Firma bilgileri", icon: "building" }],
    },
  ];
  return (
    <AppShell
      groups={groups}
      user={s.name}
      subtitle="Tedarikçi"
      context={vendor.name}
      home="/tedarikci-paneli"
      root="Tedarikçi paneli"
    >
      {children}
    </AppShell>
  );
}
