/** [FR-022][NFR-009][NFR-006][UT-ADM-07] Explicit audited recipient access. */
import { describe, expect, it } from 'vitest'
import { actor, dispute, disputeId, failure, id, otherId, recipient, setup } from './admin.fixtures'

describe('[FR-022][NFR-009][NFR-006][UT-ADM-07] verified recipient context', () => {
  it.each([{ context: 'ORDER' }, { context: 'DISPUTE', disputeId }])(
    '[FR-022][NFR-009][UT-ADM-07] validates %j on the server and prevents caching', async (body) => {
      const ctx = setup({ body })
      ctx.disputes.getDisputeForAdmin.mockResolvedValue(dispute)
      ctx.order.getRecipientPiiForAdmin.mockResolvedValue({ ...recipient, internal: true })
      expect(await ctx.handlers.viewRecipientPii(ctx.event)).toStrictEqual(recipient)
      if (body.context === 'DISPUTE') {
        expect(ctx.disputes.getDisputeForAdmin).toHaveBeenCalledExactlyOnceWith(actor, disputeId)
        expect(ctx.disputes.getDisputeForAdmin).toHaveBeenCalledBefore(ctx.order.getRecipientPiiForAdmin)
      }
      else {
        expect(ctx.disputes.getDisputeForAdmin).not.toHaveBeenCalled()
      }
      expect(ctx.order.getRecipientPiiForAdmin).toHaveBeenCalledExactlyOnceWith(actor, id, { ...body, orderId: id })
      expect(ctx.header).toHaveBeenCalledWith(ctx.event, 'Cache-Control', 'private, no-store')
    },
  )

  it.each([
    {}, { context: 'DISPUTE' }, { context: 'DISPUTE', disputeId: 'invalid' },
    { context: 'ORDER', disputeId }, { context: 'ORDER', orderId: otherId }, { context: 'OTHER' },
  ])('[NFR-009][UT-ADM-07] rejects malformed %j', async (body) => {
    const ctx = setup({ body })
    await expect(ctx.handlers.viewRecipientPii(ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(ctx.order.getRecipientPiiForAdmin).not.toHaveBeenCalled()
    expect(ctx.disputes.getDisputeForAdmin).not.toHaveBeenCalled()
  })

  it.each(['missing', 'unrelated'])('[NFR-009][UT-ADM-07] %s dispute stops before PII', async (scenario) => {
    const ctx = setup({ body: { context: 'DISPUTE', disputeId } })
    if (scenario === 'missing') ctx.disputes.getDisputeForAdmin.mockRejectedValue(failure('NOT_FOUND'))
    else ctx.disputes.getDisputeForAdmin.mockResolvedValue({ ...dispute, orderId: otherId })
    await expect(ctx.handlers.viewRecipientPii(ctx.event)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(ctx.order.getRecipientPiiForAdmin).not.toHaveBeenCalled()
  })

  it('[NFR-006][NFR-009][UT-ADM-07] audit failure rejects without delivering data', async () => {
    const ctx = setup({ body: { context: 'ORDER' } })
    ctx.order.getRecipientPiiForAdmin.mockRejectedValue(failure('INTERNAL_ERROR'))
    await expect(ctx.handlers.viewRecipientPii(ctx.event)).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
    expect(ctx.order.getRecipientPiiForAdmin).toHaveBeenCalledTimes(1)
    expect(ctx.order.getOrderDetailForAdmin).not.toHaveBeenCalled()
  })
})
