-- Reserva sem cartão obrigatório (mesmo caminho de Transaction.categoryId, ADR-005/024):
-- só afrouxa a regra, não mexe em dados.
ALTER TABLE "SavingsGoal" ALTER COLUMN "cardId" DROP NOT NULL;

-- Meta passa a ser opcional (0 = sem meta).
ALTER TABLE "SavingsGoal" ALTER COLUMN "targetAmount" SET DEFAULT 0;

-- Novo padrão do grupo. Os valores antigos (EMERGENCIA, VIAGEM...) continuam nas
-- linhas e são lidos pelo mapa em utils/savings-kind.ts (ADR-024: sem reescrever dados).
ALTER TABLE "SavingsGoal" ALTER COLUMN "kind" SET DEFAULT 'GUARDADO';
