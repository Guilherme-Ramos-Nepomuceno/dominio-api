import { Router } from 'express'
import multer from 'multer'
import { container } from '../containers'
import { TOKENS } from '../containers/constants'
import { expressRouteAdapter } from '../adapters/express-route.adapter'
import { expressMiddlewareAdapter } from '../adapters/express-middleware.adapter'
import { expressSseAdapter, SseController } from '../adapters/express-sse.adapter'
import { authRateLimit, demoRateLimit, exportRateLimit, assistantRateLimit, assistantKeyRateLimit } from '../middlewares/rate-limit.middleware'
import { noDemo } from '../middlewares/no-demo.middleware'
import { Controller } from '../presentation/protocols'

const routes = Router()

// Health check sem banco nem login: o monitor externo chama a cada ~10 min
// pra API não dormir no Render free (ver ADR-026). Barato de propósito.
routes.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
})

// Adapters
const route = expressRouteAdapter
const auth = expressMiddlewareAdapter(container.resolve(TOKENS.AuthMiddleware) as any)
// Sempre depois de `auth` — 403 pra quem não está em ADMIN_EMAILS.
const admin = expressMiddlewareAdapter(container.resolve(TOKENS.AdminMiddleware) as any)

// Upload de extrato (OFX) — mantém em memória, não grava em disco; arquivo
// pequeno (texto), então não precisa de limite generoso. O front manda um
// arquivo por requisição com poucos campos (cardId, paymentMethod), então
// files/fields baixos evitam que uma requisição segure memória à toa.
const uploadOfx = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 },
})

// Auth
const registerController = container.resolve(TOKENS.RegisterController) as Controller
const loginController = container.resolve(TOKENS.LoginController) as Controller
const startDemoController = container.resolve(TOKENS.StartDemoController) as Controller

routes.post('/auth/register', authRateLimit, route(registerController))
routes.post('/auth/login', authRateLimit, route(loginController))
// Modo demo (PRD-002, 5.9): conta fictícia por visitante, sem cadastro.
routes.post('/auth/demo', demoRateLimit, route(startDemoController))

// User
const getProfileController = container.resolve(TOKENS.GetProfileController) as Controller
const updateProfileController = container.resolve(TOKENS.UpdateProfileController) as Controller
const deleteAccountController = container.resolve(TOKENS.DeleteAccountController) as Controller
const exportDataController = container.resolve(TOKENS.ExportDataController) as Controller
const acceptTermsController = container.resolve(TOKENS.AcceptTermsController) as Controller
const registerBankDirectInterestController = container.resolve(TOKENS.RegisterBankDirectInterestController) as Controller
const logoutAllController = container.resolve(TOKENS.LogoutAllController) as Controller

routes.get('/users/me', auth, route(getProfileController))
routes.put('/users/me', auth, noDemo, route(updateProfileController))
routes.delete('/users/me', auth, noDemo, route(deleteAccountController))
routes.get('/users/me/export', auth, exportRateLimit, route(exportDataController))
routes.post('/users/me/terms', auth, route(acceptTermsController))
routes.post('/users/me/bank-direct-interest', auth, noDemo, route(registerBankDirectInterestController))
routes.post('/auth/logout-all', auth, route(logoutAllController))

// Card
const listCardsController = container.resolve(TOKENS.ListCardsController) as Controller
const getCardController = container.resolve(TOKENS.GetCardController) as Controller
const createCardController = container.resolve(TOKENS.CreateCardController) as Controller
const updateCardController = container.resolve(TOKENS.UpdateCardController) as Controller
const deleteCardController = container.resolve(TOKENS.DeleteCardController) as Controller
const mergeCardController = container.resolve(TOKENS.MergeCardController) as Controller

routes.get('/cards', auth, route(listCardsController))
routes.get('/cards/:id', auth, route(getCardController))
routes.post('/cards', auth, route(createCardController))
routes.put('/cards/:id', auth, route(updateCardController))
routes.delete('/cards/:id', auth, route(deleteCardController))
routes.post('/cards/:id/merge', auth, route(mergeCardController))

// Invoice (fatura de um cartão específico, num mês específico)
const getInvoiceController = container.resolve(TOKENS.GetInvoiceController) as Controller
const updateInvoiceController = container.resolve(TOKENS.UpdateInvoiceController) as Controller

routes.get('/cards/:cardId/invoices/:year/:month', auth, route(getInvoiceController))
routes.put('/cards/:cardId/invoices/:year/:month', auth, route(updateInvoiceController))

// Category
const listCategoriesController = container.resolve(TOKENS.ListCategoriesController) as Controller
const getCategoryController = container.resolve(TOKENS.GetCategoryController) as Controller
const createCategoryController = container.resolve(TOKENS.CreateCategoryController) as Controller
const updateCategoryController = container.resolve(TOKENS.UpdateCategoryController) as Controller
const deleteCategoryController = container.resolve(TOKENS.DeleteCategoryController) as Controller

routes.get('/categories', auth, route(listCategoriesController))
routes.get('/categories/:id', auth, route(getCategoryController))
routes.post('/categories', auth, route(createCategoryController))
routes.put('/categories/:id', auth, route(updateCategoryController))
// Mesma atualização parcial do PUT (ex: só { groupId }) — alias pro front do plano.
routes.patch('/categories/:id', auth, route(updateCategoryController))
routes.delete('/categories/:id', auth, route(deleteCategoryController))

// Planejamento do mês — grupos de categoria, plano e desejos
const listCategoryGroupsController = container.resolve(TOKENS.ListCategoryGroupsController) as Controller
const updateCategoryGroupController = container.resolve(TOKENS.UpdateCategoryGroupController) as Controller
const getPlanController = container.resolve(TOKENS.GetPlanController) as Controller
const updatePlanController = container.resolve(TOKENS.UpdatePlanController) as Controller
const confirmPlanController = container.resolve(TOKENS.ConfirmPlanController) as Controller
const listWishesController = container.resolve(TOKENS.ListWishesController) as Controller
const createWishController = container.resolve(TOKENS.CreateWishController) as Controller
const updateWishController = container.resolve(TOKENS.UpdateWishController) as Controller
const deleteWishController = container.resolve(TOKENS.DeleteWishController) as Controller
const reorderWishesController = container.resolve(TOKENS.ReorderWishesController) as Controller
const getWishCandidatesController = container.resolve(TOKENS.GetWishCandidatesController) as Controller
const buyWishController = container.resolve(TOKENS.BuyWishController) as Controller
const wishToGoalController = container.resolve(TOKENS.WishToGoalController) as Controller

routes.get('/category-groups', auth, route(listCategoryGroupsController))
routes.put('/category-groups/:id', auth, route(updateCategoryGroupController))

routes.get('/plans/:year/:month', auth, route(getPlanController))
routes.put('/plans/:year/:month', auth, route(updatePlanController))
routes.post('/plans/:year/:month/confirm', auth, route(confirmPlanController))

// Semana e fechamento do mês (Fase 3)
const getWeekController = container.resolve(TOKENS.GetWeekController) as Controller
const getWinsController = container.resolve(TOKENS.GetWinsController) as Controller
const getClosingSummaryController = container.resolve(TOKENS.GetClosingSummaryController) as Controller
const closePlanController = container.resolve(TOKENS.ClosePlanController) as Controller
const saveWeekLeftoverController = container.resolve(TOKENS.SaveWeekLeftoverController) as Controller

routes.get('/plans/:year/:month/week', auth, route(getWeekController))
routes.get('/plans/:year/:month/wins', auth, route(getWinsController))
routes.get('/plans/:year/:month/closing-summary', auth, route(getClosingSummaryController))
routes.post('/plans/:year/:month/close', auth, route(closePlanController))
routes.post('/plans/:year/:month/week/leftover', auth, route(saveWeekLeftoverController))

// Web push — inscrição da pessoa logada (baseUserId) + disparo manual do job
// de notificações (sem login, protegido pelo header x-cron-secret; o job em si
// roda sozinho dentro do processo, ver src/jobs/notifications-scheduler.ts).
const getPushPublicKeyController = container.resolve(TOKENS.GetPushPublicKeyController) as Controller
const subscribePushController = container.resolve(TOKENS.SubscribePushController) as Controller
const unsubscribePushController = container.resolve(TOKENS.UnsubscribePushController) as Controller
const runNotificationsController = container.resolve(TOKENS.RunNotificationsController) as Controller

routes.get('/push/public-key', auth, route(getPushPublicKeyController))
routes.post('/push/subscribe', auth, noDemo, route(subscribePushController))
routes.delete('/push/subscribe', auth, noDemo, route(unsubscribePushController))
routes.post('/internal/notifications/run', route(runNotificationsController))

// /wishes/reorder antes de /wishes/:id (senão "reorder" seria lido como id).
routes.get('/wishes', auth, route(listWishesController))
routes.post('/wishes', auth, route(createWishController))
routes.patch('/wishes/reorder', auth, route(reorderWishesController))
routes.put('/wishes/:id', auth, route(updateWishController))
routes.delete('/wishes/:id', auth, route(deleteWishController))
routes.get('/wishes/:id/candidates', auth, route(getWishCandidatesController))
routes.post('/wishes/:id/buy', auth, route(buyWishController))
routes.post('/wishes/:id/goal', auth, route(wishToGoalController))

// Transaction
const listTransactionsController = container.resolve(TOKENS.ListTransactionsController) as Controller
const getTransactionController = container.resolve(TOKENS.GetTransactionController) as Controller
const createTransactionController = container.resolve(TOKENS.CreateTransactionController) as Controller
const updateTransactionController = container.resolve(TOKENS.UpdateTransactionController) as Controller
const deleteTransactionController = container.resolve(TOKENS.DeleteTransactionController) as Controller
const deleteAllTransactionsController = container.resolve(TOKENS.DeleteAllTransactionsController) as Controller
const markAsPaidController = container.resolve(TOKENS.MarkAsPaidController) as Controller
const cancelTransactionController = container.resolve(TOKENS.CancelTransactionController) as Controller
const cancelRecurrenceController = container.resolve(TOKENS.CancelRecurrenceController) as Controller
const payFullInvoiceController = container.resolve(TOKENS.PayFullInvoiceController) as Controller
const payPartialInvoiceController = container.resolve(TOKENS.PayPartialInvoiceController) as Controller
const getPendingController = container.resolve(TOKENS.GetPendingController) as Controller
const transferController = container.resolve(TOKENS.TransferController) as Controller
const transferToFamilyMemberController = container.resolve(TOKENS.TransferToFamilyMemberController) as Controller
const createTransactionForFamilyMemberController = container.resolve(TOKENS.CreateTransactionForFamilyMemberController) as Controller
const moveTransactionInvoiceController = container.resolve(TOKENS.MoveTransactionInvoiceController) as Controller

// Caixa de entrada (lançamentos sem categoria) — antes de /transactions/:id,
// senão "inbox" seria lido como um id.
const getInboxController = container.resolve(TOKENS.GetInboxController) as Controller
const getInboxCountController = container.resolve(TOKENS.GetInboxCountController) as Controller
const categorizeTransactionsController = container.resolve(TOKENS.CategorizeTransactionsController) as Controller

routes.get('/transactions/inbox', auth, route(getInboxController))
routes.get('/transactions/inbox/count', auth, route(getInboxCountController))
routes.post('/transactions/categorize', auth, route(categorizeTransactionsController))

// Pendência já paga pelo banco ("parece que você já pagou") — antes de /transactions/:id.
const listPendingPaymentMatchesController = container.resolve(TOKENS.ListPendingPaymentMatchesController) as Controller
const settlePendingWithPaymentController = container.resolve(TOKENS.SettlePendingWithPaymentController) as Controller
const dismissPendingPaymentMatchController = container.resolve(TOKENS.DismissPendingPaymentMatchController) as Controller
routes.get('/transactions/pending/payment-matches', auth, route(listPendingPaymentMatchesController))
routes.post('/transactions/:id/settle-with-payment', auth, route(settlePendingWithPaymentController))
routes.post('/transactions/:id/dismiss-payment-match', auth, route(dismissPendingPaymentMatchController))

// Cartão ligado ao banco: lançamento à mão que é a mesma compra que veio do banco.
const listManualBankMatchesController = container.resolve(TOKENS.ListManualBankMatchesController) as Controller
const mergeManualWithBankController = container.resolve(TOKENS.MergeManualWithBankController) as Controller
const dismissManualBankMatchController = container.resolve(TOKENS.DismissManualBankMatchController) as Controller
routes.get('/cards/:id/manual-bank-matches', auth, route(listManualBankMatchesController))
routes.post('/transactions/:id/merge-with-bank', auth, route(mergeManualWithBankController))
routes.post('/transactions/:id/dismiss-bank-match', auth, route(dismissManualBankMatchController))

routes.get('/transactions', auth, route(listTransactionsController))
routes.get('/transactions/:id', auth, route(getTransactionController))
routes.post('/transactions', auth, route(createTransactionController))
routes.put('/transactions/:id', auth, route(updateTransactionController))
routes.delete('/transactions/:id', auth, route(deleteTransactionController))
routes.delete('/transactions', auth, route(deleteAllTransactionsController))
routes.patch('/transactions/:id/paid', auth, route(markAsPaidController))
routes.patch('/transactions/:id/cancel', auth, route(cancelTransactionController))
routes.patch('/transactions/:id/cancel-recurrence', auth, route(cancelRecurrenceController))
routes.post('/transactions/pay-invoice/full', auth, route(payFullInvoiceController))
routes.post('/transactions/pay-invoice/partial', auth, route(payPartialInvoiceController))
routes.get('/transactions/pending/visible', auth, route(getPendingController))
routes.post('/transactions/transfer', auth, route(transferController))
routes.post('/transactions/transfer-to-family-member', auth, route(transferToFamilyMemberController))
routes.post('/transactions/create-for-family-member', auth, route(createTransactionForFamilyMemberController))
routes.patch('/transactions/:id/move-invoice', auth, route(moveTransactionInvoiceController))

// Transaction - Import de extrato (OFX)
const previewImportController = container.resolve(TOKENS.PreviewImportController) as Controller
const confirmImportController = container.resolve(TOKENS.ConfirmImportController) as Controller

routes.post('/transactions/import/preview', auth, noDemo, uploadOfx.single('file'), route(previewImportController))
routes.post('/transactions/import/confirm', auth, noDemo, route(confirmImportController))

// Categorization (sugestão de categoria pro lançamento rápido)
const suggestCategoryController = container.resolve(TOKENS.SuggestCategoryController) as Controller

routes.get('/categorization/suggest', auth, route(suggestCategoryController))

// Regras de categoria ("sempre colocar X em Y") — Fase 4
const listCategoryRulesController = container.resolve(TOKENS.ListCategoryRulesController) as Controller
const listRuleSuggestionsController = container.resolve(TOKENS.ListRuleSuggestionsController) as Controller
const dismissRuleSuggestionController = container.resolve(TOKENS.DismissRuleSuggestionController) as Controller
const getGenericTermsController = container.resolve(TOKENS.GetGenericTermsController) as Controller
const setGenericTermsController = container.resolve(TOKENS.SetGenericTermsController) as Controller
const createCategoryRuleController = container.resolve(TOKENS.CreateCategoryRuleController) as Controller
const updateCategoryRuleController = container.resolve(TOKENS.UpdateCategoryRuleController) as Controller
const deleteCategoryRuleController = container.resolve(TOKENS.DeleteCategoryRuleController) as Controller

routes.get('/category-rules', auth, route(listCategoryRulesController))
// Regras sugeridas pelo histórico (confirmar = POST /category-rules com o merchantKey).
routes.get('/category-rules/suggestions', auth, route(listRuleSuggestionsController))
routes.post('/category-rules/suggestions/dismiss', auth, route(dismissRuleSuggestionController))
// Termos genéricos da conta (pix, ted, recebido...): não juntam lançamentos nem viram regra.
routes.get('/category-rules/generic-terms', auth, route(getGenericTermsController))
routes.put('/category-rules/generic-terms', auth, route(setGenericTermsController))
routes.post('/category-rules', auth, route(createCategoryRuleController))
routes.put('/category-rules/:id', auth, route(updateCategoryRuleController))
routes.delete('/category-rules/:id', auth, route(deleteCategoryRuleController))

// Eventos de produto + painel de admin
const trackEventController = container.resolve(TOKENS.TrackEventController) as Controller
const getAdminMeController = container.resolve(TOKENS.GetAdminMeController) as Controller
const getAdminMetricsController = container.resolve(TOKENS.GetAdminMetricsController) as Controller
const getAdminOverviewController = container.resolve(TOKENS.GetAdminOverviewController) as Controller
const listAdminEventsController = container.resolve(TOKENS.ListAdminEventsController) as Controller

routes.post('/events', auth, route(trackEventController))
routes.get('/admin/me', auth, route(getAdminMeController))
routes.get('/admin/metrics', auth, admin, route(getAdminMetricsController))
routes.get('/admin/overview', auth, admin, route(getAdminOverviewController))
routes.get('/admin/events', auth, admin, route(listAdminEventsController))

// Goal
const listGoalsController = container.resolve(TOKENS.ListGoalsController) as Controller
const getGoalController = container.resolve(TOKENS.GetGoalController) as Controller
const createGoalController = container.resolve(TOKENS.CreateGoalController) as Controller
const updateGoalController = container.resolve(TOKENS.UpdateGoalController) as Controller
const deleteGoalController = container.resolve(TOKENS.DeleteGoalController) as Controller
const allocateGoalFundsController = container.resolve(TOKENS.AllocateGoalFundsController) as Controller
const removeGoalAllocationController = container.resolve(TOKENS.RemoveGoalAllocationController) as Controller

routes.get('/goals', auth, route(listGoalsController))
routes.get('/goals/:id', auth, route(getGoalController))
routes.post('/goals', auth, route(createGoalController))
routes.put('/goals/:id', auth, route(updateGoalController))
routes.delete('/goals/:id', auth, route(deleteGoalController))
// Reserva separada para o objetivo (ver ADR-031). Valor 0 tira a separação.
routes.put('/goals/:id/allocations/:savingsGoalId', auth, route(allocateGoalFundsController))
routes.delete('/goals/:id/allocations/:savingsGoalId', auth, route(removeGoalAllocationController))

// Savings
const listSavingsController = container.resolve(TOKENS.ListSavingsController) as Controller
const getSavingsController = container.resolve(TOKENS.GetSavingsController) as Controller
const createSavingsController = container.resolve(TOKENS.CreateSavingsController) as Controller
const updateSavingsController = container.resolve(TOKENS.UpdateSavingsController) as Controller
const deleteSavingsController = container.resolve(TOKENS.DeleteSavingsController) as Controller
const listSavingsAdjustmentsController = container.resolve(TOKENS.ListSavingsAdjustmentsController) as Controller
const dismissSavingsAdjustmentController = container.resolve(TOKENS.DismissSavingsAdjustmentController) as Controller
const addSavingsSourceController = container.resolve(TOKENS.AddSavingsSourceController) as Controller
const updateSavingsSourceController = container.resolve(TOKENS.UpdateSavingsSourceController) as Controller
const deleteSavingsSourceController = container.resolve(TOKENS.DeleteSavingsSourceController) as Controller

routes.get('/savings', auth, route(listSavingsController))
// Antes de '/savings/:id', senão "adjustments" seria lido como um id.
routes.get('/savings/adjustments', auth, route(listSavingsAdjustmentsController))
routes.post('/savings/adjustments/:id/dismiss', auth, route(dismissSavingsAdjustmentController))
routes.post('/savings/sources', auth, route(addSavingsSourceController))
routes.put('/savings/sources/:id', auth, route(updateSavingsSourceController))
routes.delete('/savings/sources/:id', auth, route(deleteSavingsSourceController))
routes.get('/savings/:id', auth, route(getSavingsController))
routes.post('/savings', auth, route(createSavingsController))
routes.put('/savings/:id', auth, route(updateSavingsController))
routes.delete('/savings/:id', auth, route(deleteSavingsController))

// Settings
const getSettingController = container.resolve(TOKENS.GetSettingController) as Controller
const upsertSettingController = container.resolve(TOKENS.UpsertSettingController) as Controller
const getGuideController = container.resolve(TOKENS.GetGuideController) as Controller
const updateGuideController = container.resolve(TOKENS.UpdateGuideController) as Controller

routes.get('/settings', auth, route(getSettingController))
routes.put('/settings', auth, route(upsertSettingController))
// Guiado (dicas nas telas reais): progresso da pessoa que fez login.
routes.get('/guide', auth, route(getGuideController))
routes.patch('/guide', auth, route(updateGuideController))

// Stats
const getMonthDataController = container.resolve(TOKENS.GetMonthDataController) as Controller
const getTotalBalanceController = container.resolve(TOKENS.GetTotalBalanceController) as Controller
const getCardInvoicesController = container.resolve(TOKENS.GetCardInvoicesController) as Controller
const getCategoryBreakdownController = container.resolve(TOKENS.GetCategoryBreakdownController) as Controller
const getCategoryAlertsController = container.resolve(TOKENS.GetCategoryAlertsController) as Controller

routes.get('/stats/month-data/:year/:month', auth, route(getMonthDataController))
routes.get('/stats/total-balance/:year/:month', auth, route(getTotalBalanceController))
routes.get('/stats/card-invoices/:year/:month', auth, route(getCardInvoicesController))
routes.get('/stats/category-breakdown/:year/:month', auth, route(getCategoryBreakdownController))
routes.get('/stats/category-alerts/:year/:month', auth, route(getCategoryAlertsController))

// Family
const listFamilyController = container.resolve(TOKENS.ListFamilyController) as Controller
const updateFamilySettingsController = container.resolve(TOKENS.UpdateFamilySettingsController) as Controller
const listCoupleSettlementsController = container.resolve(TOKENS.ListCoupleSettlementsController) as Controller
const createCoupleSettlementController = container.resolve(TOKENS.CreateCoupleSettlementController) as Controller
const createInviteController = container.resolve(TOKENS.CreateInviteController) as Controller
const acceptInviteController = container.resolve(TOKENS.AcceptInviteController) as Controller
const createCoupleAccountController = container.resolve(TOKENS.CreateCoupleAccountController) as Controller
const leaveFamilyController = container.resolve(TOKENS.LeaveFamilyController) as Controller
const getFamilyMemberTransactionsController = container.resolve(TOKENS.GetFamilyMemberTransactionsController) as Controller
const getFamilyMemberCardsController = container.resolve(TOKENS.GetFamilyMemberCardsController) as Controller
const getFamilyMemberCategoriesController = container.resolve(TOKENS.GetFamilyMemberCategoriesController) as Controller
const getFamilyMemberGoalsController = container.resolve(TOKENS.GetFamilyMemberGoalsController) as Controller
const getFamilyMemberSavingsController = container.resolve(TOKENS.GetFamilyMemberSavingsController) as Controller
const getFamilyMemberMonthDataController = container.resolve(TOKENS.GetFamilyMemberMonthDataController) as Controller
const getFamilyMemberTotalBalanceController = container.resolve(TOKENS.GetFamilyMemberTotalBalanceController) as Controller
const getFamilyMemberCardInvoicesController = container.resolve(TOKENS.GetFamilyMemberCardInvoicesController) as Controller
const getFamilyMemberCategoryBreakdownController = container.resolve(TOKENS.GetFamilyMemberCategoryBreakdownController) as Controller
const getFamilyMemberCategoryAlertsController = container.resolve(TOKENS.GetFamilyMemberCategoryAlertsController) as Controller

routes.get('/family', auth, route(listFamilyController))
routes.put('/family/settings', auth, route(updateFamilySettingsController))
routes.get('/family/settlements/:month', auth, route(listCoupleSettlementsController))
routes.post('/family/settlements', auth, route(createCoupleSettlementController))
routes.post('/family/invites', auth, noDemo, route(createInviteController))
routes.post('/family/invites/:token/accept', auth, noDemo, route(acceptInviteController))
routes.post('/family/couple-account', auth, noDemo, route(createCoupleAccountController))
routes.post('/family/leave', auth, noDemo, route(leaveFamilyController))

// Family - somente leitura dos dados de um membro (parceiro)
routes.get('/family/members/:userId/transactions', auth, route(getFamilyMemberTransactionsController))
routes.get('/family/members/:userId/cards', auth, route(getFamilyMemberCardsController))
routes.get('/family/members/:userId/categories', auth, route(getFamilyMemberCategoriesController))
routes.get('/family/members/:userId/goals', auth, route(getFamilyMemberGoalsController))
routes.get('/family/members/:userId/savings', auth, route(getFamilyMemberSavingsController))
routes.get('/family/members/:userId/stats/month-data/:year/:month', auth, route(getFamilyMemberMonthDataController))
routes.get('/family/members/:userId/stats/total-balance/:year/:month', auth, route(getFamilyMemberTotalBalanceController))
routes.get('/family/members/:userId/stats/card-invoices/:year/:month', auth, route(getFamilyMemberCardInvoicesController))
routes.get('/family/members/:userId/stats/category-breakdown/:year/:month', auth, route(getFamilyMemberCategoryBreakdownController))
routes.get('/family/members/:userId/stats/category-alerts/:year/:month', auth, route(getFamilyMemberCategoryAlertsController))

// Pluggy (open finance) — caminho gratuito de uso pessoal ("Meu Pluggy"),
// credencial por usuário (não global). Ver prisma/schema.prisma e
// src/services/pluggy.service.ts.
const getPluggyConnectionController = container.resolve(TOKENS.GetPluggyConnectionController) as Controller
const saveCredentialsController = container.resolve(TOKENS.SaveCredentialsController) as Controller
const addPluggyItemController = container.resolve(TOKENS.AddPluggyItemController) as Controller
const updatePluggyItemController = container.resolve(TOKENS.UpdatePluggyItemController) as Controller
const listPluggyAccountsController = container.resolve(TOKENS.ListPluggyAccountsController) as Controller
const mapPluggyAccountController = container.resolve(TOKENS.MapPluggyAccountController) as Controller
const syncPluggyController = container.resolve(TOKENS.SyncPluggyController) as Controller
const listPluggyPendingController = container.resolve(TOKENS.ListPluggyPendingController) as Controller
const updatePluggyPendingController = container.resolve(TOKENS.UpdatePluggyPendingController) as Controller
const confirmPluggyPendingController = container.resolve(TOKENS.ConfirmPluggyPendingController) as Controller
const getPluggyPendingCountController = container.resolve(TOKENS.GetPluggyPendingCountController) as Controller
const createPluggyConnectTokenController = container.resolve(TOKENS.CreatePluggyConnectTokenController) as Controller
const pluggyWebhookController = container.resolve(TOKENS.PluggyWebhookController) as Controller
const removePluggyItemController = container.resolve(TOKENS.RemovePluggyItemController) as Controller
const listPluggyInvestmentsController = container.resolve(TOKENS.ListPluggyInvestmentsController) as Controller
const linkPluggyInvestmentController = container.resolve(TOKENS.LinkPluggyInvestmentController) as Controller
const setInvestmentAllocationsController = container.resolve(TOKENS.SetInvestmentAllocationsController) as Controller

routes.get('/pluggy/connection', auth, route(getPluggyConnectionController))
routes.post('/pluggy/connection', auth, noDemo, route(saveCredentialsController))
routes.post('/pluggy/connect-token', auth, noDemo, route(createPluggyConnectTokenController))
// Chamado pela Pluggy (sem login) — autenticado pelo segredo no header; ver PluggyWebhookController.
routes.post('/webhooks/pluggy/:connectionId', route(pluggyWebhookController))
routes.post('/pluggy/items', auth, noDemo, route(addPluggyItemController))
routes.patch('/pluggy/items/:itemId', auth, noDemo, route(updatePluggyItemController))
routes.delete('/pluggy/items/:itemId', auth, noDemo, route(removePluggyItemController))
routes.get('/pluggy/investments', auth, route(listPluggyInvestmentsController))
routes.patch('/pluggy/investments/:id', auth, noDemo, route(linkPluggyInvestmentController))
routes.put('/pluggy/investments/:id/allocations', auth, noDemo, route(setInvestmentAllocationsController))
routes.get('/pluggy/items/:itemId/accounts', auth, route(listPluggyAccountsController))
routes.post('/pluggy/items/:itemId/accounts/map', auth, noDemo, route(mapPluggyAccountController))
routes.post('/pluggy/sync', auth, noDemo, route(syncPluggyController))
routes.get('/pluggy/pending', auth, route(listPluggyPendingController))
routes.get('/pluggy/pending/count', auth, route(getPluggyPendingCountController))
routes.patch('/pluggy/pending/:id', auth, noDemo, route(updatePluggyPendingController))
routes.post('/pluggy/pending/confirm', auth, noDemo, route(confirmPluggyPendingController))

// Mapa "categoria da Pluggy → categoria da conta" (aprendido + padrão por nome)
const getPluggyCategoryMapController = container.resolve(TOKENS.GetPluggyCategoryMapController) as Controller
const setPluggyCategoryMapController = container.resolve(TOKENS.SetPluggyCategoryMapController) as Controller

routes.get('/pluggy/category-map', auth, route(getPluggyCategoryMapController))
routes.put('/pluggy/category-map/:pluggyCategory', auth, noDemo, route(setPluggyCategoryMapController))

// Assistente com IA (chave da própria pessoa). A chave é de quem fez login; as
// conversas e propostas são da conta ativa. Fora do demo: precisa de chave real.
const getAssistantStatusController = container.resolve(TOKENS.GetAssistantStatusController) as Controller
const listAssistantModelsController = container.resolve(TOKENS.ListAssistantModelsController) as Controller
const saveAssistantConnectionController = container.resolve(TOKENS.SaveAssistantConnectionController) as Controller
const deleteAssistantConnectionController = container.resolve(TOKENS.DeleteAssistantConnectionController) as Controller
const listAssistantConversationsController = container.resolve(TOKENS.ListAssistantConversationsController) as Controller
const getAssistantConversationController = container.resolve(TOKENS.GetAssistantConversationController) as Controller
const deleteAssistantConversationController = container.resolve(TOKENS.DeleteAssistantConversationController) as Controller
const assistantChatController = container.resolve(TOKENS.AssistantChatController) as SseController
const confirmAssistantActionController = container.resolve(TOKENS.ConfirmAssistantActionController) as Controller
const rejectAssistantActionController = container.resolve(TOKENS.RejectAssistantActionController) as Controller

routes.get('/assistant/connection', auth, route(getAssistantStatusController))
routes.post('/assistant/models', auth, noDemo, assistantKeyRateLimit, route(listAssistantModelsController))
routes.put('/assistant/connection', auth, noDemo, assistantKeyRateLimit, route(saveAssistantConnectionController))
routes.delete('/assistant/connection', auth, route(deleteAssistantConnectionController))
routes.get('/assistant/conversations', auth, route(listAssistantConversationsController))
routes.get('/assistant/conversations/:id', auth, route(getAssistantConversationController))
routes.delete('/assistant/conversations/:id', auth, route(deleteAssistantConversationController))
routes.post('/assistant/chat', auth, noDemo, assistantRateLimit, expressSseAdapter(assistantChatController))
routes.post('/assistant/actions/:id/confirm', auth, noDemo, route(confirmAssistantActionController))
routes.post('/assistant/actions/:id/reject', auth, route(rejectAssistantActionController))

// Conectar outras IAs (MCP): acessos ativos, token pessoal e a tela de
// aprovação do OAuth. O servidor MCP e os endpoints OAuth em si ficam em
// src/mcp/router.ts.
const getMcpAccessController = container.resolve(TOKENS.GetMcpAccessController) as Controller
const createMcpTokenController = container.resolve(TOKENS.CreateMcpTokenController) as Controller
const revokeMcpTokenController = container.resolve(TOKENS.RevokeMcpTokenController) as Controller
const getMcpAuthRequestController = container.resolve(TOKENS.GetMcpAuthRequestController) as Controller
const approveMcpAuthRequestController = container.resolve(TOKENS.ApproveMcpAuthRequestController) as Controller
const denyMcpAuthRequestController = container.resolve(TOKENS.DenyMcpAuthRequestController) as Controller

routes.get('/mcp-access', auth, route(getMcpAccessController))
routes.post('/mcp-access/tokens', auth, noDemo, route(createMcpTokenController))
routes.delete('/mcp-access/tokens/:id', auth, route(revokeMcpTokenController))
routes.get('/mcp-access/requests/:id', auth, route(getMcpAuthRequestController))
routes.post('/mcp-access/requests/:id/approve', auth, noDemo, route(approveMcpAuthRequestController))
routes.post('/mcp-access/requests/:id/deny', auth, route(denyMcpAuthRequestController))

export { routes }
