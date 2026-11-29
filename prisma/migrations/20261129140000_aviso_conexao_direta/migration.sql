-- PRD-002 (fatia 6): "Me avise quando chegar" da conexão direta com o banco.
-- Só adiciona (ADR-024).
ALTER TABLE "User" ADD COLUMN "bankDirectInterestAt" TIMESTAMP(3);
