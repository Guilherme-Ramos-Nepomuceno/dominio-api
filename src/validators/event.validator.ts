import { z } from 'zod'

// Evento de produto não pode carregar valor monetário nem descrição de
// lançamento — só contagens/flags. Barra pelo nome da chave e limita o tamanho
// de texto (uma descrição inteira não cabe).
const FORBIDDEN_PROPERTY_KEY = /(amount|valor|value|price|preco|total|description|descricao)/i
const MAX_PROPERTIES = 20

const propertyValue = z.union([z.string().max(64), z.number().finite(), z.boolean(), z.null()])

export const trackEventSchema = z.object({
    name: z.string().regex(/^[a-z0-9_]{2,64}$/, 'nome do evento: 2 a 64 caracteres entre a-z, 0-9 e _'),
    properties: z
        .record(z.string().regex(/^[A-Za-z0-9_]{1,64}$/), propertyValue)
        .refine((props) => Object.keys(props).length <= MAX_PROPERTIES, `no máximo ${MAX_PROPERTIES} propriedades`)
        .refine((props) => !Object.keys(props).some((key) => FORBIDDEN_PROPERTY_KEY.test(key)), 'propriedades não podem carregar valores nem descrições')
        .optional(),
})
