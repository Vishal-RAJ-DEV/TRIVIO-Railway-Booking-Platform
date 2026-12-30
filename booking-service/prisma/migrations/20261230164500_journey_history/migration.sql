ALTER TABLE "bookings" ADD COLUMN "journey" JSONB, ADD COLUMN "boardingAt" TIMESTAMP(3);
UPDATE "bookings" b
SET "journey" = r.response->'journey',
    "boardingAt" = (r.response->'journey'->>'boardingAt')::timestamptz AT TIME ZONE 'UTC'
FROM "idempotency_records" r
WHERE r."eventKey" = 'booking:' || b."idempotencyKey"
  AND r.response->>'bookingId' = b.id AND r.response->'journey'->>'boardingAt' IS NOT NULL;
CREATE INDEX "bookings_userId_boardingAt_idx" ON "bookings"("userId", "boardingAt");
