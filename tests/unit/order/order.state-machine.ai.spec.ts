/**
 * [FR-013][FR-014][FR-015][FR-016][FR-017][FR-018][BR-003][BR-005][BR-008][NFR-002][UT-ORD-01] Valid 9 order state transitions.
 * [NFR-002][UT-ORD-02] Reject remaining 45 out-of-workflow transitions and verify terminal statuses.
 */
import { describe, expect, it } from 'vitest'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import {
  ORDER_STATUSES,
  ORDER_TRANSITION_EVENTS,
  type OrderStatus,
  type OrderTransitionEvent,
} from '#shared/types/order'
import {
  OrderStateMachine,
  assertTransition,
  canTransition,
  getAllowedEvents,
  isTerminalStatus,
} from '#server/modules/order/order.state-machine'

interface ValidTransitionCase {
  from: OrderStatus
  event: OrderTransitionEvent
  to: OrderStatus
}

// Independent expected transition table from SDS_order.md §3.3 & STS UT-ORD-01/02
const VALID_TRANSITIONS: readonly ValidTransitionCase[] = [
  { from: 'PENDING_SHIPMENT', event: 'SHIP', to: 'SHIPPING' },
  { from: 'PENDING_SHIPMENT', event: 'CANCEL_MANUAL', to: 'CANCELLED' },
  { from: 'PENDING_SHIPMENT', event: 'AUTO_CANCEL_EXPIRED', to: 'CANCELLED' },
  { from: 'SHIPPING', event: 'PICKUP', to: 'PENDING_CONFIRMATION' },
  { from: 'PENDING_CONFIRMATION', event: 'CONFIRM_RECEIPT', to: 'COMPLETED' },
  { from: 'PENDING_CONFIRMATION', event: 'AUTO_COMPLETE_EXPIRED', to: 'COMPLETED' },
  { from: 'PENDING_CONFIRMATION', event: 'RAISE_DISPUTE', to: 'DISPUTED' },
  { from: 'DISPUTED', event: 'ADJUDICATE_BUYER_FAVORED', to: 'CANCELLED' },
  { from: 'DISPUTED', event: 'ADJUDICATE_SELLER_FAVORED', to: 'COMPLETED' },
] as const

const VALID_KEY_SET = new Set(VALID_TRANSITIONS.map(t => `${t.from}:${t.event}`))

const INVALID_TRANSITIONS = ORDER_STATUSES.flatMap(from =>
  ORDER_TRANSITION_EVENTS
    .filter(event => !VALID_KEY_SET.has(`${from}:${event}`))
    .map(event => ({ from, event })),
)

const EXPECTED_ALLOWED_BY_STATUS: Record<OrderStatus, readonly OrderTransitionEvent[]> = {
  PENDING_SHIPMENT: ['SHIP', 'CANCEL_MANUAL', 'AUTO_CANCEL_EXPIRED'],
  SHIPPING: ['PICKUP'],
  PENDING_CONFIRMATION: ['CONFIRM_RECEIPT', 'AUTO_COMPLETE_EXPIRED', 'RAISE_DISPUTE'],
  DISPUTED: ['ADJUDICATE_BUYER_FAVORED', 'ADJUDICATE_SELLER_FAVORED'],
  COMPLETED: [],
  CANCELLED: [],
}

describe('[FR-013][FR-014][FR-015][FR-016][FR-017][FR-018][BR-003][BR-005][BR-008][NFR-002][UT-ORD-01] OrderStateMachine 九組合法轉移', () => {
  it('[FR-013][FR-014][FR-015][NFR-002][UT-ORD-01] 依序通過 SHIP → PICKUP → CONFIRM_RECEIPT 正常履約主線', () => {
    expect(canTransition('PENDING_SHIPMENT', 'SHIP')).toBe(true)
    const shipping = assertTransition('PENDING_SHIPMENT', 'SHIP')
    expect(shipping).toBe('SHIPPING')

    expect(canTransition(shipping, 'PICKUP')).toBe(true)
    const pendingConfirm = assertTransition(shipping, 'PICKUP')
    expect(pendingConfirm).toBe('PENDING_CONFIRMATION')

    expect(canTransition(pendingConfirm, 'CONFIRM_RECEIPT')).toBe(true)
    const completed = assertTransition(pendingConfirm, 'CONFIRM_RECEIPT')
    expect(completed).toBe('COMPLETED')
  })

  it('[FR-016][BR-003][BR-005][NFR-002][UT-ORD-01] 待出貨測主動與逾期取消轉 CANCELLED，待確認測逾期自動完成轉 COMPLETED', () => {
    expect(canTransition('PENDING_SHIPMENT', 'CANCEL_MANUAL')).toBe(true)
    expect(assertTransition('PENDING_SHIPMENT', 'CANCEL_MANUAL')).toBe('CANCELLED')

    expect(canTransition('PENDING_SHIPMENT', 'AUTO_CANCEL_EXPIRED')).toBe(true)
    expect(assertTransition('PENDING_SHIPMENT', 'AUTO_CANCEL_EXPIRED')).toBe('CANCELLED')

    expect(canTransition('PENDING_CONFIRMATION', 'AUTO_COMPLETE_EXPIRED')).toBe(true)
    expect(assertTransition('PENDING_CONFIRMATION', 'AUTO_COMPLETE_EXPIRED')).toBe('COMPLETED')
  })

  it('[FR-017][FR-018][BR-008][NFR-002][UT-ORD-01] 待確認提爭議轉 DISPUTED，買賣雙方裁決分支轉 CANCELLED 或 COMPLETED 且總合法組合為 9 組', () => {
    expect(VALID_TRANSITIONS).toHaveLength(9)

    expect(canTransition('PENDING_CONFIRMATION', 'RAISE_DISPUTE')).toBe(true)
    const disputed = assertTransition('PENDING_CONFIRMATION', 'RAISE_DISPUTE')
    expect(disputed).toBe('DISPUTED')

    expect(canTransition(disputed, 'ADJUDICATE_BUYER_FAVORED')).toBe(true)
    expect(assertTransition(disputed, 'ADJUDICATE_BUYER_FAVORED')).toBe('CANCELLED')

    expect(canTransition(disputed, 'ADJUDICATE_SELLER_FAVORED')).toBe(true)
    expect(assertTransition(disputed, 'ADJUDICATE_SELLER_FAVORED')).toBe('COMPLETED')

    for (const { from, event, to } of VALID_TRANSITIONS) {
      expect(OrderStateMachine.canTransition(from, event)).toBe(true)
      expect(OrderStateMachine.assertTransition(from, event)).toBe(to)
    }

    for (const status of ['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED'] as const) {
      expect(isTerminalStatus(status)).toBe(false)
      expect(new Set(getAllowedEvents(status))).toStrictEqual(new Set(EXPECTED_ALLOWED_BY_STATUS[status]))
      expect(getAllowedEvents(status)).toHaveLength(EXPECTED_ALLOWED_BY_STATUS[status].length)
    }
  })
})

describe('[NFR-002][UT-ORD-02] OrderStateMachine 拒絕其餘 45 組狀態事件與終態檢核', () => {
  it.each(INVALID_TRANSITIONS)(
    '[NFR-002][UT-ORD-02] 拒絕 $from 接收 $event 並拋出 409 INVALID_STATE_TRANSITION（共 45 組）',
    ({ from, event }) => {
      expect(INVALID_TRANSITIONS).toHaveLength(45)
      expect(canTransition(from, event)).toBe(false)

      let caught: unknown
      try {
        assertTransition(from, event)
      }
      catch (err) {
        caught = err
      }

      expect(caught).toBeInstanceOf(AppError)
      expect(caught).toMatchObject({
        httpStatus: 409,
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
      })
    },
  )

  it('[NFR-002][UT-ORD-02] COMPLETED 與 CANCELLED 為終態且無任何可用事件', () => {
    for (const terminalStatus of ['COMPLETED', 'CANCELLED'] as const) {
      expect(isTerminalStatus(terminalStatus)).toBe(true)
      expect(OrderStateMachine.isTerminalStatus(terminalStatus)).toBe(true)
      expect(getAllowedEvents(terminalStatus)).toStrictEqual([])
      expect(OrderStateMachine.getAllowedEvents(terminalStatus)).toStrictEqual([])
    }
  })
})
