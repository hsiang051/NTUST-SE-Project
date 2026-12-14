import { AppError, type ErrorCode } from '#shared/constants/error-codes'

export interface ListingDomainError extends AppError {
  statusCode: number
}

export function createListingError(
  statusCode: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ListingDomainError {
  return Object.assign(
    new AppError(statusCode, code, message, details ?? null),
    { statusCode },
  )
}
