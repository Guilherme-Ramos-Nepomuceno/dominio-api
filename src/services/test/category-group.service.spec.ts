import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { CategoryGroupService } from '../category-group.service'
import { ICategoryGroupRepository } from '../../types/protocols/category-group-repository.protocol'
import { ICategoryRepository } from '../../types/protocols/category-repository.protocol'

const group = (kind: string, order: number, categories: string[] = []) => ({
    id: `g-${kind}`,
    userId: 'user-id',
    name: kind,
    kind,
    order,
    countsInWeeklyLimit: kind === 'ESSENTIALS' || kind === 'LIFESTYLE',
    categories: categories.map((id) => ({ id })),
    createdAt: new Date(),
    updatedAt: new Date(),
})

const category = (id: string, name: string, overrides: any = {}) => ({
    id,
    userId: 'user-id',
    name,
    color: '#000',
    type: 'EXPENSE',
    icon: null,
    excludedFromTotals: false,
    groupId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
})

describe('CategoryGroupService', () => {
    let groupRepo: Mocked<ICategoryGroupRepository>
    let categoryRepo: Mocked<ICategoryRepository>
    let sut: CategoryGroupService

    beforeEach(() => {
        groupRepo = {
            findByUserId: vi.fn(),
            findByUserIds: vi.fn(),
            findById: vi.fn(),
            createMany: vi.fn(),
            update: vi.fn(),
            assignCategories: vi.fn(),
        }
        categoryRepo = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllByUserIds: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            hasTransactions: vi.fn(),
        }
        sut = new CategoryGroupService(groupRepo, categoryRepo)
    })

    it('cria as categorias padrão da conta e os grupos do plano', async () => {
        groupRepo.findByUserId.mockResolvedValue([group('ESSENTIALS', 0)] as any)

        await sut.createDefaultCategories('user-id')

        const created = categoryRepo.create.mock.calls.map((c: any) => c[0])
        expect(created.map((c: any) => c.name)).toEqual(expect.arrayContaining(['Moradia', 'Mercado', 'Lazer', 'Investimento', 'Salário']))
        expect(created.every((c: any) => c.userId === 'user-id')).toBe(true)
        expect(created.filter((c: any) => c.name === 'Transferência').every((c: any) => c.excludedFromTotals)).toBe(true)
        expect(groupRepo.findByUserId).toHaveBeenCalledWith('user-id')
    })

    it('não faz nada quando a conta já tem grupos (idempotente)', async () => {
        groupRepo.findByUserId.mockResolvedValueOnce([group('ESSENTIALS', 0)] as any)
        const result = await sut.ensureDefaultGroups('user-id')
        expect(result).toHaveLength(1)
        expect(groupRepo.createMany).not.toHaveBeenCalled()
        expect(groupRepo.assignCategories).not.toHaveBeenCalled()
    })

    it('cria os 4 grupos e distribui só as despesas sem grupo e fora de transferência', async () => {
        const groups = [group('ESSENTIALS', 0), group('LIFESTYLE', 1), group('WISHES', 2), group('FUTURE', 3)]
        groupRepo.findByUserId.mockResolvedValueOnce([]).mockResolvedValue(groups as any)
        categoryRepo.findAll.mockResolvedValueOnce([
            category('c1', 'Mercado'),
            category('c2', 'Lazer'),
            category('c3', 'Investimentos'),
            category('c4', 'Salário', { type: 'INCOME' }),
            category('c5', 'Transferência', { excludedFromTotals: true }),
            category('c6', 'Farmácia', { groupId: 'outro' }),
        ] as any)

        await sut.ensureDefaultGroups('user-id')

        const created = groupRepo.createMany.mock.calls[0][1]
        expect(created.map((g) => [g.kind, g.order, g.countsInWeeklyLimit])).toEqual([
            ['ESSENTIALS', 0, true],
            ['LIFESTYLE', 1, true],
            ['WISHES', 2, false],
            ['FUTURE', 3, false],
        ])
        expect(groupRepo.assignCategories).toHaveBeenCalledWith('user-id', ['c1'], 'g-ESSENTIALS')
        expect(groupRepo.assignCategories).toHaveBeenCalledWith('user-id', ['c2'], 'g-LIFESTYLE')
        expect(groupRepo.assignCategories).toHaveBeenCalledWith('user-id', ['c3'], 'g-FUTURE')
        expect(groupRepo.assignCategories).toHaveBeenCalledTimes(3)
    })

    it('lista no formato do contrato (com categoryIds)', async () => {
        groupRepo.findByUserId.mockResolvedValueOnce([group('ESSENTIALS', 0, ['c1', 'c2'])] as any)
        const [dto] = await sut.list('user-id')
        expect(dto).toEqual({ id: 'g-ESSENTIALS', name: 'ESSENTIALS', kind: 'ESSENTIALS', order: 0, countsInWeeklyLimit: true, categoryIds: ['c1', 'c2'] })
    })

    it('não atualiza grupo de outra conta', async () => {
        groupRepo.findById.mockResolvedValueOnce({ ...group('LIFESTYLE', 1), userId: 'outro' } as any)
        await expect(sut.update('user-id', 'g-LIFESTYLE', { name: 'X' })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('renomeia e devolve o grupo atualizado', async () => {
        groupRepo.findById.mockResolvedValueOnce(group('LIFESTYLE', 1) as any)
        groupRepo.findByUserId.mockResolvedValueOnce([{ ...group('LIFESTYLE', 1), name: 'Dia a dia' }] as any)
        const result = await sut.update('user-id', 'g-LIFESTYLE', { name: 'Dia a dia' })
        expect(groupRepo.update).toHaveBeenCalledWith('g-LIFESTYLE', { name: 'Dia a dia' })
        expect(result.name).toBe('Dia a dia')
    })

    it('categoria nova sem palavra-chave vai para Estilo de vida', async () => {
        groupRepo.findByUserId.mockResolvedValueOnce([group('ESSENTIALS', 0), group('LIFESTYLE', 1)] as any)
        expect(await sut.defaultGroupIdForNewExpenseCategory('user-id', 'Lazer')).toBe('g-LIFESTYLE')
    })

    it.each([
        ['Moradia', 'g-ESSENTIALS'],
        ['Alimentação', 'g-ESSENTIALS'],
        ['Investimentos', 'g-FUTURE'],
    ])('categoria nova "%s" vai para o grupo pelo nome (%s)', async (name, expected) => {
        groupRepo.findByUserId.mockResolvedValueOnce([group('ESSENTIALS', 0), group('LIFESTYLE', 1), group('WISHES', 2), group('FUTURE', 3)] as any)
        expect(await sut.defaultGroupIdForNewExpenseCategory('user-id', name)).toBe(expected)
    })
})
