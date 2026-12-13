import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import type { DeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import type {
  OrderDeadlineStage,
  OrderPiiAccessSubject,
  OrderPiiMaskSubject,
  OrderStatus,
  OrderViewerRole,
  RecipientPiiDto,
} from '#shared/types/order'

const SELLER_PII_VISIBLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PENDING_SHIPMENT',
  'SHIPPING',
  'PENDING_CONFIRMATION',
])

export function assertWithinDeadline(
  clock: Pick<DeadlineClock, 'isBeforeDeadline'>,
  now: Date,
  deadline: Date,
  stage: OrderDeadlineStage,
): void {
  if (!clock.isBeforeDeadline(now, deadline)) {
    throw new AppError(422, ERROR_CODES.DEADLINE_EXPIRED, undefined, { stage })
  }
}

export function canViewRecipientPii(
  viewerRole: OrderViewerRole,
  viewerId: string,
  order: OrderPiiAccessSubject,
): boolean {
  if (viewerRole === 'BUYER' && viewerId === order.buyerId) {
    return true
  }
  if (viewerRole === 'SELLER' && viewerId === order.sellerId) {
    return SELLER_PII_VISIBLE_STATUSES.has(order.status)
  }
  return false
}

export function maskRecipientPii(
  viewerRole: OrderViewerRole,
  viewerId: string,
  order: OrderPiiMaskSubject,
): RecipientPiiDto | null {
  if (!canViewRecipientPii(viewerRole, viewerId, order) || !order.recipientPii) {
    return null
  }
  const pii = order.recipientPii
  return {
    deliveryType: pii.deliveryType,
    recipientName: pii.recipientName,
    recipientPhone: pii.recipientPhone,
    recipientAddress: pii.deliveryType === 'HOME_DELIVERY' ? pii.recipientAddress : null,
    storeChain: pii.deliveryType === 'CONVENIENCE_STORE' ? pii.storeChain : null,
    storeName: pii.deliveryType === 'CONVENIENCE_STORE' ? pii.storeName : null,
  }
}

export const OrderPolicy = {
  assertWithinDeadline,
  canViewRecipientPii,
  maskRecipientPii,
}
