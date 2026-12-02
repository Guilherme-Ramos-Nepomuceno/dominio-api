import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { AuthService } from '../services/auth.service'
import { UserService } from '../services/user.service'
import { DataExportService } from '../services/data-export.service'
import { RetentionService } from '../services/retention.service'
import { DemoService } from '../services/demo.service'
import { CardService } from '../services/card.service'
import { CategoryService } from '../services/category.service'
import { TransactionService } from '../services/transaction.service'
import { TransactionImportService } from '../services/transaction-import.service'
import { GoalService } from '../services/goal.service'
import { SavingsService } from '../services/savings.service'
import { SavingsCompositionService } from '../services/savings-composition.service'
import { SettingService } from '../services/setting.service'
import { StatsService } from '../services/stats.service'
import { FamilyService } from '../services/family.service'
import { FamilyAccessService } from '../services/family-access.service'
import { InvoiceService } from '../services/invoice.service'
import { PluggyService } from '../services/pluggy.service'
import { PluggyBankSyncService } from '../services/pluggy-bank-sync.service'
import { PluggyWebhookService } from '../services/pluggy-webhook.service'
import { PluggyInvestmentService } from '../services/pluggy-investment.service'
import { RefundService } from '../services/refund.service'
import { CategorizationService } from '../services/categorization.service'
import { InboxService } from '../services/inbox.service'
import { PendingPaymentMatchService } from '../services/pending-payment-match.service'
import { ManualBankMatchService } from '../services/manual-bank-match.service'
import { EventService } from '../services/event.service'
import { AdminService } from '../services/admin.service'
import { CategoryGroupService } from '../services/category-group.service'
import { PlanService } from '../services/plan.service'
import { WishService } from '../services/wish.service'
import { PushService, WebPushSender } from '../services/push.service'
import { NotificationService } from '../services/notification.service'
import { CategoryRuleService } from '../services/category-rule.service'
import { AssistantService } from '../services/assistant.service'
import { AssistantToolbox } from '../assistant/toolbox'
import { defaultRunnerFactory } from '../assistant/runner-factory'
import { listModels } from '../assistant/model-catalog'
import { McpAccessService } from '../services/mcp-access.service'

container.register(TOKENS.AuthService, { useClass: AuthService })
container.register(TOKENS.UserService, { useClass: UserService })
container.register(TOKENS.DataExportService, { useClass: DataExportService })
container.register(TOKENS.RetentionService, { useClass: RetentionService })
container.register(TOKENS.DemoService, { useClass: DemoService })
container.register(TOKENS.CardService, { useClass: CardService })
container.register(TOKENS.CategoryService, { useClass: CategoryService })
container.register(TOKENS.TransactionService, { useClass: TransactionService })
container.register(TOKENS.TransactionImportService, { useClass: TransactionImportService })
container.register(TOKENS.GoalService, { useClass: GoalService })
container.register(TOKENS.SavingsService, { useClass: SavingsService })
container.register(TOKENS.SavingsCompositionService, { useClass: SavingsCompositionService })
container.register(TOKENS.SettingService, { useClass: SettingService })
container.register(TOKENS.StatsService, { useClass: StatsService })
container.register(TOKENS.FamilyAccessService, { useClass: FamilyAccessService })
container.register(TOKENS.FamilyService, { useClass: FamilyService })
container.register(TOKENS.InvoiceService, { useClass: InvoiceService })
container.register(TOKENS.PluggyBankSyncService, { useClass: PluggyBankSyncService })
container.register(TOKENS.RefundService, { useClass: RefundService })
container.register(TOKENS.PluggyService, { useClass: PluggyService })
container.register(TOKENS.PluggyWebhookService, { useClass: PluggyWebhookService })
container.register(TOKENS.PluggyInvestmentService, { useClass: PluggyInvestmentService })
container.register(TOKENS.CategorizationService, { useClass: CategorizationService })
container.register(TOKENS.InboxService, { useClass: InboxService })
container.register(TOKENS.PendingPaymentMatchService, { useClass: PendingPaymentMatchService })
container.register(TOKENS.ManualBankMatchService, { useClass: ManualBankMatchService })
container.register(TOKENS.EventService, { useClass: EventService })
container.register(TOKENS.AdminService, { useClass: AdminService })
container.register(TOKENS.CategoryGroupService, { useClass: CategoryGroupService })
container.register(TOKENS.PlanService, { useClass: PlanService })
container.register(TOKENS.WishService, { useClass: WishService })
// Singleton: configura as chaves VAPID uma vez só.
container.registerSingleton(TOKENS.PushSender, WebPushSender)
container.register(TOKENS.PushService, { useClass: PushService })
container.register(TOKENS.NotificationService, { useClass: NotificationService })
container.register(TOKENS.CategoryRuleService, { useClass: CategoryRuleService })
container.register(TOKENS.AssistantToolbox, { useClass: AssistantToolbox })
container.register(TOKENS.AssistantRunnerFactory, { useValue: defaultRunnerFactory })
container.register(TOKENS.AssistantListModels, { useValue: listModels })
container.register(TOKENS.AssistantService, { useClass: AssistantService })
container.register(TOKENS.McpAccessService, { useClass: McpAccessService })
