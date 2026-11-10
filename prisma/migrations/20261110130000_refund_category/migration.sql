-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "isRefund" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "refundCategoryId" TEXT;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_refundCategoryId_fkey" FOREIGN KEY ("refundCategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

