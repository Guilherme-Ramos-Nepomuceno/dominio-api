-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "dismissedPaymentMatchIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
