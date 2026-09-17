-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "originalDescription" TEXT,
ADD COLUMN     "externalId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_userId_externalId_key" ON "Transaction"("userId", "externalId");
