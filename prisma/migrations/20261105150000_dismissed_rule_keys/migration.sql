-- Regras sugeridas que a pessoa dispensou (merchantKey[]).
ALTER TABLE "Setting" ADD COLUMN "dismissedRuleKeys" JSONB;
