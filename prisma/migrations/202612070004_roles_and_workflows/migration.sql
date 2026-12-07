-- CreateEnum
CREATE TYPE "RepeatStatus" AS ENUM ('NEEDS_DURATION', 'NEEDS_SLOT', 'PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'ADMIN';

-- AlterTable
ALTER TABLE "LawyerProfile" ADD COLUMN     "categoryId" INTEGER,
ADD COLUMN     "specialization" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "specializationEn" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "serviceId" INTEGER,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "previousBookingId" INTEGER;

-- AlterTable
ALTER TABLE "RescheduleRequest" ADD COLUMN     "fromStartAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "RepeatConsultationRequest" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "initiatorId" INTEGER NOT NULL,
    "duration" INTEGER,
    "startAt" TIMESTAMPTZ(3),
    "endAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "RepeatStatus" NOT NULL,

    CONSTRAINT "RepeatConsultationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LegalCategory" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LegalCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" SERIAL NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LawyerApplication" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "specialization" TEXT NOT NULL,
    "specializationEn" TEXT NOT NULL,
    "qualification" TEXT NOT NULL,
    "qualificationEn" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "years" INTEGER NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewerId" INTEGER,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LawyerApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceApplication" (
    "id" SERIAL NOT NULL,
    "lawyerId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "duration" INTEGER NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "formats" TEXT[],
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewerId" INTEGER,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "bookingId" INTEGER,
    "kind" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RepeatConsultationRequest_bookingId_id_idx" ON "RepeatConsultationRequest"("bookingId", "id");

-- CreateIndex
CREATE INDEX "RepeatConsultationRequest_status_startAt_endAt_idx" ON "RepeatConsultationRequest"("status", "startAt", "endAt");

-- CreateIndex
CREATE UNIQUE INDEX "LegalCategory_name_key" ON "LegalCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Service_categoryId_name_key" ON "Service"("categoryId", "name");

-- CreateIndex
CREATE INDEX "LawyerApplication_userId_id_idx" ON "LawyerApplication"("userId", "id");

-- CreateIndex
CREATE INDEX "ServiceApplication_lawyerId_id_idx" ON "ServiceApplication"("lawyerId", "id");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_lawyerId_serviceId_format_key" ON "Offer"("lawyerId", "serviceId", "format");

-- AddForeignKey
ALTER TABLE "LawyerProfile" ADD CONSTRAINT "LawyerProfile_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LegalCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_previousBookingId_fkey" FOREIGN KEY ("previousBookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepeatConsultationRequest" ADD CONSTRAINT "RepeatConsultationRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepeatConsultationRequest" ADD CONSTRAINT "RepeatConsultationRequest_initiatorId_fkey" FOREIGN KEY ("initiatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LegalCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LawyerApplication" ADD CONSTRAINT "LawyerApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LawyerApplication" ADD CONSTRAINT "LawyerApplication_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LegalCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LawyerApplication" ADD CONSTRAINT "LawyerApplication_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceApplication" ADD CONSTRAINT "ServiceApplication_lawyerId_fkey" FOREIGN KEY ("lawyerId") REFERENCES "LawyerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceApplication" ADD CONSTRAINT "ServiceApplication_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LegalCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceApplication" ADD CONSTRAINT "ServiceApplication_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "LegalCategory" ("name", "nameEn")
SELECT DISTINCT ON ("area") "area", "areaEn" FROM "LawyerProfile" ORDER BY "area", "id"
ON CONFLICT ("name") DO NOTHING;
UPDATE "LawyerProfile" lp SET "categoryId" = c."id", "specialization" = lp."area", "specializationEn" = lp."areaEn"
FROM "LegalCategory" c WHERE c."name" = lp."area";
INSERT INTO "Service" ("categoryId", "name", "nameEn", "description", "descriptionEn")
SELECT DISTINCT ON (lp."categoryId", o."name") lp."categoryId", o."name", o."nameEn", lp."description", lp."descriptionEn"
FROM "Offer" o JOIN "LawyerProfile" lp ON lp."id" = o."lawyerId" ORDER BY lp."categoryId", o."name", o."id"
ON CONFLICT ("categoryId", "name") DO NOTHING;
UPDATE "Offer" o SET "serviceId" = s."id" FROM "Service" s, "LawyerProfile" lp
WHERE lp."id" = o."lawyerId" AND lp."categoryId" = s."categoryId" AND o."name" = s."name";

CREATE UNIQUE INDEX "LawyerApplication_one_pending" ON "LawyerApplication"("userId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "ServiceApplication_one_pending" ON "ServiceApplication"("lawyerId", "categoryId", "name") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "RepeatConsultationRequest_one_open" ON "RepeatConsultationRequest"("bookingId") WHERE "status" IN ('NEEDS_DURATION', 'NEEDS_SLOT', 'PENDING');
ALTER TABLE "RepeatConsultationRequest" ADD CONSTRAINT "RepeatConsultationRequest_valid_period" CHECK (
    ("startAt" IS NULL AND "endAt" IS NULL AND "expiresAt" IS NULL AND "status" IN ('NEEDS_DURATION', 'NEEDS_SLOT', 'REJECTED'))
    OR ("startAt" IS NOT NULL AND "endAt" IS NOT NULL AND "expiresAt" IS NOT NULL AND "startAt" < "endAt" AND "duration" BETWEEN 1 AND 1440)
);
