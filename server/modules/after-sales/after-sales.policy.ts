import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { OrderAfterSalesContext } from './dispute.service'
import { AppError } from '#shared/constants/error-codes'

export const AfterSalesPolicy = {
  assertCanRaiseDispute(
    actorId: string,
    order: OrderAfterSalesContext,
    receivedAt: Date,
    clock: DeadlineClock,
  ): void {
    if (actorId !== order.buyerId) throw new AppError('FORBIDDEN')
    if (order.status !== 'PENDING_CONFIRMATION') throw new AppError('INVALID_STATE_TRANSITION')
    if (!order.confirmDeadline || !clock.isBeforeDeadline(receivedAt, new Date(order.confirmDeadline))) {
      throw new AppError('DEADLINE_EXPIRED')
    }
  },
}
