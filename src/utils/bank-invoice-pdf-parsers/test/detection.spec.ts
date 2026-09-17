import { describe, it, expect } from 'vitest'
import { isBbFatura } from '../bb'
import { isBbConta } from '../bb-conta'
import { isInterFatura } from '../inter'
import { isInterConta } from '../inter-conta'
import { isNubankFatura } from '../nubank'
import { isNubankConta } from '../nubank-conta'
import { isSantanderFatura } from '../santander'
import { isSantanderConta } from '../santander-conta'
import { isItauConta } from '../itau'

// Garante que os detectores nao colidem entre si — cada texto real de um
// banco/produto deve bater com exatamente 1 detector.
const SAMPLES: Record<string, string> = {
    bb: 'Olá, Fulano, esta é sua fatura de setembro OUROCARD FACIL VISA Final 1111 www.bb.com.br',
    bbConta: 'Extrato de Conta Corrente Cliente FULANO S SANTOS Lançamentos Dia Lote Documento Histórico Valor BANCO DO BRASIL',
    inter: 'FULANO SILVA SANTOS VENCIMENTO 12/08/2026 BANCO INTER S/A CNPJ: 00.416.968\\0001-01 bancointer.com.br',
    interConta: 'FULANO SILVA SANTOS Instituição: Banco Inter Saldo disponível: R$ 0,01 13 de Agosto de 2026 Saldo do dia: R$ 0,00',
    nubank: 'Olá, Fulano. Esta é a sua fatura de setembro Nu Pagamentos S.A. CNPJ 18.236.120/0001-58 nubank.com.br',
    nubankConta: 'NU PAGAMENTOS S.A. Movimentações da conta 01 de janeiro de 2026 a 31 de janeiro de 2026 nubank.com.br',
    santander: 'BANCO SANTANDER (BRASIL) S.A. – CNPJ/MF90.400.888/0001-42 Esta é a fatura do seu cartão SANTANDER SX VISA',
    santanderConta: 'EXTRATO CONSOLIDADO INTELIGENTE agosto/2026 Conta Corrente Movimentação SALDO EM 31/07',
    itau: 'FULANO SILVA SANTOS extrato conta / lançamentos ... acesse itau.com.br',
}

const DETECTORS: Record<string, (text: string) => boolean> = {
    bb: isBbFatura,
    bbConta: isBbConta,
    inter: isInterFatura,
    interConta: isInterConta,
    nubank: isNubankFatura,
    nubankConta: isNubankConta,
    santander: isSantanderFatura,
    santanderConta: isSantanderConta,
    itau: isItauConta,
}

describe('bank fatura detection', () => {
    for (const [bank, text] of Object.entries(SAMPLES)) {
        it(`recognizes ${bank} and only ${bank}`, () => {
            for (const [detectorName, detect] of Object.entries(DETECTORS)) {
                expect(detect(text)).toBe(detectorName === bank)
            }
        })
    }
})
