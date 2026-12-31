ALTER TABLE schedules
  ADD COLUMN "runningState" TEXT,
  ADD COLUMN "delayMinutes" INTEGER,
  ADD COLUMN "publicNote" TEXT,
  ADD COLUMN "reportedAt" TIMESTAMP(3);
