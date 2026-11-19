import { describe, it, expect, beforeEach } from 'vitest'
import { SavingsCompositionService } from '../savings-composition.service'
import {
    ISavingsCompositionRepository,
    InvestmentWithRows,
    GoalSummary,
    SourceRow,
} from '../../types/protocols/savings-composition-repository.protocol'

// Repositório em memória: o que importa aqui é a regra, não o Prisma.
class FakeRepo implements ISavingsCompositionRepository {
    goals = new Map<string, GoalSummary>()
    investments = new Map<string, InvestmentWithRows>()
    objectives: { goalId: string; goalName: string; savingsGoalId: string; amount: number }[] = []
    sources = new Map<string, SourceRow>()
    adjustments: { userId: string; investmentId: string | null; message: string; amount: number; dismissed?: boolean; id: string }[] = []
    private seq = 0

    private nameOf(id: string) {
        return this.goals.get(id)?.name ?? id
    }

    async listInvestments() {
        return [...this.investments.values()].map((i) => ({ ...i, rows: i.rows.map((r) => ({ ...r })) }))
    }
    async getInvestment(_userId: string, id: string) {
        const inv = this.investments.get(id)
        return inv ? { ...inv, rows: inv.rows.map((r) => ({ ...r })) } : null
    }
    async replaceInvestmentRows(investmentId: string, rows: { goalId: string; amount: number }[]) {
        this.investments.get(investmentId)!.rows = rows.filter((r) => r.amount > 0).map((r) => ({ goalId: r.goalId, goalName: this.nameOf(r.goalId), amount: r.amount }))
    }
    async findGoals(ids: string[]) {
        return ids.map((id) => this.goals.get(id)).filter((g): g is GoalSummary => !!g).map((g) => ({ ...g }))
    }
    async findDefaultGoal(userId: string) {
        return [...this.goals.values()].find((g) => g.userId === userId && g.isDefault) ?? null
    }
    async createDefaultGoal(userId: string) {
        const goal = { id: `default-${userId}`, userId, name: 'Guardado', currentAmount: 0, isDefault: true }
        this.goals.set(goal.id, goal)
        return { ...goal }
    }
    async setGoalBalance(goalId: string, amount: number) {
        this.goals.get(goalId)!.currentAmount = amount
    }
    async findGoalInvestmentRows(goalId: string) {
        const out: { investmentId: string; amount: number }[] = []
        for (const inv of this.investments.values()) for (const r of inv.rows) if (r.goalId === goalId) out.push({ investmentId: inv.id, amount: r.amount })
        return out
    }
    async listObjectiveAllocations(savingsGoalId: string) {
        return this.objectives.filter((o) => o.savingsGoalId === savingsGoalId).map((o) => ({ goalId: o.goalId, goalName: o.goalName, amount: o.amount }))
    }
    async setObjectiveAllocation(objectiveId: string, savingsGoalId: string, amount: number) {
        const row = this.objectives.find((o) => o.goalId === objectiveId && o.savingsGoalId === savingsGoalId)!
        if (amount <= 0) this.objectives = this.objectives.filter((o) => o !== row)
        else row.amount = amount
    }
    async listSources(savingsGoalId: string) {
        return [...this.sources.values()].filter((s) => s.savingsGoalId === savingsGoalId)
    }
    async findSource(id: string) {
        return this.sources.get(id) ?? null
    }
    async createSource(savingsGoalId: string, name: string, amount: number) {
        const id = `src-${++this.seq}`
        const row = { id, savingsGoalId, userId: this.goals.get(savingsGoalId)!.userId, name, amount }
        this.sources.set(id, row)
        return row
    }
    async updateSource(id: string, data: { name?: string; amount?: number; savingsGoalId?: string }) {
        Object.assign(this.sources.get(id)!, data)
    }
    async deleteSource(id: string) {
        this.sources.delete(id)
    }
    async createAdjustment(userId: string, data: { investmentId: string | null; message: string; amount: number }) {
        this.adjustments.push({ userId, id: `adj-${++this.seq}`, ...data })
    }
    async listAdjustments(userId: string) {
        return this.adjustments.filter((a) => a.userId === userId && !a.dismissed).map((a) => ({ ...a, createdAt: new Date() }))
    }
    async dismissAdjustment(userId: string, id: string) {
        const a = this.adjustments.find((x) => x.id === id && x.userId === userId)
        if (a) a.dismissed = true
    }

    // ajudantes dos testes
    addGoal(id: string, name: string, currentAmount = 0, userId = 'u1', isDefault = false) {
        this.goals.set(id, { id, userId, name, currentAmount, isDefault })
    }
    addInvestment(id: string, balance: number, extra: Partial<InvestmentWithRows> = {}) {
        this.investments.set(id, { id, name: `Inv ${id}`, balance, status: 'ACTIVE', legacyGoalId: null, rows: [], ...extra })
    }
    rowsOf(id: string) {
        return this.investments.get(id)!.rows.map((r) => [r.goalId, r.amount])
    }
    balance(id: string) {
        return this.goals.get(id)!.currentAmount
    }
}

describe('SavingsCompositionService', () => {
    let repo: FakeRepo
    let sut: SavingsCompositionService
    const DEF = 'default-u1'

    beforeEach(() => {
        repo = new FakeRepo()
        sut = new SavingsCompositionService(repo)
    })

    describe('reconcile', () => {
        it('investimento sem destino cai em Guardado, que é criada na hora', async () => {
            repo.addInvestment('i1', 1000)
            await sut.reconcile('u1')
            expect(repo.rowsOf('i1')).toEqual([[DEF, 1000]])
            expect(repo.balance(DEF)).toBe(1000)
        })

        it('é idempotente: rodar de novo não muda nada nem cria aviso', async () => {
            repo.addInvestment('i1', 1000)
            await sut.reconcile('u1')
            await sut.reconcile('u1')
            expect(repo.balance(DEF)).toBe(1000)
            expect(repo.adjustments).toHaveLength(0)
        })

        it('sem investimento nenhum, não cria Guardado', async () => {
            await sut.reconcile('u1')
            expect(await repo.findDefaultGoal('u1')).toBeNull()
        })

        it('ligação antiga vira parte da reserva ligada e o saldo só acompanha o banco', async () => {
            repo.addGoal('emerg', 'Emergência', 500)
            repo.addInvestment('i1', 520, { legacyGoalId: 'emerg' })
            await sut.reconcile('u1')
            expect(repo.rowsOf('i1')).toEqual([['emerg', 520]])
            expect(repo.balance('emerg')).toBe(520)
            expect(await repo.findDefaultGoal('u1')).toBeNull()
        })

        it('rendimento sobe na proporção das partes', async () => {
            repo.addGoal('emerg', 'Emergência', 800)
            repo.addGoal('viagem', 'Viagem', 200)
            repo.addInvestment('i1', 1100, {
                rows: [
                    { goalId: 'emerg', goalName: 'Emergência', amount: 800 },
                    { goalId: 'viagem', goalName: 'Viagem', amount: 200 },
                ],
            })
            await sut.reconcile('u1')
            expect(repo.balance('emerg')).toBe(880)
            expect(repo.balance('viagem')).toBe(220)
            expect(repo.adjustments).toHaveLength(0)
        })

        it('resgate sai primeiro de Guardado, depois das reservas, e avisa', async () => {
            repo.addGoal(DEF, 'Guardado', 300, 'u1', true)
            repo.addGoal('emerg', 'Emergência', 700)
            repo.addInvestment('i1', 600, {
                rows: [
                    { goalId: DEF, goalName: 'Guardado', amount: 300 },
                    { goalId: 'emerg', goalName: 'Emergência', amount: 700 },
                ],
            })
            await sut.reconcile('u1')
            expect(repo.balance(DEF)).toBe(0)
            expect(repo.balance('emerg')).toBe(600)
            expect(repo.adjustments).toHaveLength(1)
            expect(repo.adjustments[0].message).toContain('Você resgatou')
            expect(repo.adjustments[0].message).toContain('Tirei de Guardado e Emergência')
            expect(repo.adjustments[0].investmentId).toBe('i1')
        })

        it('quando o saldo da reserva fica abaixo do separado, reduz o objetivo e diz isso no aviso', async () => {
            repo.addGoal('emerg', 'Emergência', 700)
            repo.objectives.push({ goalId: 'obj1', goalName: 'Carro', savingsGoalId: 'emerg', amount: 650 })
            repo.addInvestment('i1', 600, { rows: [{ goalId: 'emerg', goalName: 'Emergência', amount: 700 }] })
            await sut.reconcile('u1')
            expect(repo.balance('emerg')).toBe(600)
            expect(repo.objectives[0].amount).toBe(600)
            expect(repo.adjustments[0].message).toContain('O separado para Carro foi reduzido')
        })

        it('investimento resgatado por inteiro some das reservas', async () => {
            repo.addGoal('emerg', 'Emergência', 400)
            repo.addInvestment('i1', 0, { status: 'TOTAL_WITHDRAWAL', rows: [{ goalId: 'emerg', goalName: 'Emergência', amount: 400 }] })
            await sut.reconcile('u1')
            expect(repo.rowsOf('i1')).toEqual([])
            expect(repo.balance('emerg')).toBe(0)
            expect(repo.adjustments).toHaveLength(1)
        })

        it('queda pequena (mercado) divide entre todas e não avisa', async () => {
            repo.addGoal(DEF, 'Guardado', 500, 'u1', true)
            repo.addGoal('a', 'A', 500)
            repo.addInvestment('i1', 990, {
                rows: [
                    { goalId: DEF, goalName: 'Guardado', amount: 500 },
                    { goalId: 'a', goalName: 'A', amount: 500 },
                ],
            })
            await sut.reconcile('u1')
            expect(repo.balance(DEF)).toBe(495)
            expect(repo.balance('a')).toBe(495)
            expect(repo.adjustments).toHaveLength(0)
        })
    })

    describe('setInvestmentAllocations', () => {
        beforeEach(() => {
            repo.addGoal(DEF, 'Guardado', 1000, 'u1', true)
            repo.addGoal('emerg', 'Emergência', 0)
            repo.addInvestment('i1', 1000, { rows: [{ goalId: DEF, goalName: 'Guardado', amount: 1000 }] })
        })

        it('divide o valor e deixa o resto em Guardado', async () => {
            await sut.setInvestmentAllocations('u1', 'i1', [{ savingsGoalId: 'emerg', amount: 600 }])
            expect(repo.rowsOf('i1')).toEqual([['emerg', 600], [DEF, 400]])
            expect(repo.balance('emerg')).toBe(600)
            expect(repo.balance(DEF)).toBe(400)
        })

        it('não deixa dividir mais do que o investimento tem', async () => {
            await expect(sut.setInvestmentAllocations('u1', 'i1', [{ savingsGoalId: 'emerg', amount: 1200 }])).rejects.toMatchObject({ statusCode: 400 })
            expect(repo.balance('emerg')).toBe(0)
        })

        it('recusa reserva de outra pessoa', async () => {
            repo.addGoal('alheia', 'Alheia', 0, 'u2')
            await expect(sut.setInvestmentAllocations('u1', 'i1', [{ savingsGoalId: 'alheia', amount: 10 }])).rejects.toMatchObject({ statusCode: 404 })
        })

        it('recusa tirar dinheiro de uma reserva que já está separado para objetivo, sem gravar nada', async () => {
            await sut.setInvestmentAllocations('u1', 'i1', [{ savingsGoalId: 'emerg', amount: 600 }])
            repo.objectives.push({ goalId: 'obj1', goalName: 'Carro', savingsGoalId: 'emerg', amount: 500 })
            await expect(sut.setInvestmentAllocations('u1', 'i1', [{ savingsGoalId: 'emerg', amount: 100 }])).rejects.toMatchObject({ statusCode: 400 })
            expect(repo.balance('emerg')).toBe(600)
            expect(repo.objectives[0].amount).toBe(500)
        })

        it('zerar as partes manda tudo de volta para Guardado', async () => {
            await sut.setInvestmentAllocations('u1', 'i1', [{ savingsGoalId: 'emerg', amount: 600 }])
            await sut.setInvestmentAllocations('u1', 'i1', [])
            expect(repo.rowsOf('i1')).toEqual([[DEF, 1000]])
            expect(repo.balance('emerg')).toBe(0)
        })
    })

    describe('fontes manuais', () => {
        beforeEach(() => {
            repo.addGoal('emerg', 'Emergência', 1000)
        })

        it('dinheiro novo soma no saldo da reserva', async () => {
            await sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Poupança', amount: 300 })
            expect(repo.balance('emerg')).toBe(1300)
        })

        it('sem reserva escolhida vai para Guardado, criada na hora', async () => {
            await sut.addSource('u1', { name: 'Dinheiro em casa', amount: 200 })
            expect(repo.balance(DEF)).toBe(200)
        })

        it('detalhar o que já estava no saldo (fromRest) não soma de novo', async () => {
            await sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Tesouro Selic', amount: 600, fromRest: true })
            expect(repo.balance('emerg')).toBe(1000)
            await expect(sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Outro', amount: 500, fromRest: true })).rejects.toMatchObject({ statusCode: 400 })
        })

        it('retirar reduz o saldo e o separado para objetivos, e avisa', async () => {
            const { id } = await sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Poupança', amount: 500 })
            repo.objectives.push({ goalId: 'obj1', goalName: 'Viagem', savingsGoalId: 'emerg', amount: 1400 })
            await sut.updateSource('u1', id, { amount: 100 })
            expect(repo.balance('emerg')).toBe(1100)
            expect(repo.objectives[0].amount).toBe(1100)
            expect(repo.adjustments[0].message).toContain('Você retirou')
        })

        it('retirar sem mexer em objetivo não gera aviso', async () => {
            const { id } = await sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Poupança', amount: 500 })
            await sut.updateSource('u1', id, { amount: 400 })
            expect(repo.balance('emerg')).toBe(1400)
            expect(repo.adjustments).toHaveLength(0)
        })

        it('valor zero remove a fonte e o saldo dela', async () => {
            const { id } = await sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Poupança', amount: 500 })
            await sut.updateSource('u1', id, { amount: 0 })
            expect(repo.sources.size).toBe(0)
            expect(repo.balance('emerg')).toBe(1000)
        })

        it('mover para outra reserva leva o valor junto', async () => {
            repo.addGoal('viagem', 'Viagem', 0)
            const { id } = await sut.addSource('u1', { savingsGoalId: 'emerg', name: 'Poupança', amount: 500 })
            await sut.updateSource('u1', id, { savingsGoalId: 'viagem' })
            expect(repo.balance('emerg')).toBe(1000)
            expect(repo.balance('viagem')).toBe(500)
            expect(repo.sources.get(id)!.savingsGoalId).toBe('viagem')
        })

        it('fonte de outra pessoa → 404', async () => {
            repo.addGoal('alheia', 'Alheia', 0, 'u2')
            const { id } = await sut.addSource('u2', { savingsGoalId: 'alheia', name: 'X', amount: 10 })
            await expect(sut.updateSource('u1', id, { amount: 1 })).rejects.toMatchObject({ statusCode: 404 })
        })

        it('nome vazio e valor zero na criação são recusados', async () => {
            await expect(sut.addSource('u1', { savingsGoalId: 'emerg', name: '  ', amount: 10 })).rejects.toMatchObject({ statusCode: 400 })
            await expect(sut.addSource('u1', { savingsGoalId: 'emerg', name: 'X', amount: 0 })).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    describe('releaseGoalInvestments', () => {
        it('a parte da reserva excluída volta para Guardado', async () => {
            repo.addGoal('emerg', 'Emergência', 600)
            repo.addInvestment('i1', 600, { rows: [{ goalId: 'emerg', goalName: 'Emergência', amount: 600 }] })
            await sut.releaseGoalInvestments('u1', 'emerg')
            expect(repo.rowsOf('i1')).toEqual([[DEF, 600]])
            expect(repo.balance(DEF)).toBe(600)
        })
    })

    describe('avisos', () => {
        it('lista os que não foram dispensados e para de listar depois de dispensar', async () => {
            await repo.createAdjustment('u1', { investmentId: null, message: 'm', amount: 1 })
            const [first] = await sut.listAdjustments('u1')
            expect(first.message).toBe('m')
            await sut.dismissAdjustment('u1', first.id)
            expect(await sut.listAdjustments('u1')).toEqual([])
        })
    })
})
