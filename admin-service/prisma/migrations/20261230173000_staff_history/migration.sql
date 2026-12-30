CREATE TABLE "StaffAction" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "outcome" TEXT NOT NULL DEFAULT 'PENDING',
  "statusCode" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "StaffAction_createdAt_idx" ON "StaffAction"("createdAt");
CREATE INDEX "StaffAction_target_createdAt_idx" ON "StaffAction"("target", "createdAt");
