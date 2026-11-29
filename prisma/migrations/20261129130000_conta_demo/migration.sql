-- PRD-002 (fatia 5): modo demo. Só adiciona (ADR-024): toda conta existente é real.
ALTER TABLE "User" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "User_isDemo_createdAt_idx" ON "User"("isDemo", "createdAt");
