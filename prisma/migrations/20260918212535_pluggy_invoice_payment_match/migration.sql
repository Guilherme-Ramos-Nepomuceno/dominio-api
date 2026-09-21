-- CreateEnum
CREATE TYPE "InvoicePaymentDecision" AS ENUM ('YES', 'NO');

-- AlterTable
ALTER TABLE "PluggyPendingTransaction" ADD COLUMN     "invoicePaymentDecision" "InvoicePaymentDecision",
ADD COLUMN     "matchedInvoiceCardId" TEXT,
ADD COLUMN     "matchedInvoiceMonth" TEXT;
