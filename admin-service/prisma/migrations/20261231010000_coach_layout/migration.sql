ALTER TABLE "seats"
  ADD COLUMN "coachCode" TEXT,
  ADD COLUMN "travelClass" TEXT,
  ADD COLUMN "berthNumber" INTEGER,
  ADD CONSTRAINT "seats_coach_fields" CHECK (
    ("coachCode" IS NULL AND "travelClass" IS NULL AND "berthNumber" IS NULL)
    OR ("coachCode" IS NOT NULL AND "travelClass" IS NOT NULL AND "berthNumber" IS NOT NULL
      AND "travelClass" IN ('SL', '3A', '2A') AND "berthNumber" > 0)
  );
CREATE UNIQUE INDEX "seats_trainId_coachCode_berthNumber_key"
  ON "seats" ("trainId", "coachCode", "berthNumber");
