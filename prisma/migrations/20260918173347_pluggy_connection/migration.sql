-- CreateTable
CREATE TABLE "PluggyConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientIdCiphertext" TEXT NOT NULL,
    "clientSecretCiphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PluggyConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PluggyItem" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "pluggyItemId" TEXT NOT NULL,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PluggyItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PluggyAccountMapping" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "pluggyAccountId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "paymentMethod" "PaymentMethod",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PluggyAccountMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PluggyPendingTransaction" (
    "id" TEXT NOT NULL,
    "accountMappingId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "type" "TransactionType" NOT NULL,
    "originalDescription" TEXT NOT NULL,
    "suggestedDescription" TEXT NOT NULL,
    "suggestedCategoryId" TEXT,
    "description" TEXT NOT NULL,
    "categoryId" TEXT,
    "include" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PluggyPendingTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PluggyConnection_userId_key" ON "PluggyConnection"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PluggyItem_pluggyItemId_key" ON "PluggyItem"("pluggyItemId");

-- CreateIndex
CREATE INDEX "PluggyItem_connectionId_idx" ON "PluggyItem"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "PluggyAccountMapping_pluggyAccountId_key" ON "PluggyAccountMapping"("pluggyAccountId");

-- CreateIndex
CREATE INDEX "PluggyAccountMapping_itemId_idx" ON "PluggyAccountMapping"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "PluggyPendingTransaction_externalId_key" ON "PluggyPendingTransaction"("externalId");

-- CreateIndex
CREATE INDEX "PluggyPendingTransaction_accountMappingId_idx" ON "PluggyPendingTransaction"("accountMappingId");

-- AddForeignKey
ALTER TABLE "PluggyConnection" ADD CONSTRAINT "PluggyConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyItem" ADD CONSTRAINT "PluggyItem_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "PluggyConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyAccountMapping" ADD CONSTRAINT "PluggyAccountMapping_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "PluggyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyAccountMapping" ADD CONSTRAINT "PluggyAccountMapping_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PluggyPendingTransaction" ADD CONSTRAINT "PluggyPendingTransaction_accountMappingId_fkey" FOREIGN KEY ("accountMappingId") REFERENCES "PluggyAccountMapping"("id") ON DELETE CASCADE ON UPDATE CASCADE;
