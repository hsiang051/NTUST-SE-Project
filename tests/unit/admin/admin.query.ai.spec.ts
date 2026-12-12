/** [FR-020][FR-021][FR-022][FR-023][UT-ADM-02] Pagination and safe projections. */
import { describe, expect, it } from 'vitest'
import { actor, dispute, failure, id, listing, order, otherId, setup, user } from './admin.fixtures'

const resources = [
  ['listUsers', 'getUser', 'listUsersForAdmin', 'getUserForAdmin', user,
    ['id', 'nickname', 'role', 'isActive', 'registeredAt', 'deletedAt']],
  ['listListings', 'getListing', 'listListingsForAdmin', 'getListingForAdmin', listing,
    ['id', 'bookId', 'title', 'sellerId', 'price', 'status', 'createdAt']],
  ['listOrders', 'getOrder', 'listOrdersForAdmin', 'getOrderDetailForAdmin', order,
    ['id', 'listingId', 'buyerId', 'sellerId', 'status', 'closingPrice', 'createdAt']],
  ['listDisputes', 'getDispute', 'listDisputesForAdmin', 'getDisputeForAdmin', dispute,
    ['id', 'orderId', 'ruling', 'createdAt']],
] as const

describe.each(resources)('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] %s',
  (list, get, listOp, getOp, detail, fields) => {
    const summary = Object.fromEntries(Object.entries(detail).filter(([key]) => fields.some(field => field === key)))

    it.each([
      [{}, 1, 20], [{ page: '2', pageSize: '1' }, 2, 1], [{ pageSize: '50' }, 1, 50],
      [{ page: '9' }, 9, 20],
    ] as const)('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] query %j preserves stable page order and total',
      async (query, page, pageSize) => {
        const ctx = setup({ query })
        const source = { ...ctx.account, ...ctx.listing, ...ctx.order, ...ctx.disputes }
        const call = source[listOp]
        const items = [{ ...summary, id: otherId }, { ...summary, id }].slice((page - 1) * pageSize, page * pageSize)
        call.mockResolvedValue({ items: items.map(item => ({ ...item, internal: true })), total: 2 })
        expect(await ctx.handlers[list](ctx.event)).toStrictEqual({ items, total: 2 })
        expect(call).toHaveBeenCalledExactlyOnceWith(actor, { page, pageSize })
      })

    it('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] only exposes detail fields, including nullable email', async () => {
      const ctx = setup({ id: detail.id })
      const source = { ...ctx.account, ...ctx.listing, ...ctx.order, ...ctx.disputes }
      const call = source[getOp]
      call.mockResolvedValue({ ...detail, internal: true })
      expect(await ctx.handlers[get](ctx.event)).toStrictEqual(detail)
      expect(call).toHaveBeenCalledExactlyOnceWith(actor, detail.id)
    })

    it.each([
      { page: '0' }, { pageSize: '51' }, { page: ['1', '1'] }, { pageSize: ['5', '8'] },
      { page: '' }, { page: '1.5' }, { page: '1e2' }, { page: ' 1' }, { page: '9007199254740991' }, { actorId: id },
    ])('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] rejects query %j before delegation', async (query) => {
      const ctx = setup({ query })
      await expect(ctx.handlers[list](ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
      expect(ctx.createService).not.toHaveBeenCalled()
    })

    it('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] rejects malformed UUID before lookup', async () => {
      const ctx = setup({ id: 'bad-id' })
      await expect(ctx.handlers[get](ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
      expect(ctx.createService).not.toHaveBeenCalled()
    })

    it('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] preserves NOT_FOUND for missing UUID', async () => {
      const ctx = setup()
      const source = { ...ctx.account, ...ctx.listing, ...ctx.order, ...ctx.disputes }
      const call = source[getOp]
      call.mockRejectedValue(failure('NOT_FOUND'))
      await expect(ctx.handlers[get](ctx.event)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })
  })
