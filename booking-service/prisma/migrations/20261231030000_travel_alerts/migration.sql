CREATE TABLE "TravelAlert" (
  id SERIAL PRIMARY KEY,
  "bookingId" TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL,
  kind TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "TravelAlert_bookingId_kind_key" ON "TravelAlert" ("bookingId",kind);
CREATE INDEX "TravelAlert_userId_id_idx" ON "TravelAlert" ("userId",id);

-- Booking transitions originate in several workers. Record the alert in the same transaction.
CREATE FUNCTION record_travel_alert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text;
BEGIN
  IF NEW.status = 'PAYMENT_PENDING' AND EXISTS
     (SELECT 1 FROM wait_entries WHERE "bookingId" = NEW.id AND "userId" = NEW."userId") THEN
    event_kind := 'SEAT_OFFER';
  ELSIF NEW.status IN ('CONFIRMED','CANCELLED','EXPIRED','FAILED') THEN
    event_kind := NEW.status::text;
    UPDATE "TravelAlert" SET "readAt" = CURRENT_TIMESTAMP
      WHERE "bookingId" = NEW.id AND kind = 'SEAT_OFFER' AND "readAt" IS NULL;
  ELSE
    RETURN NEW;
  END IF;
  INSERT INTO "TravelAlert" ("bookingId","userId",kind) VALUES (NEW.id,NEW."userId",event_kind)
    ON CONFLICT ("bookingId",kind) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER booking_travel_alert AFTER UPDATE OF status ON bookings
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION record_travel_alert();
