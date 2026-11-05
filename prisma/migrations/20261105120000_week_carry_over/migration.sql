-- Sobra/excesso da semana: MONTH (ajusta as próximas semanas) ou WEEK (fica nela).
ALTER TABLE "Setting" ADD COLUMN "weekCarryOver" TEXT NOT NULL DEFAULT 'MONTH';
