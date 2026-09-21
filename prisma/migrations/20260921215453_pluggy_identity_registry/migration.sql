-- AlterTable
ALTER TABLE "PluggyAccountMapping" ADD COLUMN     "ownerName" TEXT,
ADD COLUMN     "taxNumber" TEXT,
ADD COLUMN     "transferNumber" TEXT;

-- AlterTable
ALTER TABLE "PluggyPendingTransaction" ADD COLUMN     "matchedTransferCardId" TEXT,
ADD COLUMN     "matchedTransferMemberId" TEXT;
