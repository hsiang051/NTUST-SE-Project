/** [FR-021][NFR-006][UT-ADM-05] Only Listing may perform an ACTIVE transition. */
import { describe, expect, it } from 'vitest'
import { actor, failure, id, setup } from './admin.fixtures'

describe('[FR-021][NFR-006][UT-ADM-05] force delist', () => {
  it('[FR-021][NFR-006][UT-ADM-05] delegates ACTIVE once and returns 204', async () => {
    const ctx = setup()
    await ctx.handlers.forceDelistListing(ctx.event)
    expect(ctx.listing.forceDelistForAdmin).toHaveBeenCalledExactlyOnceWith(actor, id)
    expect(ctx.status).toHaveBeenCalledExactlyOnceWith(ctx.event, 204)
  })

  it.each([
    ['missing', 'NOT_FOUND'], ['INACTIVE', 'INVALID_STATE_TRANSITION'], ['LOCKED race', 'INVALID_STATE_TRANSITION'],
  ])('[FR-021][UT-ADM-05] %s does not retry', async (_state, code) => {
    const ctx = setup()
    ctx.listing.forceDelistForAdmin.mockRejectedValue(failure(code))
    await expect(ctx.handlers.forceDelistListing(ctx.event)).rejects.toMatchObject({ code })
    expect(ctx.listing.forceDelistForAdmin).toHaveBeenCalledTimes(1)
    expect(ctx.status).not.toHaveBeenCalled()
  })
})
