-- CreateEnum
CREATE TYPE "CardKind" AS ENUM ('CARD', 'CHECKING', 'SAVINGS');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CREDIT', 'DEBIT');

-- AlterTable
ALTER TABLE "Card" ADD COLUMN     "hasCredit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Card" ADD COLUMN     "hasDebit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Card" ADD COLUMN     "kind" "CardKind" NOT NULL DEFAULT 'CARD';

-- Backfill hasCredit/hasDebit from the legacy "type" column before dropping it
UPDATE "Card" SET "hasCredit" = (type = 'CREDIT'), "hasDebit" = (type = 'DEBIT');

-- AlterTable
ALTER TABLE "SavingsGoal" ADD COLUMN     "icon" TEXT NOT NULL DEFAULT 'PiggyBank';
ALTER TABLE "SavingsGoal" ADD COLUMN     "isCasal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "isCasal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Transaction" ADD COLUMN     "paymentMethod" "PaymentMethod";

-- DropForeignKey / AddForeignKey (parentId cascades on delete now)
ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_parentId_fkey";
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DropIndex
DROP INDEX "Card_userId_type_idx";

-- CreateIndex
CREATE INDEX "Card_userId_hasCredit_idx" ON "Card"("userId", "hasCredit");

-- AlterTable (drop legacy column/type only after backfill above)
ALTER TABLE "Card" DROP COLUMN "type";

-- DropEnum
DROP TYPE "CardType";
