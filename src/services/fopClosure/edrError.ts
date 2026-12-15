import { EdrRegistrationMessage, EdrRegistrationMessageLevels } from '#providers/edr/types.js'

export default class FopClosureEdrErrorService {
    private readonly errorLevelsByPriority: string[] = [
        EdrRegistrationMessageLevels.Error,
        EdrRegistrationMessageLevels.Warning,
        EdrRegistrationMessageLevels.Info,
    ]

    getPrimaryError(errors: EdrRegistrationMessage[]): EdrRegistrationMessage | undefined {
        let primaryError: EdrRegistrationMessage | undefined

        for (const error of errors) {
            if (!primaryError || this.getLevelPriority(error.level) < this.getLevelPriority(primaryError.level)) {
                primaryError = error
            }
        }

        return primaryError
    }

    private getLevelPriority(level: EdrRegistrationMessage['level']): number {
        const priority = level ? this.errorLevelsByPriority.indexOf(level.toUpperCase()) : -1

        return priority === -1 ? this.errorLevelsByPriority.length : priority
    }
}
