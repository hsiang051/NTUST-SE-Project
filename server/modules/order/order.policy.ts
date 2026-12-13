import type { DeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import type {
  OrderDeadlineStage,
  OrderPiiAccessSubject,
  OrderPiiMaskSubject,
  OrderViewerRole,
  RecipientPiiDto,
} from '#shared/types/order'

export function assertWithinDeadline(
  _clock: Pick<DeadlineClock, 'isBeforeDeadline'>,
  _now: Date,
  _deadline: Date,
  _stage: OrderDeadlineStage,
): void {
  throw new Error('Not implemented')
}

export function canViewRecipientPii(
  _viewerRole: OrderViewerRole,
  _viewerId: string,
  _order: OrderPiiAccessSubject,
): boolean {
  throw new Error('Not implemented')
}

export function maskRecipientPii(
  _viewerRole: OrderViewerRole,
  _viewerId: string,
  _order: OrderPiiMaskSubject,
): RecipientPiiDto | null {
  throw new Error('Not implemented')
}

export const OrderPolicy = {
  assertWithinDeadline,
  canViewRecipientPii,
  maskRecipientPii,
}
