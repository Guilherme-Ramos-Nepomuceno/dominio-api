-- CreateEnum
CREATE TYPE "DuplicateMatchDecision" AS ENUM ('YES', 'NO');

-- AlterTable
ALTER TABLE "PluggyPendingTransaction" ADD COLUMN     "matchedManualTransactionId" TEXT,
ADD COLUMN     "duplicateDecision" "DuplicateMatchDecision";
