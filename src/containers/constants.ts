export const TOKENS = {
    // Repositories
    UserRepository: 'UserRepository',
    CardRepository: 'CardRepository',
    CategoryRepository: 'CategoryRepository',
    TransactionRepository: 'TransactionRepository',
    GoalRepository: 'GoalRepository',
    SavingsRepository: 'SavingsRepository',
    SettingRepository: 'SettingRepository',
    StatsRepository: 'StatsRepository',
    FamilyRepository: 'FamilyRepository',
    InvoiceRepository: 'InvoiceRepository',
    PluggyRepository: 'PluggyRepository',
    ProductEventRepository: 'ProductEventRepository',
    CategoryGroupRepository: 'CategoryGroupRepository',
    PlanRepository: 'PlanRepository',
    WishRepository: 'WishRepository',
    PushRepository: 'PushRepository',
    CategoryRuleRepository: 'CategoryRuleRepository',
    PluggyCategoryMapRepository: 'PluggyCategoryMapRepository',

    // Services
    AuthService: 'AuthService',
    UserService: 'UserService',
    CardService: 'CardService',
    CategoryService: 'CategoryService',
    TransactionService: 'TransactionService',
    TransactionImportService: 'TransactionImportService',
    GoalService: 'GoalService',
    SavingsService: 'SavingsService',
    SettingService: 'SettingService',
    SyncService: 'SyncService',
    StatsService: 'StatsService',
    FamilyService: 'FamilyService',
    FamilyAccessService: 'FamilyAccessService',
    InvoiceService: 'InvoiceService',
    PluggyService: 'PluggyService',
    CategorizationService: 'CategorizationService',
    InboxService: 'InboxService',
    EventService: 'EventService',
    AdminService: 'AdminService',
    CategoryGroupService: 'CategoryGroupService',
    PlanService: 'PlanService',
    WishService: 'WishService',
    PushSender: 'PushSender',
    PushService: 'PushService',
    NotificationService: 'NotificationService',
    CategoryRuleService: 'CategoryRuleService',

    // Controllers - Auth
    RegisterController: 'RegisterController',
    LoginController: 'LoginController',

    // Controllers - User
    GetProfileController: 'GetProfileController',
    UpdateProfileController: 'UpdateProfileController',
    DeleteAccountController: 'DeleteAccountController',

    // Controllers - Card
    ListCardsController: 'ListCardsController',
    GetCardController: 'GetCardController',
    CreateCardController: 'CreateCardController',
    UpdateCardController: 'UpdateCardController',
    DeleteCardController: 'DeleteCardController',
    MergeCardController: 'MergeCardController',

    // Controllers - Category
    ListCategoriesController: 'ListCategoriesController',
    GetCategoryController: 'GetCategoryController',
    CreateCategoryController: 'CreateCategoryController',
    UpdateCategoryController: 'UpdateCategoryController',
    DeleteCategoryController: 'DeleteCategoryController',

    // Controllers - Transaction
    ListTransactionsController: 'ListTransactionsController',
    GetTransactionController: 'GetTransactionController',
    CreateTransactionController: 'CreateTransactionController',
    UpdateTransactionController: 'UpdateTransactionController',
    DeleteTransactionController: 'DeleteTransactionController',
    DeleteAllTransactionsController: 'DeleteAllTransactionsController',
    MarkAsPaidController: 'MarkAsPaidController',
    CancelTransactionController: 'CancelTransactionController',
    CancelRecurrenceController: 'CancelRecurrenceController',
    PayFullInvoiceController: 'PayFullInvoiceController',
    PayPartialInvoiceController: 'PayPartialInvoiceController',
    GetPendingController: 'GetPendingController',
    TransferController: 'TransferController',
    TransferToFamilyMemberController: 'TransferToFamilyMemberController',
    CreateTransactionForFamilyMemberController: 'CreateTransactionForFamilyMemberController',
    MoveTransactionInvoiceController: 'MoveTransactionInvoiceController',
    GetInboxController: 'GetInboxController',
    GetInboxCountController: 'GetInboxCountController',
    CategorizeTransactionsController: 'CategorizeTransactionsController',
    PreviewImportController: 'PreviewImportController',
    ConfirmImportController: 'ConfirmImportController',

    // Controllers - Categorization
    SuggestCategoryController: 'SuggestCategoryController',

    // Controllers - Events / Admin
    TrackEventController: 'TrackEventController',
    GetAdminMeController: 'GetAdminMeController',
    GetAdminMetricsController: 'GetAdminMetricsController',
    ListAdminEventsController: 'ListAdminEventsController',

    // Controllers - Planejamento do mês
    ListCategoryGroupsController: 'ListCategoryGroupsController',
    UpdateCategoryGroupController: 'UpdateCategoryGroupController',
    GetPlanController: 'GetPlanController',
    UpdatePlanController: 'UpdatePlanController',
    ConfirmPlanController: 'ConfirmPlanController',
    ListWishesController: 'ListWishesController',
    CreateWishController: 'CreateWishController',
    UpdateWishController: 'UpdateWishController',
    DeleteWishController: 'DeleteWishController',
    ReorderWishesController: 'ReorderWishesController',
    GetWishCandidatesController: 'GetWishCandidatesController',
    BuyWishController: 'BuyWishController',
    GetWeekController: 'GetWeekController',
    GetWinsController: 'GetWinsController',
    GetClosingSummaryController: 'GetClosingSummaryController',
    ClosePlanController: 'ClosePlanController',
    GetPushPublicKeyController: 'GetPushPublicKeyController',
    SubscribePushController: 'SubscribePushController',
    UnsubscribePushController: 'UnsubscribePushController',
    RunNotificationsController: 'RunNotificationsController',

    // Controllers - Categorização automática
    ListCategoryRulesController: 'ListCategoryRulesController',
    ListRuleSuggestionsController: 'ListRuleSuggestionsController',
    DismissRuleSuggestionController: 'DismissRuleSuggestionController',
    GetGenericTermsController: 'GetGenericTermsController',
    SetGenericTermsController: 'SetGenericTermsController',
    CreateCategoryRuleController: 'CreateCategoryRuleController',
    UpdateCategoryRuleController: 'UpdateCategoryRuleController',
    DeleteCategoryRuleController: 'DeleteCategoryRuleController',
    GetPluggyCategoryMapController: 'GetPluggyCategoryMapController',
    SetPluggyCategoryMapController: 'SetPluggyCategoryMapController',

    // Controllers - Invoice
    GetInvoiceController: 'GetInvoiceController',
    UpdateInvoiceController: 'UpdateInvoiceController',

    // Controllers - Goal
    ListGoalsController: 'ListGoalsController',
    GetGoalController: 'GetGoalController',
    CreateGoalController: 'CreateGoalController',
    UpdateGoalController: 'UpdateGoalController',
    DeleteGoalController: 'DeleteGoalController',

    // Controllers - Savings
    ListSavingsController: 'ListSavingsController',
    GetSavingsController: 'GetSavingsController',
    CreateSavingsController: 'CreateSavingsController',
    UpdateSavingsController: 'UpdateSavingsController',
    DeleteSavingsController: 'DeleteSavingsController',

    // Controllers - Settings
    GetSettingController: 'GetSettingController',
    UpsertSettingController: 'UpsertSettingController',

    // Controllers - Sync
    BulkSyncController: 'BulkSyncController',

    // Controllers - Stats
    GetMonthDataController: 'GetMonthDataController',
    GetTotalBalanceController: 'GetTotalBalanceController',
    GetCardInvoicesController: 'GetCardInvoicesController',
    GetCategoryBreakdownController: 'GetCategoryBreakdownController',
    GetCategoryAlertsController: 'GetCategoryAlertsController',

    // Controllers - Family
    ListFamilyController: 'ListFamilyController',
    CreateInviteController: 'CreateInviteController',
    AcceptInviteController: 'AcceptInviteController',
    CreateCoupleAccountController: 'CreateCoupleAccountController',
    UpdateFamilySettingsController: 'UpdateFamilySettingsController',
    ListCoupleSettlementsController: 'ListCoupleSettlementsController',
    CreateCoupleSettlementController: 'CreateCoupleSettlementController',
    GetFamilyMemberTransactionsController: 'GetFamilyMemberTransactionsController',
    GetFamilyMemberCardsController: 'GetFamilyMemberCardsController',
    GetFamilyMemberCategoriesController: 'GetFamilyMemberCategoriesController',
    GetFamilyMemberGoalsController: 'GetFamilyMemberGoalsController',
    GetFamilyMemberSavingsController: 'GetFamilyMemberSavingsController',
    GetFamilyMemberMonthDataController: 'GetFamilyMemberMonthDataController',
    GetFamilyMemberTotalBalanceController: 'GetFamilyMemberTotalBalanceController',
    GetFamilyMemberCardInvoicesController: 'GetFamilyMemberCardInvoicesController',
    GetFamilyMemberCategoryBreakdownController: 'GetFamilyMemberCategoryBreakdownController',
    GetFamilyMemberCategoryAlertsController: 'GetFamilyMemberCategoryAlertsController',

    // Controllers - Pluggy
    GetPluggyConnectionController: 'GetPluggyConnectionController',
    SaveCredentialsController: 'SaveCredentialsController',
    AddPluggyItemController: 'AddPluggyItemController',
    UpdatePluggyItemController: 'UpdatePluggyItemController',
    ListPluggyAccountsController: 'ListPluggyAccountsController',
    MapPluggyAccountController: 'MapPluggyAccountController',
    SyncPluggyController: 'SyncPluggyController',
    ListPluggyPendingController: 'ListPluggyPendingController',
    UpdatePluggyPendingController: 'UpdatePluggyPendingController',
    ConfirmPluggyPendingController: 'ConfirmPluggyPendingController',
    GetPluggyPendingCountController: 'GetPluggyPendingCountController',

    // Middlewares
    AuthMiddleware: 'AuthMiddleware',
    AdminMiddleware: 'AdminMiddleware',
} as const
