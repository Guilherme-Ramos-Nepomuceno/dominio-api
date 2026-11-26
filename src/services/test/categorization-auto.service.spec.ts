import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CategorizationService } from '../categorization.service'
import { CategoryRuleService } from '../category-rule.service'
import { TransactionService } from '../transaction.service'
import { selectRule } from '../../utils/category-rules'
import { lookupMerchantCategory, findCategoryByNames, CANONICAL_SYNONYMS } from '../../utils/merchant-dictionary'
import { defaultNamesForPluggyCategory } from '../../utils/pluggy-category-defaults'
import { Prisma } from '@prisma/client'

const cat = (id: string, name: string, type: 'INCOME' | 'EXPENSE' = 'EXPENSE', extra: any = {}) => ({ id, name, type, userId: 'user-id', excludedFromTotals: false, ...extra }) as any
const rule = (id: string, merchantKey: string, categoryId: string, min: number | null = null, max: number | null = null, createdAt = new Date(2026, 0, 1)) => ({
    id,
    userId: 'user-id',
    merchantKey,
    categoryId,
    minAmount: min === null ? null : new Prisma.Decimal(min),
    maxAmount: max === null ? null : new Prisma.Decimal(max),
    source: 'MANUAL',
    hits: 0,
    createdAt,
    updatedAt: createdAt,
})

describe('selectRule', () => {
    const r = (id: string, min: number | null, max: number | null, createdAt = new Date(2026, 0, 1)) => ({ id, merchantKey: 'amazon', categoryId: id, minAmount: min, maxAmount: max, createdAt })

    it('regra com faixa que contém o valor vence a sem faixa; fora da faixa cai na geral', () => {
        const rules = [r('geral', null, null), r('ate60', null, 60), r('20a40', 20, 40)]
        expect(selectRule(rules, 'amazon', 30)!.id).toBe('20a40')
        expect(selectRule(rules, 'amazon', 50)!.id).toBe('ate60')
        expect(selectRule(rules, 'amazon', 500)!.id).toBe('geral')
        // Sem valor conhecido, só a regra sem faixa vale.
        expect(selectRule(rules, 'amazon', null)!.id).toBe('geral')
    })

    it('empate: faixa mais estreita, depois a mais recente', () => {
        expect(selectRule([r('larga', 0, 100), r('estreita', 10, 20)], 'amazon', 15)!.id).toBe('estreita')
        expect(selectRule([r('velha', null, null, new Date(2025, 0, 1)), r('nova', null, null, new Date(2026, 5, 1))], 'amazon', 1)!.id).toBe('nova')
    })

    it('outro comerciante ou sem chave: nada', () => {
        expect(selectRule([r('geral', null, null)], 'ifood', 10)).toBeNull()
        expect(selectRule([r('geral', null, null)], null, 10)).toBeNull()
    })
})

describe('dicionário de comerciantes e mapa padrão da Pluggy', () => {
    it('reconhece comerciantes comuns sem pegar nome parecido', () => {
        expect(lookupMerchantCategory('netflix')).toBe('Assinaturas')
        expect(lookupMerchantCategory('ifood')).toBe('Delivery')
        expect(lookupMerchantCategory('uber eats')).toBe('Delivery')
        expect(lookupMerchantCategory('uber')).toBe('Transporte')
        expect(lookupMerchantCategory('99 pop')).toBe('Transporte')
        expect(lookupMerchantCategory('carrefour')).toBe('Mercado')
        expect(lookupMerchantCategory('drogasil')).toBe('Saúde')
        expect(lookupMerchantCategory('posto ipiranga')).toBe('Combustível')
        expect(lookupMerchantCategory('mercado livre')).toBe('Compras')
        expect(lookupMerchantCategory('amazon prime')).toBe('Assinaturas')
        expect(lookupMerchantCategory('amazon')).toBe('Compras')
        expect(lookupMerchantCategory('smart fit')).toBe('Academia')
        expect(lookupMerchantCategory('sabesp')).toBe('Contas')
        expect(lookupMerchantCategory('oi fibra')).toBe('Contas')
        expect(lookupMerchantCategory('padaria do oiapoque')).toBeNull()
        expect(lookupMerchantCategory('papelaria extra')).toBeNull()
    })

    it('casa com a categoria da conta por nome normalizado e sinônimo', () => {
        const categories = [cat('c1', 'Alimentação'), cat('c2', 'Lazer'), cat('c3', 'Contas da casa'), cat('c4', 'Salário', 'INCOME')]
        expect(findCategoryByNames(categories, CANONICAL_SYNONYMS.Delivery)!.id).toBe('c1')
        expect(findCategoryByNames(categories, CANONICAL_SYNONYMS.Assinaturas)!.id).toBe('c2')
        expect(findCategoryByNames(categories, CANONICAL_SYNONYMS.Contas)!.id).toBe('c3')
        expect(findCategoryByNames(categories, CANONICAL_SYNONYMS.Academia)).toBeNull()
    })

    it('mapa padrão da Pluggy ignora caixa e hífen', () => {
        expect(defaultNamesForPluggyCategory('Taxi and ride-hailing')[0]).toBe('transporte')
        expect(defaultNamesForPluggyCategory('GROCERIES')[0]).toBe('mercado')
        expect(defaultNamesForPluggyCategory('Desconhecida')).toEqual([])
    })
})

describe('CategorizationService — fontes da Fase 4', () => {
    let txRepo: any
    let categoryRepo: any
    let ruleRepo: any
    let mapRepo: any
    let sut: CategorizationService

    beforeEach(() => {
        txRepo = {
            findMostRecentByOriginalDescriptions: vi.fn().mockResolvedValue([]),
            countCategoriesByMerchantKeys: vi.fn().mockResolvedValue([]),
            findMostRecentByDescriptionPrefixes: vi.fn().mockResolvedValue([]),
            findLastManualByMerchantKey: vi.fn().mockResolvedValue([]),
        }
        categoryRepo = {
            findAll: vi.fn().mockResolvedValue([cat('mercado', 'Mercado'), cat('compras', 'Compras'), cat('assin', 'Assinaturas'), cat('lazer', 'Lazer'), cat('sal', 'Salário', 'INCOME')]),
            findById: vi.fn(),
        }
        ruleRepo = { findByUserId: vi.fn().mockResolvedValue([]), findByMerchantKeys: vi.fn().mockResolvedValue([]), incrementHits: vi.fn() }
        mapRepo = { findByUserId: vi.fn().mockResolvedValue([]), upsert: vi.fn(), delete: vi.fn() }
        sut = new CategorizationService(txRepo, categoryRepo, ruleRepo, mapRepo)
    })

    it('regra vale quando o nome dela aparece no meio da descrição', async () => {
        ruleRepo.findByUserId.mockResolvedValueOnce([rule('jp', 'jp almeida', 'sal')])
        const [result] = await sut.suggestMany('user-id', [{ description: 'PIX - RECEBIDO JP ALMEIDA', type: 'INCOME', amount: 500 }])
        expect(result.suggestion).toEqual({ categoryId: 'sal', source: 'RULE', confidence: 'HIGH', ruleId: 'jp' })
    })

    it('nome contido só casa palavra inteira', async () => {
        ruleRepo.findByUserId.mockResolvedValueOnce([rule('jp', 'jp almeida', 'sal')])
        const [result] = await sut.suggestMany('user-id', [{ description: 'PIX - RECEBIDO JPA ALMEIDAS', type: 'INCOME', amount: 500 }])
        expect(result.suggestion?.source).not.toBe('RULE')
    })

    it('regra igual vence a contida, e a contida mais longa vence a mais curta', async () => {
        ruleRepo.findByUserId.mockResolvedValueOnce([rule('curta', 'almeida', 'compras'), rule('longa', 'jp almeida', 'lazer')])
        const [contida] = await sut.suggestMany('user-id', [{ description: 'PIX ENVIADO JP ALMEIDA', type: 'EXPENSE', amount: 50 }])
        expect(contida.suggestion?.ruleId).toBe('longa')

        ruleRepo.findByUserId.mockResolvedValueOnce([rule('contida', 'carrefour', 'compras'), rule('igual', 'carrefour express', 'mercado')])
        const [igual] = await sut.suggestMany('user-id', [{ description: 'CARREFOUR EXPRESS', type: 'EXPENSE', amount: 50 }])
        expect(igual.suggestion?.ruleId).toBe('igual')
    })

    it('RULE vem antes de HISTORY, com confiança alta e o id da regra', async () => {
        ruleRepo.findByUserId.mockResolvedValueOnce([rule('r1', 'carrefour', 'compras')])
        txRepo.findMostRecentByOriginalDescriptions.mockResolvedValueOnce([{ originalDescription: 'CARREFOUR', description: 'Carrefour', categoryId: 'mercado', type: 'EXPENSE' }])
        const [result] = await sut.suggestMany('user-id', [{ description: 'CARREFOUR', type: 'EXPENSE', amount: 100 }])
        expect(result.suggestion).toEqual({ categoryId: 'compras', source: 'RULE', confidence: 'HIGH', ruleId: 'r1' })
    })

    it('regra cuja categoria é de outro tipo não vale', async () => {
        ruleRepo.findByUserId.mockResolvedValueOnce([rule('r1', 'carrefour', 'sal')])
        const [result] = await sut.suggestMany('user-id', [{ description: 'CARREFOUR', type: 'EXPENSE' }])
        expect(result.suggestion?.source).not.toBe('RULE')
    })

    it('PLUGGY (média): mapa aprendido vence o padrão por nome', async () => {
        const [padrao] = await sut.suggestMany('user-id', [{ description: 'LOJA QUALQUER 123', type: 'EXPENSE', pluggyCategory: 'Groceries' }])
        expect(padrao.suggestion).toEqual({ categoryId: 'mercado', source: 'PLUGGY', confidence: 'MEDIUM' })

        mapRepo.findByUserId.mockResolvedValueOnce([{ pluggyCategory: 'groceries', categoryId: 'compras' }])
        const [aprendido] = await sut.suggestMany('user-id', [{ description: 'LOJA QUALQUER 123', type: 'EXPENSE', pluggyCategory: 'Groceries' }])
        expect(aprendido.suggestion).toEqual({ categoryId: 'compras', source: 'PLUGGY', confidence: 'MEDIUM' })
    })

    it('DICTIONARY (baixa) por último; sem categoria correspondente, sem sugestão', async () => {
        const [netflix] = await sut.suggestMany('user-id', [{ description: 'NETFLIX.COM', type: 'EXPENSE' }])
        expect(netflix.suggestion).toEqual({ categoryId: 'assin', source: 'DICTIONARY', confidence: 'LOW' })

        const [academia] = await sut.suggestMany('user-id', [{ description: 'SMART FIT', type: 'EXPENSE' }])
        expect(academia.suggestion).toBeNull()

        const [receita] = await sut.suggestMany('user-id', [{ description: 'NETFLIX.COM', type: 'INCOME' }])
        expect(receita.suggestion).toBeNull()
    })

    describe('autoCategorize', () => {
        it('aplica RULE e conta o hit', async () => {
            ruleRepo.findByUserId.mockResolvedValueOnce([rule('r1', 'carrefour', 'mercado')])
            expect(await sut.autoCategorize('user-id', { description: 'CARREFOUR', type: 'EXPENSE', amount: 10 })).toEqual({ categoryId: 'mercado', categorizedBy: 'RULE', ruleId: 'r1' })
            expect(ruleRepo.incrementHits).toHaveBeenCalledWith(['r1'])
        })

        it('aplica HISTORY', async () => {
            txRepo.findMostRecentByOriginalDescriptions.mockResolvedValueOnce([{ originalDescription: 'CARREFOUR', description: 'Carrefour', categoryId: 'mercado', type: 'EXPENSE' }])
            expect(await sut.autoCategorize('user-id', { description: 'CARREFOUR', type: 'EXPENSE' })).toEqual({ categoryId: 'mercado', categorizedBy: 'HISTORY' })
        })

        it('não aplica MERCHANT (mesmo alto), PLUGGY nem DICTIONARY', async () => {
            txRepo.countCategoriesByMerchantKeys.mockResolvedValueOnce([{ merchantKey: 'carrefour', categoryId: 'mercado', type: 'EXPENSE', count: 9 }])
            expect(await sut.autoCategorize('user-id', { description: 'CARREFOUR', type: 'EXPENSE' })).toBeNull()
            expect(await sut.autoCategorize('user-id', { description: 'NETFLIX', type: 'EXPENSE' })).toBeNull()
            expect(ruleRepo.incrementHits).not.toHaveBeenCalled()
        })
    })

    describe('aprendizado', () => {
        it('2 últimas manuais na mesma categoria e sem regra → sugestão', async () => {
            txRepo.findLastManualByMerchantKey.mockResolvedValueOnce([{ categoryId: 'mercado' }, { categoryId: 'mercado' }])
            expect(await sut.ruleSuggestionFor('user-id', 'carrefour', 'mercado', 'Carrefour')).toEqual({ merchantKey: 'carrefour', categoryId: 'mercado', label: 'Carrefour' })
            expect(txRepo.findLastManualByMerchantKey).toHaveBeenCalledWith('user-id', 'carrefour', 2)
        })

        it('propõe só o nome, sem termos genéricos; só termo genérico não vira sugestão', async () => {
            txRepo.findLastManualByMerchantKey.mockResolvedValueOnce([{ categoryId: 'sal' }, { categoryId: 'sal' }])
            expect(await sut.ruleSuggestionFor('user-id', 'pix recebido jp almeida', 'sal', 'JP')).toEqual({ merchantKey: 'jp almeida', categoryId: 'sal', label: 'JP' })
            expect(await sut.ruleSuggestionFor('user-id', 'pix recebido', 'sal', 'x')).toBeNull()
        })

        it('categorias diferentes, só uma classificação ou regra existente → nada', async () => {
            txRepo.findLastManualByMerchantKey.mockResolvedValueOnce([{ categoryId: 'mercado' }, { categoryId: 'compras' }])
            expect(await sut.ruleSuggestionFor('user-id', 'carrefour', 'mercado', 'x')).toBeNull()
            txRepo.findLastManualByMerchantKey.mockResolvedValueOnce([{ categoryId: 'mercado' }])
            expect(await sut.ruleSuggestionFor('user-id', 'carrefour', 'mercado', 'x')).toBeNull()
            ruleRepo.findByUserId.mockResolvedValueOnce([rule('r1', 'carrefour', 'compras')])
            expect(await sut.ruleSuggestionFor('user-id', 'carrefour', 'mercado', 'x')).toBeNull()
            expect(await sut.ruleSuggestionFor('user-id', null, 'mercado', 'x')).toBeNull()
        })

        it('conflito: acha a regra que tinha categorizado o lançamento', async () => {
            ruleRepo.findByUserId.mockResolvedValueOnce([rule('geral', 'amazon', 'compras'), rule('barata', 'amazon', 'assin', null, 60)])
            expect(await sut.ruleConflictFor('user-id', { merchantKey: 'amazon', amount: 30, categoryId: 'assin', type: 'EXPENSE' })).toEqual({ ruleId: 'barata', merchantKey: 'amazon', categoryId: 'assin' })
        })
    })

    describe('mapa da Pluggy', () => {
        it('lista aprendidos + padrões resolvidos (sem duplicar o que foi aprendido)', async () => {
            mapRepo.findByUserId.mockResolvedValueOnce([{ pluggyCategory: 'Groceries', categoryId: 'compras' }])
            const map = await sut.listPluggyCategoryMap('user-id')
            expect(map.filter((m) => m.pluggyCategory === 'Groceries')).toEqual([{ pluggyCategory: 'Groceries', categoryId: 'compras', source: 'LEARNED' }])
            expect(map.find((m) => m.pluggyCategory === 'Entertainment')).toEqual({ pluggyCategory: 'Entertainment', categoryId: 'lazer', source: 'DEFAULT' })
            expect(map.find((m) => m.pluggyCategory === 'Education')).toEqual({ pluggyCategory: 'Education', categoryId: null, source: 'DEFAULT' })
        })

        it('PUT com categoria grava; null esquece o aprendido', async () => {
            categoryRepo.findById.mockResolvedValueOnce(cat('mercado', 'Mercado'))
            await sut.setPluggyCategoryMap('user-id', 'Groceries', 'mercado')
            expect(mapRepo.upsert).toHaveBeenCalledWith('user-id', 'Groceries', 'mercado')

            mapRepo.findByUserId.mockResolvedValueOnce([{ pluggyCategory: 'Groceries', categoryId: 'mercado' }])
            await sut.setPluggyCategoryMap('user-id', 'groceries', null)
            expect(mapRepo.delete).toHaveBeenCalledWith('user-id', 'Groceries')
        })

        it('PUT com categoria de outra conta → 404', async () => {
            categoryRepo.findById.mockResolvedValueOnce({ ...cat('x', 'X'), userId: 'outro' })
            await expect(sut.setPluggyCategoryMap('user-id', 'Groceries', 'x')).rejects.toMatchObject({ statusCode: 404 })
        })
    })
})

describe('CategoryRuleService', () => {
    let settingRepo: any
    let ruleRepo: any
    let categoryRepo: any
    let sut: CategoryRuleService

    beforeEach(() => {
        ruleRepo = {
            findByUserId: vi.fn().mockResolvedValue([]),
            findByMerchantKeys: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            create: vi.fn().mockImplementation(async (data: any) => ({ ...rule('novo', data.merchantKey, data.categoryId), ...data, minAmount: data.minAmount === null ? null : new Prisma.Decimal(data.minAmount), maxAmount: data.maxAmount === null ? null : new Prisma.Decimal(data.maxAmount) })),
            update: vi.fn().mockImplementation(async (id: string, data: any) => ({ ...rule(id, data.merchantKey, data.categoryId ?? 'c1'), ...data })),
            delete: vi.fn(),
        }
        categoryRepo = { findById: vi.fn().mockResolvedValue(cat('c1', 'Mercado')) }
        settingRepo = { findByUserId: vi.fn().mockResolvedValue(null), upsert: vi.fn() }
        sut = new CategoryRuleService(ruleRepo, categoryRepo, {} as any, settingRepo)
    })

    it('recusa regra só com termos genéricos', async () => {
        await expect(sut.create('user-id', { description: 'PIX - RECEBIDO 10/05', categoryId: 'c1' })).rejects.toMatchObject({ statusCode: 400 })
        expect(ruleRepo.create).not.toHaveBeenCalled()
    })

    it('termos genéricos: lista padrão, lista da conta e voltar ao padrão', async () => {
        expect(await sut.getGenericTerms('user-id')).toMatchObject({ isDefault: true, terms: expect.arrayContaining(['pix', 'recebido']) })
        settingRepo.findByUserId.mockResolvedValueOnce({ genericTerms: ['Mensalidade', 'mensalidade', ' PIX '] })
        expect(await sut.getGenericTerms('user-id')).toMatchObject({ isDefault: false, terms: ['mensalidade', 'pix'] })

        await sut.setGenericTerms('user-id', ['Mensalidade', ' Pagto. ', 'mensalidade'])
        expect(settingRepo.upsert).toHaveBeenLastCalledWith('user-id', { genericTerms: ['mensalidade', 'pagto'] })
        await sut.setGenericTerms('user-id', null)
        expect(settingRepo.upsert.mock.calls.at(-1)[1].genericTerms).toBe(Prisma.DbNull)
    })

    it('POST com description normaliza o comerciante', async () => {
        const created = await sut.create('user-id', { description: 'IFD*BURGER KING 8f5489c', categoryId: 'c1', source: 'LEARNED' })
        expect(ruleRepo.create).toHaveBeenCalledWith({ userId: 'user-id', merchantKey: 'ifood', categoryId: 'c1', minAmount: null, maxAmount: null, source: 'LEARNED' })
        expect(created).toMatchObject({ merchantKey: 'ifood', categoryId: 'c1', minAmount: null, maxAmount: null, source: 'LEARNED', hits: 0 })
    })

    it('valida posse da categoria, faixa e duplicata', async () => {
        categoryRepo.findById.mockResolvedValueOnce({ ...cat('c1', 'X'), userId: 'outro' })
        await expect(sut.create('user-id', { merchantKey: 'ifood', categoryId: 'c1' })).rejects.toMatchObject({ statusCode: 404 })
        await expect(sut.create('user-id', { merchantKey: 'ifood', categoryId: 'c1', minAmount: 50, maxAmount: 10 })).rejects.toMatchObject({ statusCode: 400 })
        ruleRepo.findByMerchantKeys.mockResolvedValueOnce([rule('r1', 'ifood', 'c2')])
        await expect(sut.create('user-id', { merchantKey: 'ifood', categoryId: 'c1' })).rejects.toMatchObject({ statusCode: 409 })
        await expect(sut.create('user-id', { description: '***', categoryId: 'c1' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('faixa diferente do mesmo comerciante pode coexistir', async () => {
        ruleRepo.findByMerchantKeys.mockResolvedValueOnce([rule('r1', 'amazon', 'c2')])
        const created = await sut.create('user-id', { merchantKey: 'amazon', categoryId: 'c1', maxAmount: 60 })
        expect(created.maxAmount).toBe(60)
    })

    it('PUT/DELETE só da própria conta', async () => {
        ruleRepo.findById.mockResolvedValue({ ...rule('r1', 'ifood', 'c1'), userId: 'outro' })
        await expect(sut.update('user-id', 'r1', { categoryId: 'c1' })).rejects.toMatchObject({ statusCode: 404 })
        await expect(sut.delete('user-id', 'r1')).rejects.toMatchObject({ statusCode: 404 })
    })

    it('PUT troca a categoria mantendo comerciante e faixa', async () => {
        ruleRepo.findById.mockResolvedValueOnce(rule('r1', 'amazon', 'c2', null, 60))
        await sut.update('user-id', 'r1', { categoryId: 'c1' })
        expect(ruleRepo.update).toHaveBeenCalledWith('r1', { merchantKey: 'amazon', categoryId: 'c1', minAmount: null, maxAmount: 60 })
    })
})

describe('TransactionService — aplicação automática e aprendizado', () => {
    let txRepo: any
    let categorization: any
    let sut: TransactionService

    const created = (data: any) => ({ id: 'tx-1', ...data })

    beforeEach(() => {
        txRepo = {
            create: vi.fn().mockImplementation(async (data: any) => created(data)),
            findById: vi.fn(),
            update: vi.fn().mockImplementation(async (id: string, data: any) => ({ id, merchantKey: 'carrefour', description: 'Carrefour', ...data })),
        }
        categorization = {
            autoCategorize: vi.fn().mockResolvedValue(null),
            ruleSuggestionFor: vi.fn().mockResolvedValue(null),
            ruleConflictFor: vi.fn().mockResolvedValue(null),
        }
        const userRepo: any = { findById: vi.fn().mockResolvedValue({ id: 'user-id', accountType: 'PERSONAL' }) }
        // Categorias escolhidas são da própria conta (checagem de dono passa).
        const categoryRepo: any = { findById: vi.fn().mockImplementation(async (id: string) => ({ id, userId: 'user-id' })) }
        sut = new TransactionService(txRepo, userRepo, {} as any, {} as any, categoryRepo, {} as any, undefined, categorization)
    })

    it('POST sem categoria aplica a sugestão de confiança alta com a fonte', async () => {
        categorization.autoCategorize.mockResolvedValueOnce({ categoryId: 'mercado', categorizedBy: 'RULE', ruleId: 'r1' })
        await sut.create('user-id', { description: 'CARREFOUR', amount: 50, type: 'EXPENSE', date: new Date() })
        expect(categorization.autoCategorize).toHaveBeenCalledWith('user-id', { description: 'CARREFOUR', type: 'EXPENSE', amount: 50 })
        expect(txRepo.create).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'mercado', categorizedBy: 'RULE', categorizedAt: expect.any(Date) }))
    })

    it('POST sem sugestão alta continua sem categoria (caixa de entrada)', async () => {
        await sut.create('user-id', { description: 'LOJA X', amount: 50, type: 'EXPENSE', date: new Date(), categoryId: null })
        expect(txRepo.create).toHaveBeenCalledWith(expect.objectContaining({ categoryId: null, categorizedBy: null }))
    })

    it('POST com categoria escolhida não consulta sugestão', async () => {
        await sut.create('user-id', { description: 'LOJA X', amount: 50, type: 'EXPENSE', date: new Date(), categoryId: 'c1' })
        expect(categorization.autoCategorize).not.toHaveBeenCalled()
    })

    it('PUT trocando a categoria na mão devolve ruleSuggestion', async () => {
        txRepo.findById.mockResolvedValueOnce({ id: 'tx-1', userId: 'user-id', categoryId: null, categorizedBy: null, merchantKey: 'carrefour', amount: 50, type: 'EXPENSE', description: 'Carrefour' })
        categorization.ruleSuggestionFor.mockResolvedValueOnce({ merchantKey: 'carrefour', categoryId: 'mercado', label: 'Carrefour' })
        const result = await sut.update('user-id', 'tx-1', { categoryId: 'mercado' })
        expect(categorization.ruleSuggestionFor).toHaveBeenCalledWith('user-id', 'carrefour', 'mercado', 'Carrefour')
        expect(result.ruleSuggestion).toEqual({ merchantKey: 'carrefour', categoryId: 'mercado', label: 'Carrefour' })
        expect(result.ruleConflict).toBeUndefined()
    })

    it('PUT num lançamento classificado por regra devolve ruleConflict', async () => {
        txRepo.findById.mockResolvedValueOnce({ id: 'tx-1', userId: 'user-id', categoryId: 'mercado', categorizedBy: 'RULE', merchantKey: 'carrefour', amount: new Prisma.Decimal(50), type: 'EXPENSE', description: 'Carrefour' })
        categorization.ruleConflictFor.mockResolvedValueOnce({ ruleId: 'r1', merchantKey: 'carrefour', categoryId: 'mercado' })
        const result = await sut.update('user-id', 'tx-1', { categoryId: 'compras' })
        expect(categorization.ruleConflictFor).toHaveBeenCalledWith('user-id', { merchantKey: 'carrefour', amount: 50, categoryId: 'mercado', type: 'EXPENSE' })
        expect(result.ruleConflict).toEqual({ ruleId: 'r1', merchantKey: 'carrefour', categoryId: 'mercado' })
        expect(categorization.ruleSuggestionFor).not.toHaveBeenCalled()
    })

    it('PUT desfazendo a categoria automática (null) não sugere nada', async () => {
        txRepo.findById.mockResolvedValueOnce({ id: 'tx-1', userId: 'user-id', categoryId: 'mercado', categorizedBy: 'RULE', merchantKey: 'carrefour', amount: 50, type: 'EXPENSE', description: 'Carrefour' })
        const result = await sut.update('user-id', 'tx-1', { categoryId: null })
        expect(txRepo.update).toHaveBeenCalledWith('tx-1', expect.objectContaining({ categoryId: null, categorizedBy: null, categorizedAt: null }))
        expect(result).not.toHaveProperty('ruleSuggestion')
        expect(categorization.ruleConflictFor).not.toHaveBeenCalled()
    })
})
