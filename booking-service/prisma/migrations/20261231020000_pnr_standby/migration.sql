CREATE SEQUENCE booking_pnr_seq START 1000000000 MAXVALUE 9999999999 NO CYCLE;
ALTER TABLE bookings ADD COLUMN pnr TEXT NOT NULL DEFAULT nextval('booking_pnr_seq')::text;
ALTER SEQUENCE booking_pnr_seq OWNED BY bookings.pnr;
CREATE UNIQUE INDEX bookings_pnr_key ON bookings(pnr);

CREATE TABLE wait_entries (
    id TEXT PRIMARY KEY,
    position SERIAL NOT NULL UNIQUE,
    "userId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "fromStationId" TEXT NOT NULL,
    "toStationId" TEXT NOT NULL,
    "travelClass" TEXT NOT NULL,
    journey JSONB NOT NULL,
    passenger JSONB,
    price DOUBLE PRECISION NOT NULL,
    "boardingAt" TIMESTAMP(3) NOT NULL,
    status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','OFFERED','CLOSED')),
    "bookingId" TEXT UNIQUE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX one_active_wait_per_class ON wait_entries
    ("userId","scheduleId","fromStationId","toStationId","travelClass") WHERE status = 'WAITING';
CREATE INDEX wait_queue_order ON wait_entries
    ("scheduleId","fromStationId","toStationId","travelClass",status,position);
CREATE INDEX "wait_entries_userId_status_idx" ON wait_entries ("userId",status);
