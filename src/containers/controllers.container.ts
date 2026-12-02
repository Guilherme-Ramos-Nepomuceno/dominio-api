import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { RegisterController, LoginController, LogoutAllController } from '../controllers/auth.controller'
import { GetProfileController, UpdateProfileController, DeleteAccountController, AcceptTermsController, RegisterBankDirectInterestController } from '../controllers/user.controller'
import { ExportDataController } from '../controllers/data-export.controller'
import { StartDemoController } from '../controllers/demo.controller'
import { ListCardsController, GetCardController, CreateCardController, UpdateCardController, DeleteCardController, MergeCardController } from '../controllers/card.controller'
import { ListCategoriesController, GetCategoryController, CreateCategoryController, UpdateCategoryController, DeleteCategoryController } from '../controllers/category.controller'
import { ListTransactionsController, GetTransactionController, CreateTransactionController, UpdateTransactionController, DeleteTransactionController, DeleteAllTransactionsController, MarkAsPaidController, CancelTransactionController, CancelRecurrenceController, PayFullInvoiceController, PayPartialInvoiceController, GetPendingController, TransferController, TransferToFamilyMemberController, CreateTransactionForFamilyMemberController } from '../controllers/transaction.controller'
import { PreviewImportController, ConfirmImportController } from '../controllers/transaction-import.controller'
import { GetInboxController, GetInboxCountController, CategorizeTransactionsController } from '../controllers/inbox.controller'
import { ListPendingPaymentMatchesController, SettlePendingWithPaymentController, DismissPendingPaymentMatchController } from '../controllers/pending-payment-match.controller'
import { ListManualBankMatchesController, MergeManualWithBankController, DismissManualBankMatchController } from '../controllers/manual-bank-match.controller'
import { SuggestCategoryController } from '../controllers/categorization.controller'
import { TrackEventController } from '../controllers/event.controller'
import { GetAdminMeController, GetAdminMetricsController, GetAdminOverviewController, ListAdminEventsController } from '../controllers/admin.controller'
import { ListCategoryGroupsController, UpdateCategoryGroupController } from '../controllers/category-group.controller'
import { GetPlanController, UpdatePlanController, ConfirmPlanController, GetWeekController, GetWinsController, GetClosingSummaryController, ClosePlanController, SaveWeekLeftoverController } from '../controllers/plan.controller'
import {
    ListCategoryRulesController,
    ListRuleSuggestionsController,
    DismissRuleSuggestionController,
    GetGenericTermsController,
    SetGenericTermsController,
    CreateCategoryRuleController,
    UpdateCategoryRuleController,
    DeleteCategoryRuleController,
    GetPluggyCategoryMapController,
    SetPluggyCategoryMapController,
} from '../controllers/category-rule.controller'
import { GetPushPublicKeyController, SubscribePushController, UnsubscribePushController, RunNotificationsController } from '../controllers/push.controller'
import {
    ListWishesController,
    CreateWishController,
    UpdateWishController,
    DeleteWishController,
    ReorderWishesController,
    GetWishCandidatesController,
    BuyWishController,
    WishToGoalController,
} from '../controllers/wish.controller'
import { GetInvoiceController, UpdateInvoiceController, MoveTransactionInvoiceController } from '../controllers/invoice.controller'
import { ListGoalsController, GetGoalController, CreateGoalController, UpdateGoalController, DeleteGoalController, AllocateGoalFundsController, RemoveGoalAllocationController } from '../controllers/goal.controller'
import { ListSavingsController, GetSavingsController, CreateSavingsController, UpdateSavingsController, DeleteSavingsController } from '../controllers/savings.controller'
import {
    SetInvestmentAllocationsController,
    ListSavingsAdjustmentsController,
    DismissSavingsAdjustmentController,
    AddSavingsSourceController,
    UpdateSavingsSourceController,
    DeleteSavingsSourceController,
} from '../controllers/savings-composition.controller'
import { GetSettingController, UpsertSettingController, GetGuideController, UpdateGuideController } from '../controllers/setting.controller'
import { GetMonthDataController, GetTotalBalanceController, GetCardInvoicesController, GetCategoryBreakdownController, GetCategoryAlertsController } from '../controllers/stats.controller'
import { ListFamilyController, CreateInviteController, AcceptInviteController, CreateCoupleAccountController, LeaveFamilyController, UpdateFamilySettingsController, ListCoupleSettlementsController, CreateCoupleSettlementController } from '../controllers/family.controller'
import {
    GetFamilyMemberTransactionsController,
    GetFamilyMemberCardsController,
    GetFamilyMemberCategoriesController,
    GetFamilyMemberGoalsController,
    GetFamilyMemberSavingsController,
    GetFamilyMemberMonthDataController,
    GetFamilyMemberTotalBalanceController,
    GetFamilyMemberCardInvoicesController,
    GetFamilyMemberCategoryBreakdownController,
    GetFamilyMemberCategoryAlertsController,
} from '../controllers/family-data.controller'
import {
    GetPluggyConnectionController,
    SaveCredentialsController,
    AddPluggyItemController,
    UpdatePluggyItemController,
    ListPluggyAccountsController,
    MapPluggyAccountController,
    SyncPluggyController,
    ListPluggyPendingController,
    UpdatePluggyPendingController,
    ConfirmPluggyPendingController,
    GetPluggyPendingCountController,
    CreatePluggyConnectTokenController,
    PluggyWebhookController,
    RemovePluggyItemController,
    ListPluggyInvestmentsController,
    LinkPluggyInvestmentController,
} from '../controllers/pluggy.controller'

// Auth
import {
    GetAssistantStatusController,
    ListAssistantModelsController,
    SaveAssistantConnectionController,
    DeleteAssistantConnectionController,
    ListAssistantConversationsController,
    GetAssistantConversationController,
    DeleteAssistantConversationController,
    AssistantChatController,
    ConfirmAssistantActionController,
    RejectAssistantActionController,
} from '../controllers/assistant.controller'

import {
    GetMcpAccessController,
    CreateMcpTokenController,
    RevokeMcpTokenController,
    GetMcpAuthRequestController,
    ApproveMcpAuthRequestController,
    DenyMcpAuthRequestController,
} from '../controllers/mcp-access.controller'

container.register(TOKENS.RegisterController, { useClass: RegisterController })
container.register(TOKENS.LoginController, { useClass: LoginController })

// User
container.register(TOKENS.GetProfileController, { useClass: GetProfileController })
container.register(TOKENS.UpdateProfileController, { useClass: UpdateProfileController })
container.register(TOKENS.DeleteAccountController, { useClass: DeleteAccountController })
container.register(TOKENS.ExportDataController, { useClass: ExportDataController })
container.register(TOKENS.AcceptTermsController, { useClass: AcceptTermsController })
container.register(TOKENS.RegisterBankDirectInterestController, { useClass: RegisterBankDirectInterestController })
container.register(TOKENS.LogoutAllController, { useClass: LogoutAllController })
container.register(TOKENS.StartDemoController, { useClass: StartDemoController })

// Card
container.register(TOKENS.ListCardsController, { useClass: ListCardsController })
container.register(TOKENS.GetCardController, { useClass: GetCardController })
container.register(TOKENS.CreateCardController, { useClass: CreateCardController })
container.register(TOKENS.UpdateCardController, { useClass: UpdateCardController })
container.register(TOKENS.DeleteCardController, { useClass: DeleteCardController })
container.register(TOKENS.MergeCardController, { useClass: MergeCardController })

// Category
container.register(TOKENS.ListCategoriesController, { useClass: ListCategoriesController })
container.register(TOKENS.GetCategoryController, { useClass: GetCategoryController })
container.register(TOKENS.CreateCategoryController, { useClass: CreateCategoryController })
container.register(TOKENS.UpdateCategoryController, { useClass: UpdateCategoryController })
container.register(TOKENS.DeleteCategoryController, { useClass: DeleteCategoryController })

// Transaction
container.register(TOKENS.ListTransactionsController, { useClass: ListTransactionsController })
container.register(TOKENS.GetTransactionController, { useClass: GetTransactionController })
container.register(TOKENS.CreateTransactionController, { useClass: CreateTransactionController })
container.register(TOKENS.UpdateTransactionController, { useClass: UpdateTransactionController })
container.register(TOKENS.DeleteTransactionController, { useClass: DeleteTransactionController })
container.register(TOKENS.DeleteAllTransactionsController, { useClass: DeleteAllTransactionsController })
container.register(TOKENS.MarkAsPaidController, { useClass: MarkAsPaidController })
container.register(TOKENS.CancelTransactionController, { useClass: CancelTransactionController })
container.register(TOKENS.CancelRecurrenceController, { useClass: CancelRecurrenceController })
container.register(TOKENS.PayFullInvoiceController, { useClass: PayFullInvoiceController })
container.register(TOKENS.PayPartialInvoiceController, { useClass: PayPartialInvoiceController })
container.register(TOKENS.GetPendingController, { useClass: GetPendingController })
container.register(TOKENS.TransferController, { useClass: TransferController })
container.register(TOKENS.TransferToFamilyMemberController, { useClass: TransferToFamilyMemberController })
container.register(TOKENS.CreateTransactionForFamilyMemberController, { useClass: CreateTransactionForFamilyMemberController })
container.register(TOKENS.MoveTransactionInvoiceController, { useClass: MoveTransactionInvoiceController })
container.register(TOKENS.GetInboxController, { useClass: GetInboxController })
container.register(TOKENS.ListPendingPaymentMatchesController, { useClass: ListPendingPaymentMatchesController })
container.register(TOKENS.SettlePendingWithPaymentController, { useClass: SettlePendingWithPaymentController })
container.register(TOKENS.DismissPendingPaymentMatchController, { useClass: DismissPendingPaymentMatchController })
container.register(TOKENS.ListManualBankMatchesController, { useClass: ListManualBankMatchesController })
container.register(TOKENS.MergeManualWithBankController, { useClass: MergeManualWithBankController })
container.register(TOKENS.DismissManualBankMatchController, { useClass: DismissManualBankMatchController })
container.register(TOKENS.GetInboxCountController, { useClass: GetInboxCountController })
container.register(TOKENS.CategorizeTransactionsController, { useClass: CategorizeTransactionsController })
container.register(TOKENS.PreviewImportController, { useClass: PreviewImportController })
container.register(TOKENS.ConfirmImportController, { useClass: ConfirmImportController })

// Categorization
container.register(TOKENS.SuggestCategoryController, { useClass: SuggestCategoryController })

// Events / Admin
container.register(TOKENS.TrackEventController, { useClass: TrackEventController })
container.register(TOKENS.GetAdminMeController, { useClass: GetAdminMeController })
container.register(TOKENS.GetAdminMetricsController, { useClass: GetAdminMetricsController })
container.register(TOKENS.GetAdminOverviewController, { useClass: GetAdminOverviewController })
container.register(TOKENS.ListAdminEventsController, { useClass: ListAdminEventsController })

// Planejamento do mês
container.register(TOKENS.ListCategoryGroupsController, { useClass: ListCategoryGroupsController })
container.register(TOKENS.UpdateCategoryGroupController, { useClass: UpdateCategoryGroupController })
container.register(TOKENS.GetPlanController, { useClass: GetPlanController })
container.register(TOKENS.UpdatePlanController, { useClass: UpdatePlanController })
container.register(TOKENS.ConfirmPlanController, { useClass: ConfirmPlanController })
container.register(TOKENS.ListWishesController, { useClass: ListWishesController })
container.register(TOKENS.CreateWishController, { useClass: CreateWishController })
container.register(TOKENS.UpdateWishController, { useClass: UpdateWishController })
container.register(TOKENS.DeleteWishController, { useClass: DeleteWishController })
container.register(TOKENS.ReorderWishesController, { useClass: ReorderWishesController })
container.register(TOKENS.GetWishCandidatesController, { useClass: GetWishCandidatesController })
container.register(TOKENS.BuyWishController, { useClass: BuyWishController })
container.register(TOKENS.WishToGoalController, { useClass: WishToGoalController })
container.register(TOKENS.GetWeekController, { useClass: GetWeekController })
container.register(TOKENS.GetWinsController, { useClass: GetWinsController })
container.register(TOKENS.GetClosingSummaryController, { useClass: GetClosingSummaryController })
container.register(TOKENS.ClosePlanController, { useClass: ClosePlanController })
container.register(TOKENS.SaveWeekLeftoverController, { useClass: SaveWeekLeftoverController })

// Push / notificações
container.register(TOKENS.GetPushPublicKeyController, { useClass: GetPushPublicKeyController })
container.register(TOKENS.SubscribePushController, { useClass: SubscribePushController })
container.register(TOKENS.UnsubscribePushController, { useClass: UnsubscribePushController })
container.register(TOKENS.RunNotificationsController, { useClass: RunNotificationsController })

// Categorização automática
container.register(TOKENS.ListCategoryRulesController, { useClass: ListCategoryRulesController })
container.register(TOKENS.ListRuleSuggestionsController, { useClass: ListRuleSuggestionsController })
container.register(TOKENS.DismissRuleSuggestionController, { useClass: DismissRuleSuggestionController })
container.register(TOKENS.GetGenericTermsController, { useClass: GetGenericTermsController })
container.register(TOKENS.SetGenericTermsController, { useClass: SetGenericTermsController })
container.register(TOKENS.CreateCategoryRuleController, { useClass: CreateCategoryRuleController })
container.register(TOKENS.UpdateCategoryRuleController, { useClass: UpdateCategoryRuleController })
container.register(TOKENS.DeleteCategoryRuleController, { useClass: DeleteCategoryRuleController })
container.register(TOKENS.GetPluggyCategoryMapController, { useClass: GetPluggyCategoryMapController })
container.register(TOKENS.SetPluggyCategoryMapController, { useClass: SetPluggyCategoryMapController })

// Invoice
container.register(TOKENS.GetInvoiceController, { useClass: GetInvoiceController })
container.register(TOKENS.UpdateInvoiceController, { useClass: UpdateInvoiceController })

// Goal
container.register(TOKENS.ListGoalsController, { useClass: ListGoalsController })
container.register(TOKENS.GetGoalController, { useClass: GetGoalController })
container.register(TOKENS.CreateGoalController, { useClass: CreateGoalController })
container.register(TOKENS.UpdateGoalController, { useClass: UpdateGoalController })
container.register(TOKENS.DeleteGoalController, { useClass: DeleteGoalController })
container.register(TOKENS.AllocateGoalFundsController, { useClass: AllocateGoalFundsController })
container.register(TOKENS.RemoveGoalAllocationController, { useClass: RemoveGoalAllocationController })

// Savings
container.register(TOKENS.ListSavingsController, { useClass: ListSavingsController })
container.register(TOKENS.GetSavingsController, { useClass: GetSavingsController })
container.register(TOKENS.CreateSavingsController, { useClass: CreateSavingsController })
container.register(TOKENS.UpdateSavingsController, { useClass: UpdateSavingsController })
container.register(TOKENS.DeleteSavingsController, { useClass: DeleteSavingsController })

// Settings
container.register(TOKENS.GetSettingController, { useClass: GetSettingController })
container.register(TOKENS.GetGuideController, { useClass: GetGuideController })
container.register(TOKENS.UpdateGuideController, { useClass: UpdateGuideController })
container.register(TOKENS.UpsertSettingController, { useClass: UpsertSettingController })


// Stats
container.register(TOKENS.GetMonthDataController, { useClass: GetMonthDataController })
container.register(TOKENS.GetTotalBalanceController, { useClass: GetTotalBalanceController })
container.register(TOKENS.GetCardInvoicesController, { useClass: GetCardInvoicesController })
container.register(TOKENS.GetCategoryBreakdownController, { useClass: GetCategoryBreakdownController })
container.register(TOKENS.GetCategoryAlertsController, { useClass: GetCategoryAlertsController })

// Family
container.register(TOKENS.ListFamilyController, { useClass: ListFamilyController })
container.register(TOKENS.CreateInviteController, { useClass: CreateInviteController })
container.register(TOKENS.AcceptInviteController, { useClass: AcceptInviteController })
container.register(TOKENS.CreateCoupleAccountController, { useClass: CreateCoupleAccountController })
container.register(TOKENS.LeaveFamilyController, { useClass: LeaveFamilyController })
container.register(TOKENS.UpdateFamilySettingsController, { useClass: UpdateFamilySettingsController })
container.register(TOKENS.ListCoupleSettlementsController, { useClass: ListCoupleSettlementsController })
container.register(TOKENS.CreateCoupleSettlementController, { useClass: CreateCoupleSettlementController })
container.register(TOKENS.GetFamilyMemberTransactionsController, { useClass: GetFamilyMemberTransactionsController })
container.register(TOKENS.GetFamilyMemberCardsController, { useClass: GetFamilyMemberCardsController })
container.register(TOKENS.GetFamilyMemberCategoriesController, { useClass: GetFamilyMemberCategoriesController })
container.register(TOKENS.GetFamilyMemberGoalsController, { useClass: GetFamilyMemberGoalsController })
container.register(TOKENS.GetFamilyMemberSavingsController, { useClass: GetFamilyMemberSavingsController })
container.register(TOKENS.GetFamilyMemberMonthDataController, { useClass: GetFamilyMemberMonthDataController })
container.register(TOKENS.GetFamilyMemberTotalBalanceController, { useClass: GetFamilyMemberTotalBalanceController })
container.register(TOKENS.GetFamilyMemberCardInvoicesController, { useClass: GetFamilyMemberCardInvoicesController })
container.register(TOKENS.GetFamilyMemberCategoryBreakdownController, { useClass: GetFamilyMemberCategoryBreakdownController })
container.register(TOKENS.GetFamilyMemberCategoryAlertsController, { useClass: GetFamilyMemberCategoryAlertsController })

// Pluggy
container.register(TOKENS.GetPluggyConnectionController, { useClass: GetPluggyConnectionController })
container.register(TOKENS.SaveCredentialsController, { useClass: SaveCredentialsController })
container.register(TOKENS.AddPluggyItemController, { useClass: AddPluggyItemController })
container.register(TOKENS.UpdatePluggyItemController, { useClass: UpdatePluggyItemController })
container.register(TOKENS.ListPluggyAccountsController, { useClass: ListPluggyAccountsController })
container.register(TOKENS.MapPluggyAccountController, { useClass: MapPluggyAccountController })
container.register(TOKENS.SyncPluggyController, { useClass: SyncPluggyController })
container.register(TOKENS.ListPluggyPendingController, { useClass: ListPluggyPendingController })
container.register(TOKENS.UpdatePluggyPendingController, { useClass: UpdatePluggyPendingController })
container.register(TOKENS.ConfirmPluggyPendingController, { useClass: ConfirmPluggyPendingController })
container.register(TOKENS.GetPluggyPendingCountController, { useClass: GetPluggyPendingCountController })
container.register(TOKENS.CreatePluggyConnectTokenController, { useClass: CreatePluggyConnectTokenController })
container.register(TOKENS.PluggyWebhookController, { useClass: PluggyWebhookController })
container.register(TOKENS.RemovePluggyItemController, { useClass: RemovePluggyItemController })
container.register(TOKENS.ListPluggyInvestmentsController, { useClass: ListPluggyInvestmentsController })
container.register(TOKENS.LinkPluggyInvestmentController, { useClass: LinkPluggyInvestmentController })
container.register(TOKENS.SetInvestmentAllocationsController, { useClass: SetInvestmentAllocationsController })
container.register(TOKENS.ListSavingsAdjustmentsController, { useClass: ListSavingsAdjustmentsController })
container.register(TOKENS.DismissSavingsAdjustmentController, { useClass: DismissSavingsAdjustmentController })
container.register(TOKENS.AddSavingsSourceController, { useClass: AddSavingsSourceController })
container.register(TOKENS.UpdateSavingsSourceController, { useClass: UpdateSavingsSourceController })
container.register(TOKENS.DeleteSavingsSourceController, { useClass: DeleteSavingsSourceController })

// Assistente
container.register(TOKENS.GetAssistantStatusController, { useClass: GetAssistantStatusController })
container.register(TOKENS.ListAssistantModelsController, { useClass: ListAssistantModelsController })
container.register(TOKENS.SaveAssistantConnectionController, { useClass: SaveAssistantConnectionController })
container.register(TOKENS.DeleteAssistantConnectionController, { useClass: DeleteAssistantConnectionController })
container.register(TOKENS.ListAssistantConversationsController, { useClass: ListAssistantConversationsController })
container.register(TOKENS.GetAssistantConversationController, { useClass: GetAssistantConversationController })
container.register(TOKENS.DeleteAssistantConversationController, { useClass: DeleteAssistantConversationController })
container.register(TOKENS.AssistantChatController, { useClass: AssistantChatController })
container.register(TOKENS.ConfirmAssistantActionController, { useClass: ConfirmAssistantActionController })
container.register(TOKENS.RejectAssistantActionController, { useClass: RejectAssistantActionController })

// MCP (conectar outras IAs)
container.register(TOKENS.GetMcpAccessController, { useClass: GetMcpAccessController })
container.register(TOKENS.CreateMcpTokenController, { useClass: CreateMcpTokenController })
container.register(TOKENS.RevokeMcpTokenController, { useClass: RevokeMcpTokenController })
container.register(TOKENS.GetMcpAuthRequestController, { useClass: GetMcpAuthRequestController })
container.register(TOKENS.ApproveMcpAuthRequestController, { useClass: ApproveMcpAuthRequestController })
container.register(TOKENS.DenyMcpAuthRequestController, { useClass: DenyMcpAuthRequestController })
