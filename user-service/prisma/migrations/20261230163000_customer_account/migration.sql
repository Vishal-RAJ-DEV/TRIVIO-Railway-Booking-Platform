ALTER TABLE "User"
  ADD COLUMN "preferredBerth" TEXT,
  ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN "confirmationEmails" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "SavedPassenger" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "age" INTEGER NOT NULL CHECK ("age" BETWEEN 1 AND 120),
  "gender" TEXT NOT NULL CHECK ("gender" IN ('MALE','FEMALE','OTHER'))
);
CREATE INDEX "SavedPassenger_userId_idx" ON "SavedPassenger"("userId");
