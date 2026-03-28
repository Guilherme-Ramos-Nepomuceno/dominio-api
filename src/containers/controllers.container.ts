import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { RegisterController, LoginController } from '../controllers/auth.controller'
import { GetProfileController, UpdateProfileController, DeleteAccountController } from '../controllers/user.controller'
import { ListCardsController, GetCardController, CreateCardController, UpdateCardController, DeleteCardController } from '../controllers/card.controller'
import { ListCategoriesController, GetCategoryController, CreateCategoryController, UpdateCategoryController, DeleteCategoryController } from '../controllers/category.controller'
import { ListTransactionsController, GetTransactionController, CreateTransactionController, UpdateTransactionController, DeleteTransactionController, MarkAsPaidController, CancelTransactionController, PayFullInvoiceController, PayPartialInvoiceController, GetPendingController, TransferController } from '../controllers/transaction.controller'
import { ListGoalsController, GetGoalController, CreateGoalController, UpdateGoalController, DeleteGoalController } from '../controllers/goal.controller'
import { ListSavingsController, GetSavingsController, CreateSavingsController, UpdateSavingsController, DeleteSavingsController } from '../controllers/savings.controller'
import { GetSettingController, UpsertSettingController } from '../controllers/setting.controller'
import { BulkSyncController } from '../controllers/sync.controller'
import { GetMonthDataController, GetTotalBalanceController, GetCardInvoicesController, GetCategoryBreakdownController, GetCategoryAlertsController } from '../controllers/stats.controller'

// Auth
container.register(TOKENS.RegisterController, { useClass: RegisterController })
container.register(TOKENS.LoginController, { useClass: LoginController })

// User
container.register(TOKENS.GetProfileController, { useClass: GetProfileController })
container.register(TOKENS.UpdateProfileController, { useClass: UpdateProfileController })
container.register(TOKENS.DeleteAccountController, { useClass: DeleteAccountController })

// Card
container.register(TOKENS.ListCardsController, { useClass: ListCardsController })
container.register(TOKENS.GetCardController, { useClass: GetCardController })
container.register(TOKENS.CreateCardController, { useClass: CreateCardController })
container.register(TOKENS.UpdateCardController, { useClass: UpdateCardController })
container.register(TOKENS.DeleteCardController, { useClass: DeleteCardController })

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
container.register(TOKENS.MarkAsPaidController, { useClass: MarkAsPaidController })
container.register(TOKENS.CancelTransactionController, { useClass: CancelTransactionController })
container.register(TOKENS.PayFullInvoiceController, { useClass: PayFullInvoiceController })
container.register(TOKENS.PayPartialInvoiceController, { useClass: PayPartialInvoiceController })
container.register(TOKENS.GetPendingController, { useClass: GetPendingController })
container.register(TOKENS.TransferController, { useClass: TransferController })

// Goal
container.register(TOKENS.ListGoalsController, { useClass: ListGoalsController })
container.register(TOKENS.GetGoalController, { useClass: GetGoalController })
container.register(TOKENS.CreateGoalController, { useClass: CreateGoalController })
container.register(TOKENS.UpdateGoalController, { useClass: UpdateGoalController })
container.register(TOKENS.DeleteGoalController, { useClass: DeleteGoalController })

// Savings
container.register(TOKENS.ListSavingsController, { useClass: ListSavingsController })
container.register(TOKENS.GetSavingsController, { useClass: GetSavingsController })
container.register(TOKENS.CreateSavingsController, { useClass: CreateSavingsController })
container.register(TOKENS.UpdateSavingsController, { useClass: UpdateSavingsController })
container.register(TOKENS.DeleteSavingsController, { useClass: DeleteSavingsController })

// Settings
container.register(TOKENS.GetSettingController, { useClass: GetSettingController })
container.register(TOKENS.UpsertSettingController, { useClass: UpsertSettingController })

// Sync
container.register(TOKENS.BulkSyncController, { useClass: BulkSyncController })

// Stats
container.register(TOKENS.GetMonthDataController, { useClass: GetMonthDataController })
container.register(TOKENS.GetTotalBalanceController, { useClass: GetTotalBalanceController })
container.register(TOKENS.GetCardInvoicesController, { useClass: GetCardInvoicesController })
container.register(TOKENS.GetCategoryBreakdownController, { useClass: GetCategoryBreakdownController })
container.register(TOKENS.GetCategoryAlertsController, { useClass: GetCategoryAlertsController })
