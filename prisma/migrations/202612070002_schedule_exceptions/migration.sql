CREATE TYPE "ScheduleExceptionKind" AS ENUM ('DAY_OFF', 'UNAVAILABLE', 'EXTRA_HOURS');

CREATE TABLE "ScheduleException" (
    "id" SERIAL PRIMARY KEY,
    "lawyerId" INTEGER NOT NULL REFERENCES "LawyerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "date" DATE NOT NULL,
    "kind" "ScheduleExceptionKind" NOT NULL,
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "step" INTEGER,
    "description" TEXT,
    CONSTRAINT "ScheduleException_valid_kind" CHECK (
        ("kind" = 'DAY_OFF' AND "startMinute" IS NULL AND "endMinute" IS NULL AND "step" IS NULL)
        OR
        ("kind" <> 'DAY_OFF' AND "startMinute" IS NOT NULL AND "endMinute" IS NOT NULL
         AND "startMinute" >= 0 AND "startMinute" < "endMinute" AND "endMinute" <= 1440
         AND (("kind" = 'EXTRA_HOURS' AND "step" IS NOT NULL AND "step" BETWEEN 1 AND 1440)
              OR ("kind" = 'UNAVAILABLE' AND "step" IS NULL)))
    )
);
CREATE INDEX "ScheduleException_lawyerId_date_idx" ON "ScheduleException"("lawyerId", "date");
