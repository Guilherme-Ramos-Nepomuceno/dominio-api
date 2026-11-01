import { injectable, inject } from 'tsyringe'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { ISettingUseCase, UpdateSettingDTO } from '../types/usecases/setting.usecase'
import { TOKENS } from '../containers/constants'
import { Setting } from '@prisma/client'
import { normalizeNotificationPrefs } from '../utils/notification-prefs'

// notificationPrefs sempre completo na resposta (nulo no banco = tudo ligado).
function withPrefs(setting: Setting, prefs: unknown): Setting {
    return { ...setting, notificationPrefs: normalizeNotificationPrefs(prefs) as any }
}

@injectable()
export class SettingService implements ISettingUseCase {
    constructor(
        @inject(TOKENS.SettingRepository)
        private settingRepository: ISettingRepository,
    ) { }

    // Preferências de notificação são da PESSOA (baseUserId — quem fez login
    // e é dono das inscrições push), não da conta ativa: operando na conta do
    // casal (x-account-id), o resto das configurações é do casal, mas os
    // avisos continuam lidos/gravados no Setting pessoal.
    private async prefsOf(baseUserId: string, activeSetting: Setting | null, activeUserId: string): Promise<unknown> {
        if (baseUserId === activeUserId) return activeSetting?.notificationPrefs
        const base = await this.settingRepository.findByUserId(baseUserId)
        return base?.notificationPrefs
    }

    async get(userId: string, baseUserId: string = userId): Promise<Setting> {
        let setting = await this.settingRepository.findByUserId(userId)
        if (!setting) {
            // Cria settings padrão se não existem
            setting = await this.settingRepository.upsert(userId, {})
        }
        return withPrefs(setting, await this.prefsOf(baseUserId, setting, userId))
    }

    async upsert(userId: string, data: UpdateSettingDTO, baseUserId: string = userId) {
        const { notificationPrefs, ...rest } = data
        const payload: any = { ...rest }

        if (notificationPrefs) {
            // Mescla com o que já está salvo — o front pode mandar só um aviso.
            const current = await this.settingRepository.findByUserId(baseUserId)
            const merged = { ...normalizeNotificationPrefs(current?.notificationPrefs), ...notificationPrefs }
            if (baseUserId === userId) {
                payload.notificationPrefs = merged
            } else {
                await this.settingRepository.upsert(baseUserId, { notificationPrefs: merged })
            }
        }

        const setting = await this.settingRepository.upsert(userId, payload)
        return withPrefs(setting, await this.prefsOf(baseUserId, setting, userId))
    }
}
