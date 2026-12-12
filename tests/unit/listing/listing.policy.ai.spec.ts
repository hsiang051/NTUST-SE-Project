/** [FR-005][BR-013][UT-LST-01] Four listing statuses and seller allowed action matrix. */
import { describe, expect, it } from 'vitest'
import { ERROR_CODES } from '#shared/constants/error-codes'
import type { ListingAction, ListingStatus } from '#shared/types/listing'
import { ListingPolicy } from '#server/modules/listing/listing.policy'

describe('[FR-005][BR-013][UT-LST-01] ListingPolicy 四狀態賣家操作矩陣', () => {
  const matrix: ReadonlyArray<{
    status: ListingStatus
    action: ListingAction
    allowed: boolean
  }> = [
    { status: 'ACTIVE', action: 'EDIT', allowed: true },
    { status: 'ACTIVE', action: 'DELIST', allowed: true },
    { status: 'ACTIVE', action: 'RELIST', allowed: false },
    { status: 'INACTIVE', action: 'EDIT', allowed: true },
    { status: 'INACTIVE', action: 'DELIST', allowed: false },
    { status: 'INACTIVE', action: 'RELIST', allowed: true },
    { status: 'LOCKED', action: 'EDIT', allowed: false },
    { status: 'LOCKED', action: 'DELIST', allowed: false },
    { status: 'LOCKED', action: 'RELIST', allowed: false },
    { status: 'SOLD', action: 'EDIT', allowed: false },
    { status: 'SOLD', action: 'DELIST', allowed: false },
    { status: 'SOLD', action: 'RELIST', allowed: false },
  ]

  const allowedCases = matrix.filter(cell => cell.allowed)
  const rejectedCases = matrix.filter(cell => !cell.allowed)

  it.each(allowedCases)(
    '[FR-005][BR-013][UT-LST-01] 允許 $status 狀態執行 $action（合計 12 格矩陣）',
    ({ status, action }) => {
      expect(matrix).toHaveLength(12)
      expect(ListingPolicy.canPerformAction(action, status)).toBe(true)
      expect(() => ListingPolicy.assertAllowedAction(action, status)).not.toThrow()
    },
  )

  it.each(rejectedCases)(
    '[FR-005][BR-013][UT-LST-01] 拒絕 $status 狀態執行 $action 並回報 409 INVALID_STATE_TRANSITION',
    ({ status, action }) => {
      expect(ListingPolicy.canPerformAction(action, status)).toBe(false)
      expect(() => ListingPolicy.assertAllowedAction(action, status)).toThrowError(
        expect.objectContaining({
          statusCode: 409,
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
        }),
      )
    },
  )
})
