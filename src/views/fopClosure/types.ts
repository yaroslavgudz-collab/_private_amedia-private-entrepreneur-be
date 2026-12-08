export const InputCodes = {
    Phone: 'phone',
    Email: 'email',
} as const

export type InputCode = (typeof InputCodes)[keyof typeof InputCodes]
