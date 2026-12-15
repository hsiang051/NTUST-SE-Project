export function afterSalesError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'data' in error) {
    const response = error.data as { error?: { message?: unknown } } | null
    if (typeof response?.error?.message === 'string') return response.error.message
  }
  return fallback
}
