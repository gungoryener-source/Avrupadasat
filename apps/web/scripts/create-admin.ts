/**
 * İlk (veya ek) ekip yöneticisini oluşturur ve parola belirleme bağlantısını yazdırır.
 *   pnpm --filter @avrupadasat/web exec tsx scripts/create-admin.ts ad@alan.com "Ad Soyad"
 * Sunucuda: docker compose --profile seed run --rm seed \
 *   pnpm --filter @avrupadasat/web exec tsx scripts/create-admin.ts ad@alan.com "Ad Soyad"
 * Bağlantı 72 saat geçerlidir; e-posta servisi tanımlıysa ayrıca e-postayla da gider.
 * İlk girişte iki adımlı doğrulama kurulumu zorunludur.
 */
import { audit } from "../src/server/audit";
import { issueToken } from "../src/server/auth";
import { db } from "../src/server/db";

const [rawEmail, name] = process.argv.slice(2);
const email = (rawEmail ?? "").trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name?.trim()) {
  console.error('Kullanım: create-admin.ts ad@alan.com "Ad Soyad"');
  process.exit(1);
}

const user = await db().user.upsert({
  where: { email },
  update: { staffRole: "ADMIN", disabledAt: null },
  create: { email, name: name.trim(), staffRole: "ADMIN" },
});
await audit({
  action: "user.invited",
  entity: "User",
  entityId: user.id,
  meta: { staffRole: "ADMIN", via: "create-admin" },
});
const token = await issueToken(user.id, "INVITE");
const base = (process.env.SITE_URL ?? "").replace(/\/$/, "");
console.log(`Yönetici: ${email}\nParola belirleme bağlantısı (72 saat): ${base}/sifre/${token}`);
await db().$disconnect();
