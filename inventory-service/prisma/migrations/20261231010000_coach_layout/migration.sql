ALTER TABLE "seat_inventories"
  ADD COLUMN "coachCode" TEXT,
  ADD COLUMN "travelClass" TEXT,
  ADD COLUMN "berthNumber" INTEGER,
  ADD CONSTRAINT "seat_inventories_coach_fields" CHECK (
    ("coachCode" IS NULL AND "travelClass" IS NULL AND "berthNumber" IS NULL)
    OR ("coachCode" IS NOT NULL AND "travelClass" IS NOT NULL AND "berthNumber" IS NOT NULL
      AND "travelClass" IN ('SL', '3A', '2A') AND "berthNumber" > 0)
  );
CREATE UNIQUE INDEX "seat_inventories_scheduleId_coachCode_berthNumber_key"
  ON "seat_inventories" ("scheduleId", "coachCode", "berthNumber");
