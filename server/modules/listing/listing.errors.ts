import type { ErrorCode } from '#shared/constants/error-codes'

export interface ListingDomainError extends Error {
  statusCode: number
  code: ErrorCode
  details?: Record<string, unknown>
}

export function createListingError(
  statusCode: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ListingDomainError {
  return Object.assign(new Error(message), {
    name: 'ListingDomainError',
    statusCode,
    code,
    ...(details !== undefined ? { details } : {}),
  })
}
