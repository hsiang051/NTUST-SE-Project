import { extractApiError } from './api-error'

export function afterSalesError(error: unknown, fallback: string): string {
  return extractApiError(error, fallback)
}
