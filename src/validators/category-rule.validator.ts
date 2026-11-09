import { z } from 'zod'

const amount = z.number().min(0).max(99_999_999).nullable().optional()

const ruleFields = {
    merchantKey: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().min(1).max(500).optional(),
    categoryId: z.string().min(1),
    minAmount: amount,
    maxAmount: amount,
    source: z.enum(['LEARNED', 'MANUAL']).optional(),
}

export const createCategoryRuleSchema = z
    .object(ruleFields)
    .refine((v) => !!v.merchantKey || !!v.description, { message: 'Informe merchantKey ou description' })

export const updateCategoryRuleSchema = z.object({ ...ruleFields, categoryId: ruleFields.categoryId.optional() })

export const pluggyCategoryMapSchema = z.object({
    categoryId: z.string().min(1).nullable(),
})

// null = volta pra lista padrão.
export const genericTermsSchema = z.object({
    terms: z.array(z.string().trim().min(1).max(60)).max(100).nullable(),
})
