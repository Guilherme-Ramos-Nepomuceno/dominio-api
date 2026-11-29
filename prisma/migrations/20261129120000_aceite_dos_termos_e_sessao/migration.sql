-- PRD-002 (fatia 3): aceite dos termos e sessão revogável. Só adiciona
-- colunas (ADR-024): contas existentes ficam sem aceite e com tokenVersion 0,
-- então nenhum token já emitido cai no deploy.
ALTER TABLE "User" ADD COLUMN "termsVersion" TEXT;
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
