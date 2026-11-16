-- AlterTable
ALTER TABLE "PluggyConnection" ADD COLUMN     "webhookEvent" TEXT;

-- AlterTable
ALTER TABLE "PluggyItem" ADD COLUMN     "bankErrorCode" TEXT,
ADD COLUMN     "bankExecutionStatus" TEXT,
ADD COLUMN     "bankStatus" TEXT,
ADD COLUMN     "bankUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "consentExpiresAt" TIMESTAMP(3),
ADD COLUMN     "healthCheckedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PluggyInvestment" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "pluggyInvestmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subtype" TEXT,
    "issuer" TEXT,
    "balance" DECIMAL(14,2) NOT NULL,
    "amountOriginal" DECIMAL(14,2),
    "status" TEXT,
    "rate" DOUBLE PRECISION,
    "rateType" TEXT,
    "fixedAnnualRate" DOUBLE PRECISION,
    "dueDate" TIMESTAMP(3),
    "bankUpdatedAt" TIMESTAMP(3),
    "savingsGoalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PluggyInvestment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PluggyInvestment_pluggyInvestmentId_key" ON "PluggyInvestment"("pluggyInvestmentId");

-- CreateIndex
CREATE INDEX "PluggyInvestment_itemId_idx" ON "PluggyInvestment"("itemId");

-- CreateIndex
CREATE INDEX "PluggyInvestment_savingsGoalId_idx" ON "PluggyInvestment"("savingsGoalId");

-- AddForeignKey
ALTER TABLE "PluggyInvestment" ADD CONSTRAINT "PluggyInvestment_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "PluggyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyInvestment" ADD CONSTRAINT "PluggyInvestment_savingsGoalId_fkey" FOREIGN KEY ("savingsGoalId") REFERENCES "SavingsGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

