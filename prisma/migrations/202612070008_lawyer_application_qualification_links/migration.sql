BEGIN;
ALTER TABLE "LawyerApplication" ADD COLUMN "qualificationLinks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
DROP TABLE "LawyerApplicationDocument";
COMMIT;
