CREATE TABLE "HelpRequest" (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  category TEXT NOT NULL, message TEXT NOT NULL, reply TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "repliedAt" TIMESTAMP(3)
);
CREATE INDEX "HelpRequest_userId_createdAt_idx" ON "HelpRequest"("userId","createdAt");
CREATE INDEX "HelpRequest_repliedAt_createdAt_idx" ON "HelpRequest"("repliedAt","createdAt");
