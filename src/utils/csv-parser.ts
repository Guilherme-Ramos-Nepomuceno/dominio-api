import { ParsedOfxTransaction } from './ofx-parser'
import { findColumnIndexes, assertColumnsFound, rowToTransaction } from './tabular-statement-parser'

// Extratos brasileiros nao tem um padrao unico de CSV (cada banco exporta do
// seu jeito), entao isso e "melhor esforco": detecta o delimitador, tenta
// reconhecer as colunas de data/descricao/valor pelo nome do cabecalho, e usa
// a mesma convencao de sinal do OFX (negativo = despesa, positivo = receita)
// a menos que exista uma coluna de tipo (C/D) explicita.

// Parser simples de uma linha CSV (suporta campos entre aspas com vírgula/
// ponto-e-vírgula dentro, e aspas escapadas como "").
function splitCsvLine(line: string, delimiter: string): string[] {
    const fields: string[] = []
    let current = ''
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
        const char = line[i]
        if (inQuotes) {
            if (char === '"') {
                if (line[i + 1] === '"') { current += '"'; i++ } else { inQuotes = false }
            } else {
                current += char
            }
        } else if (char === '"') {
            inQuotes = true
        } else if (char === delimiter) {
            fields.push(current)
            current = ''
        } else {
            current += char
        }
    }
    fields.push(current)
    return fields.map((f) => f.trim())
}

function detectDelimiter(headerLine: string): string {
    const commaCount = (headerLine.match(/,/g) || []).length
    const semicolonCount = (headerLine.match(/;/g) || []).length
    return semicolonCount > commaCount ? ';' : ','
}

export function parseCsvTransactions(fileContent: string): ParsedOfxTransaction[] {
    // Remove BOM e normaliza quebras de linha.
    const content = fileContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    const lines = content.split('\n').map((l) => l.trim()).filter((l) => l.length > 0)
    if (lines.length < 2) throw new Error('Arquivo CSV vazio ou sem linhas de dados')

    const delimiter = detectDelimiter(lines[0])
    const headers = splitCsvLine(lines[0], delimiter)
    const indexes = findColumnIndexes(headers)
    assertColumnsFound(indexes, 'CSV')

    const transactions: ParsedOfxTransaction[] = []
    for (let i = 1; i < lines.length; i++) {
        const fields = splitCsvLine(lines[i], delimiter)
        const transaction = rowToTransaction(fields, indexes, i, 'csv')
        if (transaction) transactions.push(transaction)
    }

    return transactions
}
