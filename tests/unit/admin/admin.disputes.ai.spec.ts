/** [FR-018][FR-023][BR-008][NFR-002][NFR-006][UT-ADM-08] Adjudication delegation. */
import { describe, expect, it } from 'vitest'
import { actor, dispute, disputeId, failure, setup } from './admin.fixtures'

describe('[FR-018][FR-023][BR-008][NFR-002][NFR-006][UT-ADM-08] adjudication', () => {
  it.each(['BUYER_FAVORED', 'SELLER_FAVORED'])('[FR-018][FR-023][BR-008][UT-ADM-08] %s returns 204', async (ruling) => {
    const ctx = setup({ id: disputeId, body: { ruling } })
    ctx.disputes.adjudicateDispute.mockResolvedValue({ ...dispute, ruling })
    expect(await ctx.handlers.adjudicateDispute(ctx.event)).toBeUndefined()
    expect(ctx.disputes.adjudicateDispute).toHaveBeenCalledExactlyOnceWith(actor, disputeId, { ruling })
    expect(ctx.status).toHaveBeenCalledExactlyOnceWith(ctx.event, 204)
  })

  it.each([{ ruling: 'PENDING' }, {}, { ruling: 'BUYER_FAVORED', actorId: disputeId }])(
    '[FR-018][FR-023][BR-008][UT-ADM-08] rejects %j before delegation', async (body) => {
      const ctx = setup({ body })
      await expect(ctx.handlers.adjudicateDispute(ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
      expect(ctx.disputes.adjudicateDispute).not.toHaveBeenCalled()
    },
  )

  it.each(['CONFLICT', 'INVALID_STATE_TRANSITION', 'INTERNAL_ERROR'])(
    '[FR-023][NFR-002][NFR-006][UT-ADM-08] no compensation writes on %s', async (code) => {
      const ctx = setup({ body: { ruling: 'SELLER_FAVORED' } })
      ctx.disputes.adjudicateDispute.mockRejectedValue(failure(code))
      await expect(ctx.handlers.adjudicateDispute(ctx.event)).rejects.toMatchObject({ code })
      expect(ctx.disputes.adjudicateDispute).toHaveBeenCalledTimes(1)
      expect(ctx.status).not.toHaveBeenCalled()
    },
  )
})
