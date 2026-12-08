import { DesignSystemResponse } from '#generated/index.js'

export function getExpectedProcessCodeView(processCode: number): DesignSystemResponse {
    return {
        topGroup: [],
        body: [],
        centeredBody: [],
        bottomGroup: [],
        processCode,
    }
}
