/**
 * Sistem görevleri — "Satışa hazırlık" adımları Task tablosunda yaşar (tek yapılacaklar modeli).
 * Durum veriden hesaplanır (waitingList) ve syncSystemTasks ile görevlere yansıtılır:
 * koşul sağlanınca görev "Tamamlandı", bozulursa yeniden açılır. Elle silinemez; ekip sorumlu
 * ve son tarih atayabilir. Görevlerim, Genel bakış "Sizden beklenenler" ve "Satışa hazırlık"
 * aynı görevleri okur.
 */
import { forTenant } from "@avrupadasat/db";
import { db } from "./db";
import { waitingList } from "./panel";

/** createdById için sistem kimliği (Task.createdById ilişkisiz düz alandır) */
export const SYSTEM_ACTOR = "system";

export const SYSTEM_TASK_PREFIX = "ready:";

type Def = { category: string; href: string; description: string };

/** Hazırlık adımı → görev ayrıntısı (başlık ve tamamlanma koşulu waitingList'ten) */
export const SYSTEM_TASK_DEFS: Record<string, Def> = {
  catalog: {
    category: "DEPO",
    href: "/panel/stok",
    description: "SKU, ürün adı ve EAN ile ürün kartlarınızı oluşturun veya CSV ile içe aktarın.",
  },
  content: {
    category: "PAZARYERI",
    href: "/panel/stok",
    description: "Ekibimizin hazırladığı Almanca ürün içeriklerini kontrol edip onaylayın.",
  },
  docs: {
    category: "BELGE",
    href: "/panel/belgeler?yukle=CE_BEYAN#yukle",
    description: "CE uygunluk beyanı ve test raporlarını yükleyin.",
  },
  "eu-party": {
    category: "SIRKET",
    href: "/panel/sirket#ab-sorumlu",
    description: "AB sorumlu kişi (GPSR) bilgilerini girin; mal kabul için gereklidir.",
  },
  asn: {
    category: "DEPO",
    href: "/panel/sevkiyatlar",
    description: "Depoya göndereceğiniz ilk sevkiyatı (ASN) bildirin.",
  },
  team: {
    category: "GENEL",
    href: "/panel/kullanicilar",
    description: "Ekibinizden kişileri panele davet edin.",
  },
};

export const systemTaskKey = (id: string) => `${SYSTEM_TASK_PREFIX}${id}`;

/** Sistem görevinin bağlantısı (görevde href alanı yok; tanımdan gelir) */
export function systemTaskHref(systemKey: string | null | undefined): string | null {
  if (!systemKey?.startsWith(SYSTEM_TASK_PREFIX)) return null;
  return SYSTEM_TASK_DEFS[systemKey.slice(SYSTEM_TASK_PREFIX.length)]?.href ?? null;
}

/**
 * Hazırlık durumunu görevlere yansıtır. Yalnız değişen satırlar yazılır; tekrar çalışması zararsızdır.
 * Döner: hazırlık adımlarının sıralı listesi (görev kimliği ve durumuyla).
 */
export async function syncSystemTasks(tenantId: string) {
  const [items, existing] = await Promise.all([
    waitingList(tenantId),
    forTenant(db(), tenantId).task.findMany({
      where: { systemKey: { startsWith: SYSTEM_TASK_PREFIX } },
      select: { id: true, systemKey: true, status: true, title: true },
    }),
  ]);
  const byKey = new Map(existing.map((t) => [t.systemKey, t]));
  const out: {
    /** Hazırlık adımı kimliği (catalog, docs …) — arayüz çevirileri bu anahtarla */
    id: string;
    taskId: string;
    title: string;
    done: boolean;
    href: string;
  }[] = [];
  for (const it of items) {
    const def = SYSTEM_TASK_DEFS[it.id];
    if (!def) continue;
    const key = systemTaskKey(it.id);
    const cur = byKey.get(key);
    const want = it.done
      ? "COMPLETED"
      : cur?.status === "COMPLETED" || !cur
        ? "PENDING"
        : cur.status;
    let id = cur?.id;
    if (!cur) {
      id = (
        await db().task.upsert({
          where: { tenantId_systemKey: { tenantId, systemKey: key } },
          create: {
            tenantId,
            systemKey: key,
            title: it.title,
            description: def.description,
            category: def.category,
            customerVisible: true,
            customerAction: true,
            status: want,
            completedAt: it.done ? new Date() : null,
            createdById: SYSTEM_ACTOR,
          },
          update: {},
          select: { id: true },
        })
      ).id;
    } else if (cur.status !== want || cur.title !== it.title) {
      await db().task.update({
        where: { id: cur.id },
        data: {
          status: want,
          title: it.title,
          customerAction: !it.done,
          completedAt: it.done ? new Date() : null,
        },
      });
    }
    out.push({ id: it.id, taskId: id!, title: it.title, done: it.done, href: def.href });
  }
  return out;
}
