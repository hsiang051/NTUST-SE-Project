// SDS Account §4.2. Both the form schemas and the domain policy use these bounds.
export const NICKNAME_MAX_LENGTH = 50
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72
export const PASSWORD_LETTER = /[A-Za-z]/
export const PASSWORD_DIGIT = /[0-9]/

export const ACCOUNT_VERIFICATION_MESSAGES = {
  invalidLink: '驗證連結無效或已過期，請重新寄送驗證信',
  alreadyVerified: '此帳號已完成 Email 驗證',
  resendCooldown: '請於 60 秒後再重新寄送驗證信',
  deliveryUnavailable: '寄信服務暫時無法使用，請稍後再試',
} as const
