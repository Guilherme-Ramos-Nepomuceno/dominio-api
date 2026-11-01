import { injectable, inject } from 'tsyringe'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { ISettingUseCase, UpdateSettingDTO } from '../types/usecases/setting.usecase'
import { TOKENS } from '../containers/constants'
import { Setting } from '@prisma/client'
import { normalizeNotificationPrefs } from '../utils/notification-prefs'

// notificationPrefs sempre completo na resposta (nulo no banco = tudo ligado).
function withPrefs(setting: Setting): Setting {
    return { ...setting, notificationPrefs: normalizeNotificationPrefs(setting.notificationPrefs) as any }
}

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
            return withPrefs(await this.settingRepository.upsert(userId, {}))
        }
        return withPrefs(setting)
    }

    async upsert(userId: string, data: UpdateSettingDTO) {
        const { notificationPrefs, ...rest } = data
        const payload: any = { ...rest }
        // Mescla com o que já está salvo — o front pode mandar só um aviso.
        if (notificationPrefs) {
            const current = await this.settingRepository.findByUserId(userId)
            payload.notificationPrefs = { ...normalizeNotificationPrefs(current?.notificationPrefs), ...notificationPrefs }
        }
        return withPrefs(await this.settingRepository.upsert(userId, payload))
    }
}
