-- Faz 3: yeni kuruluş adımları, belge türleri, dış roller, vergi takvimi ayarları (PostgreSQL 12+)
-- AlterEnum

ALTER TYPE "DocumentKind" ADD VALUE 'VEKALETNAME';
ALTER TYPE "DocumentKind" ADD VALUE 'APOSTIL_TERCUME';
ALTER TYPE "DocumentKind" ADD VALUE 'TEST_RAPORU';
ALTER TYPE "DocumentKind" ADD VALUE 'LUCID_BELGE';
ALTER TYPE "DocumentKind" ADD VALUE 'WEEE_BELGE';
ALTER TYPE "DocumentKind" ADD VALUE 'KOZMETIK_CPNP';
ALTER TYPE "DocumentKind" ADD VALUE 'ETIKET_AMBALAJ';
ALTER TYPE "DocumentKind" ADD VALUE 'IOSS';

-- AlterEnum

ALTER TYPE "RegistrationStep" ADD VALUE 'GEWERBE';
ALTER TYPE "RegistrationStep" ADD VALUE 'TRANSPARENZ';
ALTER TYPE "RegistrationStep" ADD VALUE 'BANKA';
ALTER TYPE "RegistrationStep" ADD VALUE 'WEEE';
ALTER TYPE "RegistrationStep" ADD VALUE 'GPSR_SORUMLU';
ALTER TYPE "RegistrationStep" ADD VALUE 'FISKAL_TEMSILCI';

-- AlterEnum

ALTER TYPE "StaffRole" ADD VALUE 'TAX_ADVISOR';
ALTER TYPE "StaffRole" ADD VALUE 'CUSTOMS_BROKER';

-- AlterTable
ALTER TABLE "RegistrationTask" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "documentId" TEXT,
ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "notRequired" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "intraEuSupplies" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sellsElectronics" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vatFrequency" TEXT,
ADD COLUMN     "weeeNumber" TEXT;

