-- Fase 2 (planejar o mês): só aditiva — tabelas/enums novos, coluna nullable
-- em Category e monthStartDay com default constante (Postgres 11+ não
-- reescreve a tabela). Nenhum dado existente é alterado: os grupos padrão
-- são criados sob demanda pela API (CategoryGroupService.ensureDefaultGroups).

-- CreateEnum
CREATE TYPE "GroupKind" AS ENUM ('ESSENTIALS', 'LIFESTYLE', 'WISHES', 'FUTURE');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CLOSED');

-- CreateEnum
CREATE TYPE "BudgetSource" AS ENUM ('INCOME', 'MANUAL');

-- CreateEnum
CREATE TYPE "WishStatus" AS ENUM ('OPEN', 'BOUGHT', 'POSTPONED', 'GOAL', 'REMOVED');

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN     "monthStartDay" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "groupId" TEXT;

-- CreateTable
CREATE TABLE "CategoryGroup" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "GroupKind" NOT NULL,
    "order" INTEGER NOT NULL,
    "countsInWeeklyLimit" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategoryGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "budgetAmount" DECIMAL(10,2),
    "budgetSource" "BudgetSource" NOT NULL DEFAULT 'INCOME',
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "weeklyLimitEnabled" BOOLEAN NOT NULL DEFAULT true,
    "originalSnapshot" JSONB,
    "confirmedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthPlanCategory" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "plannedVariable" DECIMAL(10,2) NOT NULL,
    "originalPlannedVariable" DECIMAL(10,2),

    CONSTRAINT "MonthPlanCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wish" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "estimatedAmount" DECIMAL(10,2) NOT NULL,
    "actualAmount" DECIMAL(10,2),
    "categoryId" TEXT,
    "priority" INTEGER NOT NULL,
    "status" "WishStatus" NOT NULL DEFAULT 'OPEN',
    "postponedCount" INTEGER NOT NULL DEFAULT 0,
    "link" TEXT,
    "notes" TEXT,
    "transactionId" TEXT,
    "goalId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Wish_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CategoryGroup_userId_idx" ON "CategoryGroup"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryGroup_userId_kind_key" ON "CategoryGroup"("userId", "kind");

-- CreateIndex
CREATE INDEX "MonthPlan_userId_idx" ON "MonthPlan"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MonthPlan_userId_year_month_key" ON "MonthPlan"("userId", "year", "month");

-- CreateIndex
CREATE INDEX "MonthPlanCategory_categoryId_idx" ON "MonthPlanCategory"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "MonthPlanCategory_planId_categoryId_key" ON "MonthPlanCategory"("planId", "categoryId");

-- CreateIndex
CREATE INDEX "Wish_userId_year_month_idx" ON "Wish"("userId", "year", "month");

-- CreateIndex
CREATE INDEX "Wish_transactionId_idx" ON "Wish"("transactionId");

-- CreateIndex
CREATE INDEX "Category_groupId_idx" ON "Category"("groupId");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CategoryGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryGroup" ADD CONSTRAINT "CategoryGroup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthPlan" ADD CONSTRAINT "MonthPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthPlanCategory" ADD CONSTRAINT "MonthPlanCategory_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MonthPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthPlanCategory" ADD CONSTRAINT "MonthPlanCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

