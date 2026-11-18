-- CreateTable
CREATE TABLE "PluggyIgnoredTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PluggyIgnoredTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PluggyIgnoredTransaction_userId_externalId_key" ON "PluggyIgnoredTransaction"("userId", "externalId");

-- AddForeignKey
ALTER TABLE "PluggyIgnoredTransaction" ADD CONSTRAINT "PluggyIgnoredTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
