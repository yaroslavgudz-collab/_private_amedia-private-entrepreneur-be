import { DSTopGroupItem, SmallIconAtm } from '@diia-inhouse/design-system'

export interface ViewParams {
    title?: string
    isClosed?: boolean
    hasBackIcon?: boolean
    iconRight?: SmallIconAtm
}

export type ViewScreen = DSTopGroupItem[]
