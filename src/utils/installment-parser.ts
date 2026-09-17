export interface InstallmentInfo {
    cleanDescription: string
    currentInstallment: number
    installments: number
}

// Extrai um padrao de parcela do FINAL da descricao (ex: "Loja X 03/12",
// "Loja X - Parc 3/12", "Loja X 3 de 12") e devolve a descricao sem esse
// sufixo. So detecta se a "parcela atual" for <= "total de parcelas" e ambos
// forem numeros pequenos (1-36) - evita confundir com data (tipo "05/09").
export function extractInstallmentInfo(description: string): InstallmentInfo | null {
    const trimmed = description.trim()

    const patterns = [
        /\s*[-–]?\s*(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\s*$/i,
        /\s*[-–]?\s*(\d{1,2})\s+de\s+(\d{1,2})\s*$/i,
    ]

    for (const pattern of patterns) {
        const match = trimmed.match(pattern)
        if (!match) continue

        const current = Number(match[1])
        const total = Number(match[2])
        if (!current || !total || current > total || total > 36) continue

        const cleanDescription = trimmed.slice(0, match.index).trim()
        if (!cleanDescription) continue

        return { cleanDescription, currentInstallment: current, installments: total }
    }

    return null
}
