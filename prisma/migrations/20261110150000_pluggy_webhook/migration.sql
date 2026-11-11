-- AlterTable
ALTER TABLE "PluggyConnection" ADD COLUMN     "bankNotifyPendingSince" TIMESTAMP(3),
ADD COLUMN     "webhookId" TEXT,
ADD COLUMN     "webhookSecretHash" TEXT;
