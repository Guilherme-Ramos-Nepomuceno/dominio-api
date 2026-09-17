import { parseOfxTransactions, ParsedOfxTransaction } from './ofx-parser'
import { parseCsvTransactions } from './csv-parser'
import { parseXlsxTransactions } from './xlsx-parser'
import { parsePdfInvoice } from './bank-invoice-pdf-parsers'

// Detecta o formato pelo conteudo do arquivo (nao confia só na extensão) e
// despacha pro parser certo. XLSX é um binário (ZIP) e PDF também é binário —
// precisam do Buffer cru, nunca convertido pra string antes (corromperia os bytes).
export async function parseStatementFile(fileBuffer: Buffer): Promise<ParsedOfxTransaction[]> {
    // Assinatura ZIP (PK\x03\x04) no início do arquivo = .xlsx
    const isZip = fileBuffer.length >= 4 && fileBuffer[0] === 0x50 && fileBuffer[1] === 0x4b && fileBuffer[2] === 0x03 && fileBuffer[3] === 0x04
    if (isZip) return parseXlsxTransactions(fileBuffer)

    // Assinatura PDF (%PDF) no início do arquivo.
    const isPdf = fileBuffer.length >= 4 && fileBuffer.toString('ascii', 0, 4) === '%PDF'
    if (isPdf) return parsePdfInvoice(fileBuffer)

    const text = fileBuffer.toString('utf-8')
    const head = text.slice(0, 400).toUpperCase()
    const looksLikeOfx = head.includes('OFXHEADER') || head.includes('<OFX>') || head.includes('<OFX ')

    return looksLikeOfx ? parseOfxTransactions(text) : parseCsvTransactions(text)
}
