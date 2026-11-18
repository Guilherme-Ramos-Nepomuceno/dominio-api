// `map` assíncrono com no máximo `limit` itens rodando ao mesmo tempo, na
// ordem de entrada. Em paralelo total, telas com muitos cartões esgotavam o
// pool de conexões do Prisma; um de cada vez deixava a tela lenta.
export async function mapWithConcurrency<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
    const results = new Array<R>(items.length)
    let next = 0
    const worker = async () => {
        while (next < items.length) {
            const index = next++
            results[index] = await fn(items[index], index)
        }
    }
    await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker))
    return results
}
