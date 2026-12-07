ALTER TABLE "LawyerProfile" ADD COLUMN "consultationLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "LawyerApplication" ADD COLUMN "consultationLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "LawyerApplicationDocument" (
    "id" SERIAL NOT NULL,
    "applicationId" INTEGER NOT NULL,
    "filename" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    CONSTRAINT "LawyerApplicationDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LawyerApplicationDocument_applicationId_idx" ON "LawyerApplicationDocument"("applicationId");
ALTER TABLE "LawyerApplicationDocument" ADD CONSTRAINT "LawyerApplicationDocument_applicationId_fkey"
    FOREIGN KEY ("applicationId") REFERENCES "LawyerApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
