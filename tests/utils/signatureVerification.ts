import { AppConfig } from '#configs/config.types.js'

export async function withSkippedSignatureVerification<T>(config: AppConfig, fn: () => Promise<T>): Promise<T> {
    const { signature } = config.fopClosure
    const { skipSignatureVerification } = signature

    signature.skipSignatureVerification = true

    try {
        return await fn()
    } finally {
        signature.skipSignatureVerification = skipSignatureVerification
    }
}
