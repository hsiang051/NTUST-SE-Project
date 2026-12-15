import { describe, it, expect } from 'vitest'
import {
  canTransition,
  assertTransition,
  getAllowedEvents,
  isTerminalStatus,
} from '../../../server/modules/order/order.state-machine'

import type {
  OrderStatus,
  OrderTransitionEvent,
} from '#shared/types/order'

const states: OrderStatus[] = [
  'PENDING_SHIPMENT',
  'SHIPPING',
  'PENDING_CONFIRMATION',
  'DISPUTED',
  'COMPLETED',
  'CANCELLED',
]

const events: OrderTransitionEvent[] = [
  'SHIP',
  'CANCEL_MANUAL',
  'AUTO_CANCEL_EXPIRED',
  'PICKUP',
  'CONFIRM_RECEIPT',
  'AUTO_COMPLETE_EXPIRED',
  'RAISE_DISPUTE',
  'ADJUDICATE_BUYER_FAVORED',
  'ADJUDICATE_SELLER_FAVORED',
]

const validTransitions: Record<OrderStatus, OrderTransitionEvent[]> = {
  PENDING_SHIPMENT: [
    'SHIP',
    'CANCEL_MANUAL',
    'AUTO_CANCEL_EXPIRED',
  ],
  SHIPPING: ['PICKUP'],
  PENDING_CONFIRMATION: [
    'CONFIRM_RECEIPT',
    'AUTO_COMPLETE_EXPIRED',
    'RAISE_DISPUTE',
  ],
  DISPUTED: [
    'ADJUDICATE_BUYER_FAVORED',
    'ADJUDICATE_SELLER_FAVORED',
  ],
  COMPLETED: [],
  CANCELLED: [],
}

describe('[FR-013][FR-014][FR-015][NFR-002][UT-ORD-01] 正常流程訂單狀態轉移', () => {
    it('[FR-013] 允許出貨時 從PENDING_SHIPMENT轉移到SHIPPING', () => {
        expect(canTransition('PENDING_SHIPMENT', 'SHIP')).toBe(true)
        expect(assertTransition('PENDING_SHIPMENT', 'SHIP')).toBe('SHIPPING')
    })
    it('[FR-014] 允許出貨後 從SHIPPING轉移到PENDING_CONFIRMATION', () => {
        expect(canTransition('SHIPPING', 'PICKUP')).toBe(true)
        expect(assertTransition('SHIPPING', 'PICKUP')).toBe('PENDING_CONFIRMATION')
    })
    it('[FR-015] 允許待確認 在確認收貨期限前 從PENDING_CONFIRMATION轉移到COMPLETED', () => {
        expect(canTransition('PENDING_CONFIRMATION', 'CONFIRM_RECEIPT')).toBe(true)
        expect(assertTransition('PENDING_CONFIRMATION', 'CONFIRM_RECEIPT')).toBe('COMPLETED')
    })
    it('[FR-015] 允許待確認 在超過確認收貨期限後 從PENDING_CONFIRMATION轉移到COMPLETED', () => {
        expect(canTransition('PENDING_CONFIRMATION', 'AUTO_COMPLETE_EXPIRED')).toBe(true)
        expect(assertTransition('PENDING_CONFIRMATION', 'AUTO_COMPLETE_EXPIRED')).toBe('COMPLETED')
    })
})

describe('[FR-016][BR-003][BR-005][NFR-002][UT-ORD-01] 異常訂單狀態轉移', () => {
    it('[FR-016] 讓買家在確認期限屆滿前可以手動取消訂單', () => {
        expect(canTransition('PENDING_SHIPMENT', 'CANCEL_MANUAL')).toBe(true)
        expect(assertTransition('PENDING_SHIPMENT', 'CANCEL_MANUAL')).toBe('CANCELLED')
    })
    it('[BR-003] 期限屆滿仍未出貨時，須自動取消訂單', () => {
        expect(canTransition('PENDING_SHIPMENT', 'AUTO_CANCEL_EXPIRED')).toBe(true)
        expect(assertTransition('PENDING_SHIPMENT', 'AUTO_CANCEL_EXPIRED')).toBe('CANCELLED')
    })
    it('[BR-005] 待確認收貨且未提出爭議的訂單，在確認期限屆滿時須自動確認收貨並完成訂單', () => {
        expect(canTransition('PENDING_CONFIRMATION', 'AUTO_COMPLETE_EXPIRED')).toBe(true)
        expect(assertTransition('PENDING_CONFIRMATION', 'AUTO_COMPLETE_EXPIRED')).toBe('COMPLETED')
    })
})

describe('[FR-017][FR-018][BR-008][NFR-002][UT-ORD-01] 爭議訂單狀態轉移', () => {
    it('[FR-017] 讓買家在確認期限屆滿前提出爭議', () => {
        expect(canTransition('PENDING_CONFIRMATION', 'RAISE_DISPUTE')).toBe(true)
        expect(assertTransition('PENDING_CONFIRMATION', 'RAISE_DISPUTE')).toBe('DISPUTED')
    })
    it('[FR-018][BR-008] 讓管理員在爭議訂單中做出裁決，並依裁決結果轉移到CANCELLED或COMPLETED', () => {
        expect(canTransition('DISPUTED', 'ADJUDICATE_BUYER_FAVORED')).toBe(true)
        expect(assertTransition('DISPUTED', 'ADJUDICATE_BUYER_FAVORED')).toBe('CANCELLED')

        expect(canTransition('DISPUTED', 'ADJUDICATE_SELLER_FAVORED')).toBe(true)
        expect(assertTransition('DISPUTED', 'ADJUDICATE_SELLER_FAVORED')).toBe('COMPLETED')
    })
})


describe('[NFR-002][UT-ORD-02] 非法訂單轉移', () => {
  for (const state of states) {
    for (const event of events) {
      if (validTransitions[state].includes(event)) {
        continue
      }

      it(`[NFR-002][UT-ORD-02] ${state} 不允許 ${event}`, () => {
        expect(canTransition(state, event)).toBe(false)

        expect(() => assertTransition(state, event)).toThrow(
          expect.objectContaining({
            httpStatus: 409,
            code: 'INVALID_STATE_TRANSITION',
          }),
        )
      })
    }
  }

  it('[NFR-002][UT-ORD-02] 取消及完成為最終狀態', () => {
    expect(isTerminalStatus('CANCELLED')).toBe(true)
    expect(getAllowedEvents('CANCELLED')).toHaveLength(0)
    expect(isTerminalStatus('COMPLETED')).toBe(true)
    expect(getAllowedEvents('COMPLETED')).toHaveLength(0)
  })
})