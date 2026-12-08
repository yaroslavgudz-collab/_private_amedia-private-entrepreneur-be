import { ViewParams, ViewScreen } from './types.js'

export class SharedProcessCodeView {
    toScreen({ processCode }: ViewParams): ViewScreen {
        return { topGroup: [], body: [], centeredBody: [], bottomGroup: [], processCode }
    }
}
