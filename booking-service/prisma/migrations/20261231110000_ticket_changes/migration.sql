ALTER TABLE booking_seats ADD COLUMN "basePrice" DOUBLE PRECISION,
 ADD COLUMN quota TEXT NOT NULL DEFAULT 'GENERAL';
CREATE TABLE "PassengerCancellation" (
  "passengerId" TEXT PRIMARY KEY,
  "bookingId" TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  name TEXT NOT NULL, "seatId" TEXT NOT NULL, amount DOUBLE PRECISION NOT NULL,
  released BOOLEAN NOT NULL DEFAULT false, requested BOOLEAN NOT NULL DEFAULT false,
  attempts INTEGER NOT NULL DEFAULT 0, "retryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PassengerCancellation_bookingId_idx" ON "PassengerCancellation"("bookingId");
CREATE INDEX "PassengerCancellation_requested_retryAt_idx" ON "PassengerCancellation"(requested,"retryAt");
