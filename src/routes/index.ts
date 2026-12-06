import { Router } from 'express'
import multer from 'multer'
import { container } from '../containers'
import { TOKENS } from '../containers/constants'
import { expressRouteAdapter } from '../adapters/express-route.adapter'
import { expressMiddlewareAdapter, Middleware } from '../adapters/express-middleware.adapter'
import { expressSseAdapter, SseController } from '../adapters/express-sse.adapter'
import { authRateLimit, demoRateLimit, exportRateLimit, assistantRateLimit, assistantKeyRateLimit, passwordConfirmRateLimit } from '../middlewares/rate-limit.middleware'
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
const auth = expressMiddlewareAdapter(container.resolve<Middleware>(TOKENS.AuthMiddleware))
// Sempre depois de `auth` — 403 pra quem não está em ADMIN_EMAILS.
const admin = expressMiddlewareAdapter(container.resolve<Middleware>(TOKENS.AdminMiddleware))

// Upload de extrato (OFX) — mantém em memória, não grava em disco; arquivo
// pequeno (texto), então não precisa de limite generoso. O front manda um
// arquivo por requisição com poucos campos (cardId, paymentMethod), então
// files/fields baixos evitam que uma requisição segure memória à toa.
const uploadOfx = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 },
})

// Auth
const registerController = container.resolve<Controller>(TOKENS.RegisterController)
const loginController = container.resolve<Controller>(TOKENS.LoginController)
const startDemoController = container.resolve<Controller>(TOKENS.StartDemoController)

routes.post('/auth/register', authRateLimit, route(registerController))
routes.post('/auth/login', authRateLimit, route(loginController))
// Modo demo (PRD-002, 5.9): conta fictícia por visitante, sem cadastro.
routes.post('/auth/demo', demoRateLimit, route(startDemoController))

// User
const getProfileController = container.resolve<Controller>(TOKENS.GetProfileController)
const updateProfileController = container.resolve<Controller>(TOKENS.UpdateProfileController)
const deleteAccountController = container.resolve<Controller>(TOKENS.DeleteAccountController)
const exportDataController = container.resolve<Controller>(TOKENS.ExportDataController)
const acceptTermsController = container.resolve<Controller>(TOKENS.AcceptTermsController)
const registerBankDirectInterestController = container.resolve<Controller>(TOKENS.RegisterBankDirectInterestController)
const logoutAllController = container.resolve<Controller>(TOKENS.LogoutAllController)

routes.get('/users/me', auth, route(getProfileController))
routes.put('/users/me', auth, noDemo, passwordConfirmRateLimit, route(updateProfileController))
routes.delete('/users/me', auth, noDemo, passwordConfirmRateLimit, route(deleteAccountController))
routes.get('/users/me/export', auth, exportRateLimit, route(exportDataController))
routes.post('/users/me/terms', auth, route(acceptTermsController))
routes.post('/users/me/bank-direct-interest', auth, noDemo, route(registerBankDirectInterestController))
routes.post('/auth/logout-all', auth, route(logoutAllController))

// Card
const listCardsController = container.resolve<Controller>(TOKENS.ListCardsController)
const getCardController = container.resolve<Controller>(TOKENS.GetCardController)
const createCardController = container.resolve<Controller>(TOKENS.CreateCardController)
const updateCardController = container.resolve<Controller>(TOKENS.UpdateCardController)
const deleteCardController = container.resolve<Controller>(TOKENS.DeleteCardController)
const mergeCardController = container.resolve<Controller>(TOKENS.MergeCardController)

routes.get('/cards', auth, route(listCardsController))
routes.get('/cards/:id', auth, route(getCardController))
routes.post('/cards', auth, route(createCardController))
routes.put('/cards/:id', auth, route(updateCardController))
routes.delete('/cards/:id', auth, route(deleteCardController))
routes.post('/cards/:id/merge', auth, route(mergeCardController))

// Invoice (fatura de um cartão específico, num mês específico)
const getInvoiceController = container.resolve<Controller>(TOKENS.GetInvoiceController)
const updateInvoiceController = container.resolve<Controller>(TOKENS.UpdateInvoiceController)

routes.get('/cards/:cardId/invoices/:year/:month', auth, route(getInvoiceController))
routes.put('/cards/:cardId/invoices/:year/:month', auth, route(updateInvoiceController))

// Category
const listCategoriesController = container.resolve<Controller>(TOKENS.ListCategoriesController)
const getCategoryController = container.resolve<Controller>(TOKENS.GetCategoryController)
const createCategoryController = container.resolve<Controller>(TOKENS.CreateCategoryController)
const updateCategoryController = container.resolve<Controller>(TOKENS.UpdateCategoryController)
const deleteCategoryController = container.resolve<Controller>(TOKENS.DeleteCategoryController)

routes.get('/categories', auth, route(listCategoriesController))
routes.get('/categories/:id', auth, route(getCategoryController))
routes.post('/categories', auth, route(createCategoryController))
routes.put('/categories/:id', auth, route(updateCategoryController))
// Mesma atualização parcial do PUT (ex: só { groupId }) — alias pro front do plano.
routes.patch('/categories/:id', auth, route(updateCategoryController))
routes.delete('/categories/:id', auth, route(deleteCategoryController))

// Planejamento do mês — grupos de categoria, plano e desejos
const listCategoryGroupsController = container.resolve<Controller>(TOKENS.ListCategoryGroupsController)
const updateCategoryGroupController = container.resolve<Controller>(TOKENS.UpdateCategoryGroupController)
const getPlanController = container.resolve<Controller>(TOKENS.GetPlanController)
const updatePlanController = container.resolve<Controller>(TOKENS.UpdatePlanController)
const confirmPlanController = container.resolve<Controller>(TOKENS.ConfirmPlanController)
const listWishesController = container.resolve<Controller>(TOKENS.ListWishesController)
const createWishController = container.resolve<Controller>(TOKENS.CreateWishController)
const updateWishController = container.resolve<Controller>(TOKENS.UpdateWishController)
const deleteWishController = container.resolve<Controller>(TOKENS.DeleteWishController)
const reorderWishesController = container.resolve<Controller>(TOKENS.ReorderWishesController)
const getWishCandidatesController = container.resolve<Controller>(TOKENS.GetWishCandidatesController)
const buyWishController = container.resolve<Controller>(TOKENS.BuyWishController)
const wishToGoalController = container.resolve<Controller>(TOKENS.WishToGoalController)

routes.get('/category-groups', auth, route(listCategoryGroupsController))
routes.put('/category-groups/:id', auth, route(updateCategoryGroupController))

routes.get('/plans/:year/:month', auth, route(getPlanController))
routes.put('/plans/:year/:month', auth, route(updatePlanController))
routes.post('/plans/:year/:month/confirm', auth, route(confirmPlanController))

// Semana e fechamento do mês (Fase 3)
const getWeekController = container.resolve<Controller>(TOKENS.GetWeekController)
const getWinsController = container.resolve<Controller>(TOKENS.GetWinsController)
const getClosingSummaryController = container.resolve<Controller>(TOKENS.GetClosingSummaryController)
const closePlanController = container.resolve<Controller>(TOKENS.ClosePlanController)
const saveWeekLeftoverController = container.resolve<Controller>(TOKENS.SaveWeekLeftoverController)

routes.get('/plans/:year/:month/week', auth, route(getWeekController))
routes.get('/plans/:year/:month/wins', auth, route(getWinsController))
routes.get('/plans/:year/:month/closing-summary', auth, route(getClosingSummaryController))
routes.post('/plans/:year/:month/close', auth, route(closePlanController))
routes.post('/plans/:year/:month/week/leftover', auth, route(saveWeekLeftoverController))

// Web push — inscrição da pessoa logada (baseUserId) + disparo manual do job
// de notificações (sem login, protegido pelo header x-cron-secret; o job em si
// roda sozinho dentro do processo, ver src/jobs/notifications-scheduler.ts).
const getPushPublicKeyController = container.resolve<Controller>(TOKENS.GetPushPublicKeyController)
const subscribePushController = container.resolve<Controller>(TOKENS.SubscribePushController)
const unsubscribePushController = container.resolve<Controller>(TOKENS.UnsubscribePushController)
const runNotificationsController = container.resolve<Controller>(TOKENS.RunNotificationsController)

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
const listTransactionsController = container.resolve<Controller>(TOKENS.ListTransactionsController)
const getTransactionController = container.resolve<Controller>(TOKENS.GetTransactionController)
const createTransactionController = container.resolve<Controller>(TOKENS.CreateTransactionController)
const updateTransactionController = container.resolve<Controller>(TOKENS.UpdateTransactionController)
const deleteTransactionController = container.resolve<Controller>(TOKENS.DeleteTransactionController)
const deleteAllTransactionsController = container.resolve<Controller>(TOKENS.DeleteAllTransactionsController)
const markAsPaidController = container.resolve<Controller>(TOKENS.MarkAsPaidController)
const cancelTransactionController = container.resolve<Controller>(TOKENS.CancelTransactionController)
const cancelRecurrenceController = container.resolve<Controller>(TOKENS.CancelRecurrenceController)
const payFullInvoiceController = container.resolve<Controller>(TOKENS.PayFullInvoiceController)
const payPartialInvoiceController = container.resolve<Controller>(TOKENS.PayPartialInvoiceController)
const getPendingController = container.resolve<Controller>(TOKENS.GetPendingController)
const transferController = container.resolve<Controller>(TOKENS.TransferController)
const transferToFamilyMemberController = container.resolve<Controller>(TOKENS.TransferToFamilyMemberController)
const createTransactionForFamilyMemberController = container.resolve<Controller>(TOKENS.CreateTransactionForFamilyMemberController)
const moveTransactionInvoiceController = container.resolve<Controller>(TOKENS.MoveTransactionInvoiceController)

// Caixa de entrada (lançamentos sem categoria) — antes de /transactions/:id,
// senão "inbox" seria lido como um id.
const getInboxController = container.resolve<Controller>(TOKENS.GetInboxController)
const getInboxCountController = container.resolve<Controller>(TOKENS.GetInboxCountController)
const categorizeTransactionsController = container.resolve<Controller>(TOKENS.CategorizeTransactionsController)

routes.get('/transactions/inbox', auth, route(getInboxController))
routes.get('/transactions/inbox/count', auth, route(getInboxCountController))
routes.post('/transactions/categorize', auth, route(categorizeTransactionsController))

// Pendência já paga pelo banco ("parece que você já pagou") — antes de /transactions/:id.
const listPendingPaymentMatchesController = container.resolve<Controller>(TOKENS.ListPendingPaymentMatchesController)
const settlePendingWithPaymentController = container.resolve<Controller>(TOKENS.SettlePendingWithPaymentController)
const dismissPendingPaymentMatchController = container.resolve<Controller>(TOKENS.DismissPendingPaymentMatchController)
routes.get('/transactions/pending/payment-matches', auth, route(listPendingPaymentMatchesController))
routes.post('/transactions/:id/settle-with-payment', auth, route(settlePendingWithPaymentController))
routes.post('/transactions/:id/dismiss-payment-match', auth, route(dismissPendingPaymentMatchController))

// Cartão ligado ao banco: lançamento à mão que é a mesma compra que veio do banco.
const listManualBankMatchesController = container.resolve<Controller>(TOKENS.ListManualBankMatchesController)
const mergeManualWithBankController = container.resolve<Controller>(TOKENS.MergeManualWithBankController)
const dismissManualBankMatchController = container.resolve<Controller>(TOKENS.DismissManualBankMatchController)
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
const previewImportController = container.resolve<Controller>(TOKENS.PreviewImportController)
const confirmImportController = container.resolve<Controller>(TOKENS.ConfirmImportController)

routes.post('/transactions/import/preview', auth, noDemo, uploadOfx.single('file'), route(previewImportController))
routes.post('/transactions/import/confirm', auth, noDemo, route(confirmImportController))

// Categorization (sugestão de categoria pro lançamento rápido)
const suggestCategoryController = container.resolve<Controller>(TOKENS.SuggestCategoryController)

routes.get('/categorization/suggest', auth, route(suggestCategoryController))

// Regras de categoria ("sempre colocar X em Y") — Fase 4
const listCategoryRulesController = container.resolve<Controller>(TOKENS.ListCategoryRulesController)
const listRuleSuggestionsController = container.resolve<Controller>(TOKENS.ListRuleSuggestionsController)
const dismissRuleSuggestionController = container.resolve<Controller>(TOKENS.DismissRuleSuggestionController)
const getGenericTermsController = container.resolve<Controller>(TOKENS.GetGenericTermsController)
const setGenericTermsController = container.resolve<Controller>(TOKENS.SetGenericTermsController)
const createCategoryRuleController = container.resolve<Controller>(TOKENS.CreateCategoryRuleController)
const updateCategoryRuleController = container.resolve<Controller>(TOKENS.UpdateCategoryRuleController)
const deleteCategoryRuleController = container.resolve<Controller>(TOKENS.DeleteCategoryRuleController)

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
const trackEventController = container.resolve<Controller>(TOKENS.TrackEventController)
const getAdminMeController = container.resolve<Controller>(TOKENS.GetAdminMeController)
const getAdminMetricsController = container.resolve<Controller>(TOKENS.GetAdminMetricsController)
const getAdminOverviewController = container.resolve<Controller>(TOKENS.GetAdminOverviewController)
const listAdminEventsController = container.resolve<Controller>(TOKENS.ListAdminEventsController)

routes.post('/events', auth, route(trackEventController))
routes.get('/admin/me', auth, route(getAdminMeController))
routes.get('/admin/metrics', auth, admin, route(getAdminMetricsController))
routes.get('/admin/overview', auth, admin, route(getAdminOverviewController))
routes.get('/admin/events', auth, admin, route(listAdminEventsController))

// Goal
const listGoalsController = container.resolve<Controller>(TOKENS.ListGoalsController)
const getGoalController = container.resolve<Controller>(TOKENS.GetGoalController)
const createGoalController = container.resolve<Controller>(TOKENS.CreateGoalController)
const updateGoalController = container.resolve<Controller>(TOKENS.UpdateGoalController)
const deleteGoalController = container.resolve<Controller>(TOKENS.DeleteGoalController)
const allocateGoalFundsController = container.resolve<Controller>(TOKENS.AllocateGoalFundsController)
const removeGoalAllocationController = container.resolve<Controller>(TOKENS.RemoveGoalAllocationController)

routes.get('/goals', auth, route(listGoalsController))
routes.get('/goals/:id', auth, route(getGoalController))
routes.post('/goals', auth, route(createGoalController))
routes.put('/goals/:id', auth, route(updateGoalController))
routes.delete('/goals/:id', auth, route(deleteGoalController))
// Reserva separada para o objetivo (ver ADR-031). Valor 0 tira a separação.
routes.put('/goals/:id/allocations/:savingsGoalId', auth, route(allocateGoalFundsController))
routes.delete('/goals/:id/allocations/:savingsGoalId', auth, route(removeGoalAllocationController))

// Savings
const listSavingsController = container.resolve<Controller>(TOKENS.ListSavingsController)
const getSavingsController = container.resolve<Controller>(TOKENS.GetSavingsController)
const createSavingsController = container.resolve<Controller>(TOKENS.CreateSavingsController)
const updateSavingsController = container.resolve<Controller>(TOKENS.UpdateSavingsController)
const deleteSavingsController = container.resolve<Controller>(TOKENS.DeleteSavingsController)
const listSavingsAdjustmentsController = container.resolve<Controller>(TOKENS.ListSavingsAdjustmentsController)
const dismissSavingsAdjustmentController = container.resolve<Controller>(TOKENS.DismissSavingsAdjustmentController)
const addSavingsSourceController = container.resolve<Controller>(TOKENS.AddSavingsSourceController)
const updateSavingsSourceController = container.resolve<Controller>(TOKENS.UpdateSavingsSourceController)
const deleteSavingsSourceController = container.resolve<Controller>(TOKENS.DeleteSavingsSourceController)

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
const getSettingController = container.resolve<Controller>(TOKENS.GetSettingController)
const upsertSettingController = container.resolve<Controller>(TOKENS.UpsertSettingController)
const getGuideController = container.resolve<Controller>(TOKENS.GetGuideController)
const updateGuideController = container.resolve<Controller>(TOKENS.UpdateGuideController)

routes.get('/settings', auth, route(getSettingController))
routes.put('/settings', auth, route(upsertSettingController))
// Guiado (dicas nas telas reais): progresso da pessoa que fez login.
routes.get('/guide', auth, route(getGuideController))
routes.patch('/guide', auth, route(updateGuideController))

// Stats
const getMonthDataController = container.resolve<Controller>(TOKENS.GetMonthDataController)
const getTotalBalanceController = container.resolve<Controller>(TOKENS.GetTotalBalanceController)
const getCardInvoicesController = container.resolve<Controller>(TOKENS.GetCardInvoicesController)
const getCategoryBreakdownController = container.resolve<Controller>(TOKENS.GetCategoryBreakdownController)
const getCategoryAlertsController = container.resolve<Controller>(TOKENS.GetCategoryAlertsController)

routes.get('/stats/month-data/:year/:month', auth, route(getMonthDataController))
routes.get('/stats/total-balance/:year/:month', auth, route(getTotalBalanceController))
routes.get('/stats/card-invoices/:year/:month', auth, route(getCardInvoicesController))
routes.get('/stats/category-breakdown/:year/:month', auth, route(getCategoryBreakdownController))
routes.get('/stats/category-alerts/:year/:month', auth, route(getCategoryAlertsController))

// Family
const listFamilyController = container.resolve<Controller>(TOKENS.ListFamilyController)
const updateFamilySettingsController = container.resolve<Controller>(TOKENS.UpdateFamilySettingsController)
const listCoupleSettlementsController = container.resolve<Controller>(TOKENS.ListCoupleSettlementsController)
const createCoupleSettlementController = container.resolve<Controller>(TOKENS.CreateCoupleSettlementController)
const createInviteController = container.resolve<Controller>(TOKENS.CreateInviteController)
const acceptInviteController = container.resolve<Controller>(TOKENS.AcceptInviteController)
const createCoupleAccountController = container.resolve<Controller>(TOKENS.CreateCoupleAccountController)
const leaveFamilyController = container.resolve<Controller>(TOKENS.LeaveFamilyController)
const getFamilyMemberTransactionsController = container.resolve<Controller>(TOKENS.GetFamilyMemberTransactionsController)
const getFamilyMemberCardsController = container.resolve<Controller>(TOKENS.GetFamilyMemberCardsController)
const getFamilyMemberCategoriesController = container.resolve<Controller>(TOKENS.GetFamilyMemberCategoriesController)
const getFamilyMemberGoalsController = container.resolve<Controller>(TOKENS.GetFamilyMemberGoalsController)
const getFamilyMemberSavingsController = container.resolve<Controller>(TOKENS.GetFamilyMemberSavingsController)
const getFamilyMemberMonthDataController = container.resolve<Controller>(TOKENS.GetFamilyMemberMonthDataController)
const getFamilyMemberTotalBalanceController = container.resolve<Controller>(TOKENS.GetFamilyMemberTotalBalanceController)
const getFamilyMemberCardInvoicesController = container.resolve<Controller>(TOKENS.GetFamilyMemberCardInvoicesController)
const getFamilyMemberCategoryBreakdownController = container.resolve<Controller>(TOKENS.GetFamilyMemberCategoryBreakdownController)
const getFamilyMemberCategoryAlertsController = container.resolve<Controller>(TOKENS.GetFamilyMemberCategoryAlertsController)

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
const getPluggyConnectionController = container.resolve<Controller>(TOKENS.GetPluggyConnectionController)
const saveCredentialsController = container.resolve<Controller>(TOKENS.SaveCredentialsController)
const addPluggyItemController = container.resolve<Controller>(TOKENS.AddPluggyItemController)
const updatePluggyItemController = container.resolve<Controller>(TOKENS.UpdatePluggyItemController)
const listPluggyAccountsController = container.resolve<Controller>(TOKENS.ListPluggyAccountsController)
const mapPluggyAccountController = container.resolve<Controller>(TOKENS.MapPluggyAccountController)
const syncPluggyController = container.resolve<Controller>(TOKENS.SyncPluggyController)
const listPluggyPendingController = container.resolve<Controller>(TOKENS.ListPluggyPendingController)
const updatePluggyPendingController = container.resolve<Controller>(TOKENS.UpdatePluggyPendingController)
const confirmPluggyPendingController = container.resolve<Controller>(TOKENS.ConfirmPluggyPendingController)
const getPluggyPendingCountController = container.resolve<Controller>(TOKENS.GetPluggyPendingCountController)
const createPluggyConnectTokenController = container.resolve<Controller>(TOKENS.CreatePluggyConnectTokenController)
const pluggyWebhookController = container.resolve<Controller>(TOKENS.PluggyWebhookController)
const removePluggyItemController = container.resolve<Controller>(TOKENS.RemovePluggyItemController)
const listPluggyInvestmentsController = container.resolve<Controller>(TOKENS.ListPluggyInvestmentsController)
const linkPluggyInvestmentController = container.resolve<Controller>(TOKENS.LinkPluggyInvestmentController)
const setInvestmentAllocationsController = container.resolve<Controller>(TOKENS.SetInvestmentAllocationsController)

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
const getPluggyCategoryMapController = container.resolve<Controller>(TOKENS.GetPluggyCategoryMapController)
const setPluggyCategoryMapController = container.resolve<Controller>(TOKENS.SetPluggyCategoryMapController)

routes.get('/pluggy/category-map', auth, route(getPluggyCategoryMapController))
routes.put('/pluggy/category-map/:pluggyCategory', auth, noDemo, route(setPluggyCategoryMapController))

// Assistente com IA (chave da própria pessoa). A chave é de quem fez login; as
// conversas e propostas são da conta ativa. Fora do demo: precisa de chave real.
const getAssistantStatusController = container.resolve<Controller>(TOKENS.GetAssistantStatusController)
const listAssistantModelsController = container.resolve<Controller>(TOKENS.ListAssistantModelsController)
const saveAssistantConnectionController = container.resolve<Controller>(TOKENS.SaveAssistantConnectionController)
const deleteAssistantConnectionController = container.resolve<Controller>(TOKENS.DeleteAssistantConnectionController)
const listAssistantConversationsController = container.resolve<Controller>(TOKENS.ListAssistantConversationsController)
const getAssistantConversationController = container.resolve<Controller>(TOKENS.GetAssistantConversationController)
const deleteAssistantConversationController = container.resolve<Controller>(TOKENS.DeleteAssistantConversationController)
const assistantChatController = container.resolve<SseController>(TOKENS.AssistantChatController)
const confirmAssistantActionController = container.resolve<Controller>(TOKENS.ConfirmAssistantActionController)
const rejectAssistantActionController = container.resolve<Controller>(TOKENS.RejectAssistantActionController)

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
const getMcpAccessController = container.resolve<Controller>(TOKENS.GetMcpAccessController)
const createMcpTokenController = container.resolve<Controller>(TOKENS.CreateMcpTokenController)
const revokeMcpTokenController = container.resolve<Controller>(TOKENS.RevokeMcpTokenController)
const getMcpAuthRequestController = container.resolve<Controller>(TOKENS.GetMcpAuthRequestController)
const approveMcpAuthRequestController = container.resolve<Controller>(TOKENS.ApproveMcpAuthRequestController)
const denyMcpAuthRequestController = container.resolve<Controller>(TOKENS.DenyMcpAuthRequestController)

routes.get('/mcp-access', auth, route(getMcpAccessController))
routes.post('/mcp-access/tokens', auth, noDemo, route(createMcpTokenController))
routes.delete('/mcp-access/tokens/:id', auth, route(revokeMcpTokenController))
routes.get('/mcp-access/requests/:id', auth, route(getMcpAuthRequestController))
routes.post('/mcp-access/requests/:id/approve', auth, noDemo, route(approveMcpAuthRequestController))
routes.post('/mcp-access/requests/:id/deny', auth, route(denyMcpAuthRequestController))

export { routes }
