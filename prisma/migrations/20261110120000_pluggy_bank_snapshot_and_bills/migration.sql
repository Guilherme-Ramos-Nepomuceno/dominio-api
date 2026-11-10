-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "bankMinimumPayment" DECIMAL(12,2),
ADD COLUMN     "bankPaid" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "bankPaidAmount" DECIMAL(12,2),
ADD COLUMN     "bankSyncedAt" TIMESTAMP(3),
ADD COLUMN     "bankTotal" DECIMAL(12,2),
ADD COLUMN     "pluggyBillId" TEXT;

-- AlterTable
ALTER TABLE "PluggyAccountMapping" ADD COLUMN     "accountType" TEXT,
ADD COLUMN     "availableCreditLimit" DECIMAL(12,2),
ADD COLUMN     "balanceDueDate" TIMESTAMP(3),
ADD COLUMN     "bankBalance" DECIMAL(12,2),
ADD COLUMN     "bankSyncedAt" TIMESTAMP(3),
ADD COLUMN     "creditLimit" DECIMAL(12,2),
ADD COLUMN     "invoicesReconciledAt" TIMESTAMP(3),
ADD COLUMN     "minimumPayment" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "PluggyPendingTransaction" ADD COLUMN     "pluggyBillId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_pluggyBillId_key" ON "Invoice"("pluggyBillId");

