import type { ErrorCode, ErrorDetails } from '#shared/constants/error-codes'

export interface HttpErrorResponse {
  statusCode: number
  body: {
    error: {
      code: ErrorCode
      message: string
      details: ErrorDetails
      requestId: string
    }
  }
}

export function toHttpError(_err: unknown, _requestId: string): HttpErrorResponse {
  throw new Error('Not implemented: toHttpError')
}
