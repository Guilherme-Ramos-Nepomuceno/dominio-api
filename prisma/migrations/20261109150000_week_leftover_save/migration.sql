-- Sobra da semana guardada com um toque (objetivo, reserva ou desejos).

-- CreateEnum
CREATE TYPE "WeekLeftoverDestination" AS ENUM ('GOAL', 'SAVINGS', 'WISH');

-- CreateTable
CREATE TABLE "WeekLeftoverSave" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekStart" TEXT NOT NULL,
    "weekEnd" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "destination" "WeekLeftoverDestination" NOT NULL,
    "targetId" TEXT,
    "targetName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeekLeftoverSave_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WeekLeftoverSave_userId_weekStart_key" ON "WeekLeftoverSave"("userId", "weekStart");

-- CreateIndex
CREATE INDEX "WeekLeftoverSave_userId_weekEnd_idx" ON "WeekLeftoverSave"("userId", "weekEnd");

-- AddForeignKey
ALTER TABLE "WeekLeftoverSave" ADD CONSTRAINT "WeekLeftoverSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
