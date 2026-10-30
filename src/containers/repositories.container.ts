import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { UserRepository } from '../repositories/user.repository'
import { CardRepository } from '../repositories/card.repository'
import { CategoryRepository } from '../repositories/category.repository'
import { TransactionRepository } from '../repositories/transaction.repository'
import { GoalRepository } from '../repositories/goal.repository'
import { SavingsRepository } from '../repositories/savings.repository'
import { SettingRepository } from '../repositories/setting.repository'
import { StatsRepository } from '../repositories/stats.repository'
import { FamilyRepository } from '../repositories/family.repository'
import { InvoiceRepository } from '../repositories/invoice.repository'
import { PluggyRepository } from '../repositories/pluggy.repository'
import { ProductEventRepository } from '../repositories/product-event.repository'

container.registerSingleton(TOKENS.UserRepository, UserRepository)
container.registerSingleton(TOKENS.CardRepository, CardRepository)
container.registerSingleton(TOKENS.CategoryRepository, CategoryRepository)
container.registerSingleton(TOKENS.TransactionRepository, TransactionRepository)
container.registerSingleton(TOKENS.GoalRepository, GoalRepository)
container.registerSingleton(TOKENS.SavingsRepository, SavingsRepository)
container.registerSingleton(TOKENS.SettingRepository, SettingRepository)
container.registerSingleton(TOKENS.StatsRepository, StatsRepository)
container.registerSingleton(TOKENS.FamilyRepository, FamilyRepository)
container.registerSingleton(TOKENS.InvoiceRepository, InvoiceRepository)
container.registerSingleton(TOKENS.PluggyRepository, PluggyRepository)
container.registerSingleton(TOKENS.ProductEventRepository, ProductEventRepository)
