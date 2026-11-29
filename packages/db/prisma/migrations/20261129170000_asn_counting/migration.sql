-- AlterTable
-- IF NOT EXISTS: bu migration barkod-2 dalında başka adla önizleme veritabanına uygulanmıştı;
-- yeniden adlandırılan sürüm aynı sütunlar varken de güvenle çalışır.
ALTER TABLE "AsnLine" ADD COLUMN IF NOT EXISTS "countedDamaged" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "countedQty" INTEGER NOT NULL DEFAULT 0;
