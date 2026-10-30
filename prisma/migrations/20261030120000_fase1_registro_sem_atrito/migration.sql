-- Fase 1 (registro sem atrito): só aditiva / relaxa restrição — sem perda de
-- dados e sem default em coluna nova (nenhuma reescrita de tabela).
-- merchantKey das transações já existentes é preenchido depois, fora da
-- migration, por scripts/backfill-merchant-key.ts (a normalização é em TS).

-- CreateEnum
CREATE TYPE "CategorizedBy" AS ENUM ('MANUAL', 'RULE', 'HISTORY', 'MERCHANT', 'PLUGGY', 'DICTIONARY');

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "categorizedAt" TIMESTAMP(3),
ADD COLUMN     "categorizedBy" "CategorizedBy",
ADD COLUMN     "merchantKey" TEXT,
ALTER COLUMN "categoryId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PluggyConnection" ADD COLUMN     "syncStartedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProductEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "properties" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductEvent_name_createdAt_idx" ON "ProductEvent"("name", "createdAt");

-- CreateIndex
CREATE INDEX "ProductEvent_userId_createdAt_idx" ON "ProductEvent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Transaction_userId_merchantKey_idx" ON "Transaction"("userId", "merchantKey");

-- AddForeignKey
ALTER TABLE "ProductEvent" ADD CONSTRAINT "ProductEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

