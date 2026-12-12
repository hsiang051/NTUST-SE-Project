/**
 * Cross-module error code registry aligned with SDS_shared_infra.md §4.3.
 */
export const ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  LISTING_ALREADY_ORDERED: 'LISTING_ALREADY_ORDERED',
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  DEADLINE_EXPIRED: 'DEADLINE_EXPIRED',
  IMAGE_TOO_LARGE: 'IMAGE_TOO_LARGE',
  IMAGE_UNSUPPORTED_FORMAT: 'IMAGE_UNSUPPORTED_FORMAT',
  IMAGE_CORRUPTED: 'IMAGE_CORRUPTED',
  IMAGE_NOT_FOUND: 'IMAGE_NOT_FOUND',
  EXTERNAL_SERVICE_UNAVAILABLE: 'EXTERNAL_SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

export type ErrorDetails = Record<string, unknown> | null

export const ERROR_HTTP_STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  EMAIL_NOT_VERIFIED: 403,
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  LISTING_ALREADY_ORDERED: 409,
  INVALID_STATE_TRANSITION: 409,
  DEADLINE_EXPIRED: 422,
  IMAGE_TOO_LARGE: 413,
  IMAGE_UNSUPPORTED_FORMAT: 422,
  IMAGE_CORRUPTED: 422,
  IMAGE_NOT_FOUND: 422,
  EXTERNAL_SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
} as const satisfies Record<ErrorCode, number>

export const ERROR_MESSAGES = {
  UNAUTHORIZED: '請先登入',
  FORBIDDEN: '你沒有權限執行此操作',
  ACCOUNT_SUSPENDED: '帳號已停用',
  EMAIL_NOT_VERIFIED: '請先完成信箱驗證',
  VALIDATION_ERROR: '請檢查輸入資料',
  NOT_FOUND: '找不到指定的資料',
  CONFLICT: '資料狀態有衝突，請重新確認',
  LISTING_ALREADY_ORDERED: '此刊登已被下單，無法購買',
  INVALID_STATE_TRANSITION: '目前狀態無法執行此操作',
  DEADLINE_EXPIRED: '已超過操作期限，無法執行此操作',
  IMAGE_TOO_LARGE: '單張圖片不得超過 5 MB',
  IMAGE_UNSUPPORTED_FORMAT: '僅支援 JPEG、PNG 或 WebP 圖片',
  IMAGE_CORRUPTED: '圖片已損毀或無法完整解碼',
  IMAGE_NOT_FOUND: '找不到已上傳的圖片，請重新上傳',
  EXTERNAL_SERVICE_UNAVAILABLE: '外部服務暫時無法使用，請稍後再試',
  INTERNAL_ERROR: '系統發生錯誤，請稍後再試',
} as const satisfies Record<ErrorCode, string>

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && Object.hasOwn(ERROR_CODES, value)
}

/** Custom messages and details on client errors are public. Never pass raw SDK exceptions. */
export class AppError extends Error {
  readonly code: ErrorCode
  readonly httpStatus: number
  readonly details: ErrorDetails

  constructor(code: ErrorCode, message?: string, details?: ErrorDetails)
  constructor(httpStatus: number, code: ErrorCode, message?: string, details?: ErrorDetails)
  constructor(
    statusOrCode: number | ErrorCode,
    codeOrMessage?: string,
    messageOrDetails?: string | ErrorDetails,
    details?: ErrorDetails,
  ) {
    const explicitStatus = typeof statusOrCode === 'number'
    const code = explicitStatus ? codeOrMessage : statusOrCode
    if (!isErrorCode(code) || (explicitStatus && statusOrCode !== ERROR_HTTP_STATUS[code])) {
      throw new TypeError('Invalid application error code or HTTP status')
    }
    const message = explicitStatus ? messageOrDetails : codeOrMessage
    super(typeof message === 'string' && message.trim() ? message : ERROR_MESSAGES[code])
    this.name = 'AppError'
    this.code = code
    this.httpStatus = ERROR_HTTP_STATUS[code]
    const extra = explicitStatus ? details : messageOrDetails
    this.details = typeof extra === 'object' ? extra : null
  }
}
