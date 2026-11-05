-- AlterTable
ALTER TABLE "Family" ADD COLUMN "coupleSplitMode" TEXT NOT NULL DEFAULT 'TOGETHER';

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "paidByUserId" TEXT;

-- CreateTable
CREATE TABLE "CoupleSettlement" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupleSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoupleSettlement_familyId_month_idx" ON "CoupleSettlement"("familyId", "month");

-- AddForeignKey
ALTER TABLE "CoupleSettlement" ADD CONSTRAINT "CoupleSettlement_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;
