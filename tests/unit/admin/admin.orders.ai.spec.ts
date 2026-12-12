/** [FR-022][NFR-002][NFR-009][UT-ADM-06] Read-only orders. */
import { describe, expect, it } from 'vitest'
import { actor, id, order, recipient, setup } from './admin.fixtures'

describe('[FR-022][NFR-002][NFR-009][UT-ADM-06] ordinary order reads', () => {
  it('[FR-022][NFR-009][UT-ADM-06] never emits recipient fields or calls the sensitive operation', async () => {
    const ctx = setup()
    const unsafe = { ...order, recipientPii: recipient, isRecipientPiiMasked: false, recipientPhone: 'SYNTHETIC' }
    ctx.order.listOrdersForAdmin.mockResolvedValue({ items: [unsafe], total: 1 })
    ctx.order.getOrderDetailForAdmin.mockResolvedValue(unsafe)
    const { listingId, buyerId, sellerId, status, closingPrice, createdAt } = order
    expect(await ctx.handlers.listOrders(ctx.event)).toStrictEqual({
      items: [{ id, listingId, buyerId, sellerId, status, closingPrice, createdAt }], total: 1,
    })
    expect(await ctx.handlers.getOrder(ctx.event)).toStrictEqual(order)
    expect(ctx.order.getOrderDetailForAdmin).toHaveBeenCalledExactlyOnceWith(actor, id)
    expect(ctx.order.getRecipientPiiForAdmin).not.toHaveBeenCalled()
  })

  it('[FR-022][NFR-002][UT-ADM-06] exposes only three order operations, no direct status change', () => {
    const { handlers } = setup()
    expect(Object.keys(handlers).filter(name => /order|recipient/i.test(name)).sort())
      .toEqual(['getOrder', 'listOrders', 'viewRecipientPii'])
  })
})
