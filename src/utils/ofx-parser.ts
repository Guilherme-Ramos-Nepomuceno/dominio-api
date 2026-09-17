import { parseStrict } from 'ofx-js'

export interface ParsedOfxTransaction {
    externalId: string
    date: Date
    amount: number
    type: 'INCOME' | 'EXPENSE'
    rawDescription: string
    // Alguns parsers (ex: fatura em PDF) já sabem identificar a parcela no
    // próprio formato da linha — quando presente, o service não precisa
    // rodar a heurística genérica de novo.
    installments?: number
    currentInstallment?: number
    // Descrição já sem o trecho de parcela (ex: sem "PARC 03/12") — quando
    // ausente, o service usa `rawDescription` como sugestão de nome.
    cleanDescription?: string
}

// Datas OFX vem como YYYYMMDD, YYYYMMDDHHMMSS ou YYYYMMDDHHMMSS.mmm[±HH:MM] —
// só o dia importa aqui (o resto do sistema trabalha com "meio-dia local" pra
// evitar problema de fuso), então extrai só ano/mes/dia.
function parseOfxDate(value: string): Date {
    const year = Number(value.slice(0, 4))
    const month = Number(value.slice(4, 6))
    const day = Number(value.slice(6, 8))
    return new Date(year, month - 1, day, 12, 0, 0)
}

function toArray<T>(value: T | T[] | undefined): T[] {
    if (!value) return []
    return Array.isArray(value) ? value : [value]
}

// Extrai as STMTTRN de um extrato bancário (conta corrente/poupança - débito)
// ou de fatura de cartão de crédito — o OFX usa uma estrutura diferente pra
// cada um (BANKMSGSRSV1 vs CREDITCARDMSGSRSV1), mas ambas terminam num
// BANKTRANLIST com a mesma forma.
export function parseOfxTransactions(fileContent: string): ParsedOfxTransaction[] {
    const parsed = parseStrict(fileContent)

    const bankList = parsed.OFX.BANKMSGSRSV1?.STMTTRNRS
    const ccList = parsed.OFX.CREDITCARDMSGSRSV1?.CCSTMTTRNRS

    const bankTranLists = [
        ...toArray(bankList).map((r) => r.STMTRS?.BANKTRANLIST),
        ...toArray(ccList).map((r) => r.CCSTMTRS?.BANKTRANLIST),
    ].filter((l): l is NonNullable<typeof l> => !!l)

    if (bankTranLists.length === 0) {
        throw new Error('Nenhuma transação encontrada no arquivo OFX (formato não reconhecido ou extrato vazio)')
    }

    const transactions: ParsedOfxTransaction[] = []

    for (const list of bankTranLists) {
        for (const trn of toArray(list.STMTTRN)) {
            const amount = Number(trn.TRNAMT)
            if (Number.isNaN(amount) || amount === 0) continue

            transactions.push({
                externalId: trn.FITID,
                date: parseOfxDate(trn.DTPOSTED),
                amount: Math.abs(amount),
                // TRNAMT negativo = saída (despesa); positivo = entrada (receita).
                type: amount < 0 ? 'EXPENSE' : 'INCOME',
                rawDescription: (trn.NAME || trn.MEMO || 'Transação importada').trim(),
            })
        }
    }

    return transactions
}
