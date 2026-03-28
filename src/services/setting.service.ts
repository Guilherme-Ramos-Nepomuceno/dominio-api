import { injectable, inject } from 'tsyringe'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { ISettingUseCase, UpdateSettingDTO } from '../types/usecases/setting.usecase'
import { TOKENS } from '../containers/constants'
import { Setting } from '@prisma/client'

@injectable()
export class SettingService implements ISettingUseCase {
    constructor(
        @inject(TOKENS.SettingRepository)
        private settingRepository: ISettingRepository,
    ) { }

    async get(userId: string): Promise<Setting> {
        const setting = await this.settingRepository.findByUserId(userId)
        if (!setting) {
            // Cria settings padrão se não existem
            return this.settingRepository.upsert(userId, {})
        }
        return setting
    }

    async upsert(userId: string, data: any) {
        return this.settingRepository.upsert(userId, data)
    }
}
