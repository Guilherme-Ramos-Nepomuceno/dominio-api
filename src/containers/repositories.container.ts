import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { UserRepository } from '../repositories/user.repository'
import { DataExportRepository } from '../repositories/data-export.repository'
import { RetentionRepository } from '../repositories/retention.repository'
import { DemoRepository } from '../repositories/demo.repository'
import { CardRepository } from '../repositories/card.repository'
import { CategoryRepository } from '../repositories/category.repository'
import { TransactionRepository } from '../repositories/transaction.repository'
import { GoalRepository } from '../repositories/goal.repository'
import { SavingsRepository } from '../repositories/savings.repository'
import { SavingsCompositionRepository } from '../repositories/savings-composition.repository'
import { SettingRepository } from '../repositories/setting.repository'
import { StatsRepository } from '../repositories/stats.repository'
import { FamilyRepository } from '../repositories/family.repository'
import { InvoiceRepository } from '../repositories/invoice.repository'
import { PluggyRepository } from '../repositories/pluggy.repository'
import { BankSyncRepository } from '../repositories/bank-sync.repository'
import { ProductEventRepository } from '../repositories/product-event.repository'
import { CategoryGroupRepository } from '../repositories/category-group.repository'
import { PlanRepository } from '../repositories/plan.repository'
import { WishRepository } from '../repositories/wish.repository'
import { PushRepository } from '../repositories/push.repository'
import { CategoryRuleRepository, PluggyCategoryMapRepository } from '../repositories/category-rule.repository'
import { AssistantRepository } from '../repositories/assistant.repository'
import { McpRepository } from '../repositories/mcp.repository'

container.registerSingleton(TOKENS.UserRepository, UserRepository)
container.registerSingleton(TOKENS.DataExportRepository, DataExportRepository)
container.registerSingleton(TOKENS.RetentionRepository, RetentionRepository)
container.registerSingleton(TOKENS.DemoRepository, DemoRepository)
container.registerSingleton(TOKENS.CardRepository, CardRepository)
container.registerSingleton(TOKENS.CategoryRepository, CategoryRepository)
container.registerSingleton(TOKENS.TransactionRepository, TransactionRepository)
container.registerSingleton(TOKENS.GoalRepository, GoalRepository)
container.registerSingleton(TOKENS.SavingsRepository, SavingsRepository)
container.registerSingleton(TOKENS.SavingsCompositionRepository, SavingsCompositionRepository)
container.registerSingleton(TOKENS.SettingRepository, SettingRepository)
container.registerSingleton(TOKENS.StatsRepository, StatsRepository)
container.registerSingleton(TOKENS.FamilyRepository, FamilyRepository)
container.registerSingleton(TOKENS.InvoiceRepository, InvoiceRepository)
container.registerSingleton(TOKENS.PluggyRepository, PluggyRepository)
container.registerSingleton(TOKENS.BankSyncRepository, BankSyncRepository)
container.registerSingleton(TOKENS.ProductEventRepository, ProductEventRepository)
container.registerSingleton(TOKENS.CategoryGroupRepository, CategoryGroupRepository)
container.registerSingleton(TOKENS.PlanRepository, PlanRepository)
container.registerSingleton(TOKENS.WishRepository, WishRepository)
container.registerSingleton(TOKENS.PushRepository, PushRepository)
container.registerSingleton(TOKENS.CategoryRuleRepository, CategoryRuleRepository)
container.registerSingleton(TOKENS.PluggyCategoryMapRepository, PluggyCategoryMapRepository)
container.registerSingleton(TOKENS.AssistantRepository, AssistantRepository)
container.registerSingleton(TOKENS.McpRepository, McpRepository)
