import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import type { OrderStatus, OrderTransitionEvent } from '#shared/types/order'

const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderTransitionEvent, OrderStatus>>> = {
  PENDING_SHIPMENT: {
    SHIP: 'SHIPPING',
    CANCEL_MANUAL: 'CANCELLED',
    AUTO_CANCEL_EXPIRED: 'CANCELLED',
  },
  SHIPPING: {
    PICKUP: 'PENDING_CONFIRMATION',
  },
  PENDING_CONFIRMATION: {
    CONFIRM_RECEIPT: 'COMPLETED',
    AUTO_COMPLETE_EXPIRED: 'COMPLETED',
    RAISE_DISPUTE: 'DISPUTED',
  },
  DISPUTED: {
    ADJUDICATE_BUYER_FAVORED: 'CANCELLED',
    ADJUDICATE_SELLER_FAVORED: 'COMPLETED',
  },
  COMPLETED: {},
  CANCELLED: {},
}

const ALLOWED_EVENTS: Record<OrderStatus, readonly OrderTransitionEvent[]> = {
  PENDING_SHIPMENT: ['SHIP', 'CANCEL_MANUAL', 'AUTO_CANCEL_EXPIRED'],
  SHIPPING: ['PICKUP'],
  PENDING_CONFIRMATION: ['CONFIRM_RECEIPT', 'AUTO_COMPLETE_EXPIRED', 'RAISE_DISPUTE'],
  DISPUTED: ['ADJUDICATE_BUYER_FAVORED', 'ADJUDICATE_SELLER_FAVORED'],
  COMPLETED: [],
  CANCELLED: [],
}

export function canTransition(from: OrderStatus, event: OrderTransitionEvent): boolean {
  return TRANSITIONS[from][event] !== undefined
}

export function assertTransition(from: OrderStatus, event: OrderTransitionEvent): OrderStatus {
  const next = TRANSITIONS[from][event]
  if (!next) {
    throw new AppError(
      409,
      ERROR_CODES.INVALID_STATE_TRANSITION,
      '目前訂單或刊登狀態不允許執行此操作',
    )
  }
  return next
}

export function getAllowedEvents(status: OrderStatus): readonly OrderTransitionEvent[] {
  return ALLOWED_EVENTS[status]
}

export function isTerminalStatus(status: OrderStatus): boolean {
  return ALLOWED_EVENTS[status].length === 0
}

export const OrderStateMachine = {
  canTransition,
  assertTransition,
  getAllowedEvents,
  isTerminalStatus,
}
