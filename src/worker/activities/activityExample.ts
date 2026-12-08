import { Logger } from '@diia-inhouse/types'

export class ExampleActivities {
    constructor(private readonly logger: Logger) {}

    async exampleActivity(): Promise<void> {
        this.logger.info('Example activity loaded successfully')
    }
}
