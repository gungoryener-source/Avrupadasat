-- Faz 6d: takip e-postaları ve görüşme randevuları
ALTER TABLE "Lead"
  ADD COLUMN "followUpKind" TEXT,
  ADD COLUMN "followUpAnchorAt" TIMESTAMP(3),
  ADD COLUMN "followUpStep" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "followUpStoppedAt" TIMESTAMP(3),
  ADD COLUMN "expiryNoticeSentAt" TIMESTAMP(3),
  ADD COLUMN "unsubscribedAt" TIMESTAMP(3);

CREATE TYPE "AppointmentStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'CANCELLED', 'DONE');

CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "leadId" TEXT,
    "name" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "preferredOn" DATE NOT NULL,
    "slot" TEXT NOT NULL,
    "topic" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "consentKvkk" BOOLEAN NOT NULL,
    "attribution" JSONB NOT NULL DEFAULT '{}',
    "handledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Appointment_status_preferredOn_idx" ON "Appointment"("status", "preferredOn");
CREATE INDEX "Appointment_email_idx" ON "Appointment"("email");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
