-- MCP: clientes OAuth, pedidos de autorização e tokens de acesso (só o
-- hash). Só adiciona (ADR-024).
-- CreateEnum
CREATE TYPE "McpTokenKind" AS ENUM ('PERSONAL', 'OAUTH');

-- CreateTable
CREATE TABLE "McpOAuthClient" (
    "id" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpOAuthClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpAuthRequest" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "state" TEXT,
    "scopes" TEXT[],
    "resource" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "approvedById" TEXT,
    "accountId" TEXT,
    "grantedScopes" TEXT[],
    "codeHash" TEXT,
    "approvedAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpAuthRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpToken" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "kind" "McpTokenKind" NOT NULL,
    "name" TEXT NOT NULL,
    "clientId" TEXT,
    "scopes" TEXT[],
    "accessTokenHash" TEXT NOT NULL,
    "accessExpiresAt" TIMESTAMP(3),
    "refreshTokenHash" TEXT,
    "refreshExpiresAt" TIMESTAMP(3),
    "ownerTokenVersion" INTEGER NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "McpAuthRequest_codeHash_key" ON "McpAuthRequest"("codeHash");

-- CreateIndex
CREATE INDEX "McpAuthRequest_expiresAt_idx" ON "McpAuthRequest"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "McpToken_accessTokenHash_key" ON "McpToken"("accessTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "McpToken_refreshTokenHash_key" ON "McpToken"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "McpToken_ownerId_revokedAt_idx" ON "McpToken"("ownerId", "revokedAt");

-- AddForeignKey
ALTER TABLE "McpToken" ADD CONSTRAINT "McpToken_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpToken" ADD CONSTRAINT "McpToken_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

