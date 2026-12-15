/** Extract standardized API error message from FetchError payloads. */
export function extractApiError(err: unknown, fallback = '操作失敗，請稍後再試'): string {
  if (typeof err === 'object' && err !== null) {
    const candidate = err as {
      data?: { error?: { message?: unknown } }
      response?: { _data?: { error?: { message?: unknown } } }
    }
    const rawMessage = candidate.data?.error?.message ?? candidate.response?._data?.error?.message
    if (typeof rawMessage === 'string' && rawMessage.trim().length > 0) {
      return rawMessage
    }
  }
  return fallback
}
