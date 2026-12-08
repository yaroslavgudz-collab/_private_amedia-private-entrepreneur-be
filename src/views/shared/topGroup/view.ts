import { Icon } from '@diia-inhouse/design-system'

import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import { LocalesCommon } from '#views/types.js'

import { ViewParams, ViewScreen } from './types.js'

export class SharedTopGroupView {
    constructor(private readonly localesCommon: LocalesCommon) {}

    toScreen({ title, isClosed = true, hasBackIcon = true, iconRight }: ViewParams = {}): ViewScreen {
        return [
            {
                navigationPanelMlcV2: {
                    ...(title && { title }),
                    isClosed,
                    ...(hasBackIcon && {
                        iconLeft: {
                            code: Icon.back,
                            accessibilityDescription: this.localesCommon('topGroup.navigationPanelMlcV2.iconAtm.accessibilityDescription'),
                            action: { type: ActionTypes.Back },
                        },
                    }),
                    ...(iconRight && { iconRight }),
                    componentId: 'navigation_panel',
                },
            },
        ]
    }
}
