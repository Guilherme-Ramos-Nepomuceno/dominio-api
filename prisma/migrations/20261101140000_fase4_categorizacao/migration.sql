-- Fase 4 (categorizar sozinho): só aditiva — duas tabelas novas e duas colunas
-- nullable na fila da Pluggy. Nenhum dado existente é alterado.

-- CreateEnum
CREATE TYPE "RuleSource" AS ENUM ('LEARNED', 'MANUAL');

-- AlterTable
ALTER TABLE "PluggyPendingTransaction" ADD COLUMN     "pluggyCategory" TEXT,
ADD COLUMN     "suggestionSource" "CategorizedBy";

-- CreateTable
CREATE TABLE "CategoryRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "merchantKey" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "minAmount" DECIMAL(10,2),
    "maxAmount" DECIMAL(10,2),
    "source" "RuleSource" NOT NULL DEFAULT 'MANUAL',
    "hits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategoryRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PluggyCategoryMap" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pluggyCategory" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PluggyCategoryMap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CategoryRule_userId_merchantKey_idx" ON "CategoryRule"("userId", "merchantKey");

-- CreateIndex
CREATE INDEX "CategoryRule_categoryId_idx" ON "CategoryRule"("categoryId");

-- CreateIndex
CREATE INDEX "PluggyCategoryMap_categoryId_idx" ON "PluggyCategoryMap"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "PluggyCategoryMap_userId_pluggyCategory_key" ON "PluggyCategoryMap"("userId", "pluggyCategory");

-- AddForeignKey
ALTER TABLE "CategoryRule" ADD CONSTRAINT "CategoryRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryRule" ADD CONSTRAINT "CategoryRule_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyCategoryMap" ADD CONSTRAINT "PluggyCategoryMap_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyCategoryMap" ADD CONSTRAINT "PluggyCategoryMap_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

