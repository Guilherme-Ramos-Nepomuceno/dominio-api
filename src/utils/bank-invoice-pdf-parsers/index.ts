import { ParsedOfxTransaction } from '../ofx-parser'
import { extractPdfLines, linesToText, PdfLine } from '../pdf-text-extractor'
import { isBbFatura, parseBbFatura } from './bb'
import { isBbConta, parseBbConta } from './bb-conta'
import { isInterFatura, parseInterFatura } from './inter'
import { isInterConta, parseInterConta } from './inter-conta'
import { isNubankFatura, parseNubankFatura } from './nubank'
import { isNubankConta, parseNubankConta } from './nubank-conta'
import { isSantanderFatura, parseSantanderFatura } from './santander'
import { isSantanderConta, parseSantanderConta } from './santander-conta'
import { isItauConta, parseItauConta } from './itau'

type BankParser = { detect: (fullText: string) => boolean; parse: (lines: PdfLine[]) => ParsedOfxTransaction[]; name: string }

// Detectores de extrato de conta vêm antes dos de fatura de propósito: são
// mais específicos, então mesmo se um texto por acaso batesse com os dois
// (ex: marca d'água do banco), o extrato de conta ganha a prioridade certa.
const PARSERS: BankParser[] = [
    { name: 'extrato de conta do Banco do Brasil', detect: isBbConta, parse: parseBbConta },
    { name: 'extrato de conta do Inter', detect: isInterConta, parse: parseInterConta },
    { name: 'extrato de conta do Nubank', detect: isNubankConta, parse: parseNubankConta },
    { name: 'extrato de conta do Santander', detect: isSantanderConta, parse: parseSantanderConta },
    { name: 'extrato de conta do Itaú', detect: isItauConta, parse: parseItauConta },
    { name: 'fatura do Banco do Brasil', detect: isBbFatura, parse: parseBbFatura },
    { name: 'fatura do Inter', detect: isInterFatura, parse: parseInterFatura },
    { name: 'fatura do Nubank', detect: isNubankFatura, parse: parseNubankFatura },
    { name: 'fatura do Santander', detect: isSantanderFatura, parse: parseSantanderFatura },
]

const SUPPORTED_LIST = 'fatura de cartão do Banco do Brasil, Inter, Nubank e Santander, e extrato de conta do Banco do Brasil, Inter, Nubank, Santander e Itaú'

export async function parsePdfInvoice(buffer: Buffer): Promise<ParsedOfxTransaction[]> {
    const lines = await extractPdfLines(buffer)
    const fullText = linesToText(lines)

    const parser = PARSERS.find((p) => p.detect(fullText))
    if (!parser) {
        // Banco/produto que ainda não reconhecemos (ex: fatura do Itaú, que
        // ainda não tem amostra pra construir o parser) — mensagem honesta,
        // não confunde com "layout mudou".
        throw new Error(`Não reconhecemos esse PDF. Hoje o import por PDF cobre: ${SUPPORTED_LIST}. Pra outros casos, use OFX, CSV ou Excel.`)
    }

    const transactions = parser.parse(lines)
    if (transactions.length === 0) {
        // O banco foi identificado, mas nenhuma linha bateu com o formato que
        // conhecemos — o banco provavelmente mudou o layout do PDF.
        throw new Error(`Reconhecemos que é uma ${parser.name}, mas o layout do PDF mudou e não conseguimos processar esse arquivo agora. Já estamos cientes e vamos atualizar em breve — por enquanto, tente OFX, CSV ou Excel.`)
    }

    return transactions
}
