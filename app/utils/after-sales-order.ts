import type { DisputeRuling } from '#shared/types/after-sales'

export function isBeforeDeadline(deadlineIso: string | null, nowMs = Date.now()): boolean {
  if (!deadlineIso) return false
  const parsed = Date.parse(deadlineIso)
  return Number.isFinite(parsed) && nowMs < parsed
}

export function disputeRulingLabel(ruling: DisputeRuling): string {
  switch (ruling) {
    case 'PENDING':
      return '待管理員裁決'
    case 'BUYER_FAVORED':
      return '買家有理（訂單已取消）'
    case 'SELLER_FAVORED':
      return '賣家有理（訂單已完成）'
  }
}

export function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null
  const candidate = err as { statusCode?: unknown, status?: unknown, response?: { status?: unknown } }
  for (const value of [candidate.statusCode, candidate.status, candidate.response?.status]) {
    if (typeof value === 'number' && Number.isInteger(value)) return value
  }
  return null
}
