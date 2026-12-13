import type { DisputeRuling } from '#shared/types/after-sales'
import type { AuthContext } from '#shared/types/auth'
import type { OrderAfterSalesContext } from '#shared/types/order'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import { AppError } from '#shared/constants/error-codes'

export const AfterSalesPolicy = {
  assertActiveActor(actor: AuthContext): void {
    if (!actor.isActive) throw new AppError('ACCOUNT_SUSPENDED')
  },

  assertAdmin(actor: AuthContext): void {
    AfterSalesPolicy.assertActiveActor(actor)
    if (actor.role !== 'ADMIN') throw new AppError('FORBIDDEN')
  },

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

  assertCanSellerRespond(actorId: string, order: OrderAfterSalesContext, ruling: DisputeRuling): void {
    if (actorId !== order.sellerId) throw new AppError('FORBIDDEN')
    if (order.status !== 'DISPUTED' || ruling !== 'PENDING') {
      throw new AppError('INVALID_STATE_TRANSITION')
    }
  },

  assertOrderParticipant(actorId: string, order: OrderAfterSalesContext): void {
    if (actorId !== order.buyerId && actorId !== order.sellerId) throw new AppError('FORBIDDEN')
  },

  assertCanAdjudicate(order: OrderAfterSalesContext, ruling: DisputeRuling): void {
    if (order.status !== 'DISPUTED' || ruling !== 'PENDING') {
      throw new AppError('INVALID_STATE_TRANSITION')
    }
  },

  assertCanSubmitReview(
    actorId: string,
    order: OrderAfterSalesContext,
    receivedAt: Date,
    clock: DeadlineClock,
  ): void {
    AfterSalesPolicy.assertOrderParticipant(actorId, order)
    if (order.status !== 'COMPLETED') throw new AppError('INVALID_STATE_TRANSITION')
    if (!order.reviewDeadline || !clock.isBeforeDeadline(receivedAt, new Date(order.reviewDeadline))) {
      throw new AppError('DEADLINE_EXPIRED')
    }
  },
}
