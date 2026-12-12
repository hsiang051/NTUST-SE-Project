import { ERROR_CODES } from '#shared/constants/error-codes'
import type { AdminActor } from './admin.contracts'

export function assertActiveAdmin(actor: AdminActor) {
  if (!actor.isActive) {
    throw Object.assign(new Error('帳號已停用'), { code: ERROR_CODES.ACCOUNT_SUSPENDED })
  }
  if (actor.role !== 'ADMIN') {
    throw Object.assign(new Error('需要管理員權限'), { code: ERROR_CODES.FORBIDDEN })
  }
}

export function assertDisputeOrder(disputeOrderId: string, orderId: string) {
  if (disputeOrderId !== orderId) {
    throw Object.assign(new Error('找不到相關爭議'), { code: ERROR_CODES.NOT_FOUND })
  }
}
