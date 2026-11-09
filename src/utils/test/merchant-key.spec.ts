import { describe, it, expect } from 'vitest'
import { normalizeMerchantKey } from '../merchant-key'

describe('normalizeMerchantKey', () => {
    describe('entradas vazias', () => {
        it.each([null, undefined, '', '   ', '****', '123456', '05/09'])('devolve null para %j', (input) => {
            expect(normalizeMerchantKey(input as any)).toBeNull()
        })
    })

    describe('iFood (todas as variações viram "ifood")', () => {
        it.each([
            'IFD*SUBWAY CRIST',
            'Ifd*Subwaycrist8f5489c',
            'IFD*BURGER KING SAO PAULO',
            'IFOOD *BURGER KING',
            'IFOOD*PEDIDO 123',
            'IFOOD * MCDONALDS',
            'iFood',
            'Ifood.com Agencia de Restaurantes',
            'PAG*IFOOD',
        ])('%s', (input) => {
            expect(normalizeMerchantKey(input)).toBe('ifood')
        })
    })

    describe('Uber', () => {
        it.each([
            'UBER *TRIP HELP.UBER.COM',
            'UBER* TRIP',
            'Uber *Trip',
            'UBER *TRIP 8f5489c',
            'UBER TRIP',
            'Uber Uber *Trip Help.U',
        ])('%s -> uber', (input) => {
            expect(normalizeMerchantKey(input)).toBe('uber')
        })

        it.each(['UBER* EATS', 'UBER *EATS PENDING', 'UBER EATS', 'Uber Eats 12/10', 'UBEREATS'])('%s -> uber eats', (input) => {
            expect(normalizeMerchantKey(input)).toBe('uber eats')
        })
    })

    describe('prefixo de maquininha/intermediador é removido', () => {
        it.each([
            ['PAG*JoaoDaSilva', 'joaodasilva'],
            ['MP*MERCADOLIVRE', 'mercadolivre'],
            ['PG *TON BAR DO ZE', 'ton bar do ze'],
            ['EC *PADARIA PAO QUENTE', 'padaria pao quente'],
            ['DM*helphbomaxcom', 'helphbomaxcom'],
            ['PAYPAL *SPOTIFY', 'spotify'],
            ['PAGSEGURO*LOJA DO ZE', 'loja do ze'],
            ['SUMUP *CAFE DA ESQUINA', 'cafe da esquina'],
        ])('%s -> %s', (input, expected) => {
            expect(normalizeMerchantKey(input)).toBe(expected)
        })

        it('mantém o prefixo quando o que vem depois do "*" não identifica nada', () => {
            expect(normalizeMerchantKey('PAG*123456')).toBe('pag')
        })

        // Caso real do banco local: o que vem depois do "*" é só a cidade da
        // corrida, então o comerciante é o prefixo curto.
        it.each([
            ['99*                    SAO PAULO     BR', '99'],
            ['99* SAO PAULO', '99'],
            ['99*SP', '99'],
        ])('%s -> %s (resto é só localização)', (input, expected) => {
            expect(normalizeMerchantKey(input)).toBe(expected)
        })
    })

    describe('prefixo longo antes do "*" é o próprio comerciante', () => {
        it.each([
            ['AMAZONMKTPLC* SANTO ANDRE', 'amazonmktplc'],
            ['MERCADOLIVRE*VENDEDOR123456', 'mercadolivre'],
            ['NETFLIX *ASSINATURA', 'netflix'],
        ])('%s -> %s', (input, expected) => {
            expect(normalizeMerchantKey(input)).toBe(expected)
        })
    })

    describe('limpeza de ruído', () => {
        it.each([
            ['DROGASIL 4016', 'drogasil'],
            ['LOJAS RENNER FL 329', 'lojas renner fl'],
            ['Loja X 03/12', 'loja x'],
            ['Loja X - Parc 3/12', 'loja x'],
            ['NETFLIX.COM', 'netflix'],
            ['Padaria Pão de Açúcar', 'padaria pao de acucar'],
            ['POSTO SHELL SAO PAULO BR', 'posto shell'],
            ['RESTAURANTE SABOR CURITIBA PR', 'restaurante sabor'],
            ['PADARIA REAL SP', 'padaria real'],
            ['MERCADO 12/09 COMPRA', 'mercado compra'],
            ['SUPERMERCADO   EXTRA    123456', 'supermercado extra'],
            ['FARMACIA AB12345 CENTRO', 'farmacia centro'],
            ['Pagamento 2026-10-01 Academia', 'pagamento academia'],
            ['Compra no debito - PADARIA CENTRAL', 'padaria central'],
            ['INDITEX BRASIL LTDA', 'inditex brasil ltda'],
            ['KIWIFY', 'kiwify'],
            ['Wellhub Fulano Silva', 'wellhub fulano silva'],
            ['Pagto cartão crédito', 'pagto cartao credito'],
        ])('%s -> %s', (input, expected) => {
            expect(normalizeMerchantKey(input)).toBe(expected)
        })

        it('não apaga a descrição inteira por causa do ruído', () => {
            expect(normalizeMerchantKey('Compra no debito')).toBe('compra no debito')
            expect(normalizeMerchantKey('SAO PAULO')).toBe('sao paulo')
            expect(normalizeMerchantKey('SP')).toBe('sp')
        })

        it('ignora data e horário do lançamento', () => {
            expect(normalizeMerchantKey('PIX - RECEBIDO 10/05')).toBe('pix recebido')
            expect(normalizeMerchantKey('pix - recebido 10/06 14:32')).toBe('pix recebido')
            expect(normalizeMerchantKey('Pix recebido 10/05 08:01:59 JOAO')).toBe('pix recebido joao')
        })

        it('mantém números curtos que fazem parte do nome', () => {
            expect(normalizeMerchantKey('99APP *99POP')).toBe('99app')
            expect(normalizeMerchantKey('POSTO 7')).toBe('posto 7')
        })
    })

    describe('agrupamento', () => {
        it.each([
            ['DROGASIL 4016', 'DROGASIL 2231'],
            ['IFD*SUBWAY', 'IFOOD *BURGER KING'],
            ['Loja X 01/10', 'LOJA X 02/10'],
            ['POSTO SHELL SAO PAULO BR', 'Posto Shell'],
            ['EC *PADARIA PAO QUENTE', 'PAG*Padaria Pao Quente'],
        ])('"%s" e "%s" caem no mesmo comerciante', (a, b) => {
            expect(normalizeMerchantKey(a)).toBe(normalizeMerchantKey(b))
        })

        it('não junta comerciantes diferentes', () => {
            expect(normalizeMerchantKey('UBER *TRIP')).not.toBe(normalizeMerchantKey('UBER *EATS'))
            expect(normalizeMerchantKey('DROGASIL 4016')).not.toBe(normalizeMerchantKey('DROGA RAIA 4016'))
        })
    })
})
