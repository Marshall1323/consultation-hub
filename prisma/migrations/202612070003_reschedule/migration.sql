CREATE TYPE "RescheduleStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED');
CREATE TABLE "RescheduleRequest" (
    "id" SERIAL PRIMARY KEY,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "initiatorId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "RescheduleStatus" NOT NULL DEFAULT 'PENDING',
    CONSTRAINT "RescheduleRequest_valid_interval" CHECK ("startAt" < "endAt")
);
CREATE INDEX "RescheduleRequest_bookingId_createdAt_idx" ON "RescheduleRequest"("bookingId", "createdAt");
CREATE INDEX "RescheduleRequest_status_startAt_endAt_idx" ON "RescheduleRequest"("status", "startAt", "endAt");
CREATE UNIQUE INDEX "RescheduleRequest_one_pending_per_booking" ON "RescheduleRequest"("bookingId") WHERE "status" = 'PENDING';
