-- Sincronização direta da Pluggy (desligada por padrão).
ALTER TABLE "Setting" ADD COLUMN "pluggyDirectSync" BOOLEAN NOT NULL DEFAULT false;
