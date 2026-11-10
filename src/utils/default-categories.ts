import { REFUND_CATEGORY } from './refund'

// Categorias de quem começa do zero, criadas no cadastro. As despesas caem nos
// 4 grupos do plano pelo nome (ver defaultKindForCategoryName): Essenciais,
// Estilo de vida e Futuro (Desejos não tem categoria — é a lista de desejos).
// Antes eram criadas pelo front na primeira tela que pedia a lista, e o plano
// de uma conta nova podia nascer sem categoria nenhuma nos grupos.
export const DEFAULT_CATEGORIES: Array<{ name: string; type: 'INCOME' | 'EXPENSE'; color: string; icon: string; excludedFromTotals?: boolean; isRefund?: boolean }> = [
    // Receitas
    { name: 'Salário', type: 'INCOME', color: '#4ade80', icon: 'Money' },
    { name: 'Freelance', type: 'INCOME', color: '#34d399', icon: 'Briefcase' },
    { name: 'Transferência', type: 'INCOME', color: '#3b82f6', icon: 'HandArrowDown', excludedFromTotals: true },
    { name: 'Saque', type: 'INCOME', color: '#3b82f6', icon: 'HandCoins' },
    // Dinheiro voltando de uma compra: desconta do gasto da categoria da compra
    // (ver asSpending em utils/expense-classification), não conta como receita.
    { ...REFUND_CATEGORY, isRefund: true },
    // Essenciais
    { name: 'Moradia', type: 'EXPENSE', color: '#ef4444', icon: 'House' },
    { name: 'Mercado', type: 'EXPENSE', color: '#f97316', icon: 'ShoppingCart' },
    { name: 'Transporte', type: 'EXPENSE', color: '#fb923c', icon: 'Car' },
    { name: 'Saúde', type: 'EXPENSE', color: '#f43f5e', icon: 'Stethoscope' },
    { name: 'Contas da casa', type: 'EXPENSE', color: '#eab308', icon: 'Lightbulb' },
    // Estilo de vida
    { name: 'Restaurantes e delivery', type: 'EXPENSE', color: '#f87171', icon: 'ForkKnife' },
    { name: 'Lazer', type: 'EXPENSE', color: '#a78bfa', icon: 'GameController' },
    { name: 'Assinaturas', type: 'EXPENSE', color: '#c084fc', icon: 'Receipt' },
    { name: 'Compras', type: 'EXPENSE', color: '#ec4899', icon: 'ShoppingBag' },
    // Futuro
    { name: 'Investimento', type: 'EXPENSE', color: '#8b5cf6', icon: 'PiggyBank' },
    // Dinheiro mudando de conta: fora dos totais e do plano (mesma categoria
    // de sistema que o front procura por nome em ensureSystemCategory).
    { name: 'Transferência', type: 'EXPENSE', color: '#3b82f6', icon: 'HandArrowUp', excludedFromTotals: true },
]
