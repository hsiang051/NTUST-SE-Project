import type { H3Event } from 'h3'
import type { ErrorCode, ErrorDetails } from '#shared/constants/error-codes'
import { ZodError } from 'zod'
import { AppError, isErrorCode } from '#shared/constants/error-codes'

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

function publicError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err.httpStatus >= 500 ? new AppError(err.code) : err
  }
  if (err instanceof ZodError) {
    const fields = err.issues
      .map(issue => issue.path.map(String).join('.'))
      .filter(path => /^[a-zA-Z_]\w*(?:\.\w+)*$/.test(path))
    return new AppError('VALIDATION_ERROR', undefined, { fields: [...new Set(fields)] })
  }
  // Older domain policies attach a code to Error. Only trust its registered code.
  if (err instanceof Error && 'code' in err && isErrorCode(err.code)) {
    return new AppError(err.code)
  }
  return new AppError('INTERNAL_ERROR')
}

export function toHttpError(err: unknown, requestId: string): HttpErrorResponse {
  const { httpStatus, code, message, details } = publicError(err)
  return {
    statusCode: httpStatus,
    body: { error: { code, message, details, requestId } },
  }
}

export function sendHttpError(event: H3Event, err: unknown): HttpErrorResponse['body'] {
  const { statusCode, body } = toHttpError(err, event.context.requestId)
  if (statusCode >= 500) {
    console.error('API request failed', { requestId: body.error.requestId, code: body.error.code })
  }
  setResponseStatus(event, statusCode)
  return body
}
