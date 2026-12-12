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

export class AppError extends Error {
  readonly code: ErrorCode
  readonly httpStatus: number
  readonly details: ErrorDetails

  constructor(code: ErrorCode, message?: string, details?: ErrorDetails)
  constructor(httpStatus: number, code: ErrorCode, message?: string, details?: ErrorDetails)
  constructor(..._args: unknown[]) {
    super()
    throw new Error('Not implemented: AppError')
  }
}
