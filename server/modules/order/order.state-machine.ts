import type { OrderStatus, OrderTransitionEvent } from '#shared/types/order'

export function canTransition(_from: OrderStatus, _event: OrderTransitionEvent): boolean {
  throw new Error('Not implemented')
}

export function assertTransition(_from: OrderStatus, _event: OrderTransitionEvent): OrderStatus {
  throw new Error('Not implemented')
}

export function getAllowedEvents(_status: OrderStatus): readonly OrderTransitionEvent[] {
  throw new Error('Not implemented')
}

export function isTerminalStatus(_status: OrderStatus): boolean {
  throw new Error('Not implemented')
}

export const OrderStateMachine = {
  canTransition,
  assertTransition,
  getAllowedEvents,
  isTerminalStatus,
}
