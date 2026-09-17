import { read, utils } from '@e965/xlsx'
import { ParsedOfxTransaction } from './ofx-parser'
import { findColumnIndexes, assertColumnsFound, rowToTransaction } from './tabular-statement-parser'

// Le a primeira planilha do arquivo .xlsx (ex: gerado por um conversor de
// PDF de fatura pra Excel) e aplica a mesma deteccao de colunas usada no CSV.
export function parseXlsxTransactions(fileBuffer: Buffer): ParsedOfxTransaction[] {
    const workbook = read(fileBuffer, { type: 'buffer', cellDates: true })
    const sheetName = workbook.SheetNames[0]
    if (!sheetName) throw new Error('Arquivo Excel não tem nenhuma planilha')

    const sheet = workbook.Sheets[sheetName]
    const rows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: undefined })
    const dataRows = rows.filter((row) => Array.isArray(row) && row.length > 0)
    if (dataRows.length < 2) throw new Error('Planilha vazia ou sem linhas de dados')

    const headers = (dataRows[0] as unknown[]).map((h) => String(h ?? ''))
    const indexes = findColumnIndexes(headers)
    assertColumnsFound(indexes, 'Excel')

    const transactions: ParsedOfxTransaction[] = []
    for (let i = 1; i < dataRows.length; i++) {
        const transaction = rowToTransaction(dataRows[i] as unknown[], indexes, i, 'xlsx')
        if (transaction) transactions.push(transaction)
    }

    return transactions
}
