ALTER TABLE "LawyerApplication"
  ADD COLUMN "formats" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "officeAddress" TEXT;

ALTER TABLE "LawyerProfile"
  ADD COLUMN "formats" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "officeAddress" TEXT;

ALTER TABLE "RepeatConsultationRequest" ADD COLUMN "meeting" TEXT;
