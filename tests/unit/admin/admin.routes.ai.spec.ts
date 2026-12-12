/** [NFR-005][UT-ADM-01] All SDS §4.1 handlers must authorize before any privileged work. */
import { describe, expect, it, vi } from 'vitest'
import { actor, failure, setup } from './admin.fixtures'

const routes = [
  ['GET /users', 'listUsers'], ['GET /users/:id', 'getUser'],
  ['POST /users/:id/suspend', 'suspendUser'], ['POST /users/:id/restore', 'restoreUser'],
  ['POST /users/:id/grant-admin', 'grantAdmin'], ['GET /listings', 'listListings'],
  ['GET /listings/:id', 'getListing'], ['POST /listings/:id/force-delist', 'forceDelistListing'],
  ['GET /orders', 'listOrders'], ['GET /orders/:id', 'getOrder'],
  ['POST /orders/:id/recipient-pii', 'viewRecipientPii'], ['GET /disputes', 'listDisputes'],
  ['GET /disputes/:id', 'getDispute'], ['POST /disputes/:id/adjudicate', 'adjudicateDispute'],
  ['GET /settings/deadlines', 'getDeadlineSettings'], ['PUT /settings/deadlines/:kind', 'setDeadlineHours'],
  ['GET /audit-logs', 'listAuditLogs'],
] as const

describe.each(routes)('[NFR-005][UT-ADM-01] %s', (_route, name) => {
  const bodies = {
    viewRecipientPii: { context: 'ORDER' },
    adjudicateDispute: { ruling: 'BUYER_FAVORED' },
    setDeadlineHours: { hours: 24 },
  }
  const input = { kind: 'ship', body: bodies[name as keyof typeof bodies] }

  it.each(['UNAUTHORIZED', 'FORBIDDEN', 'ACCOUNT_SUSPENDED'])(
    '[NFR-005][UT-ADM-01] %s stops before parsing and constructing request services',
    async (code) => {
      const ctx = setup(input)
      ctx.requireAdmin.mockRejectedValue(failure(code))
      await expect(ctx.handlers[name](ctx.event)).rejects.toMatchObject({ code })
      expect(ctx.requireAdmin).toHaveBeenCalledExactlyOnceWith(ctx.event)
      for (const operation of [ctx.param, ctx.query, ctx.body, ctx.createService]) {
        expect(operation).not.toHaveBeenCalled()
      }
    },
  )

  it('[NFR-005][UT-ADM-01] valid admin reaches exactly the intended use case', async () => {
    const ctx = setup(input)
    const method = name === 'suspendUser' || name === 'restoreUser' ? 'setUserActiveStatus' : name
    const call = vi.fn()
    ctx.createService.mockResolvedValue({ [method]: call })
    await ctx.handlers[name](ctx.event)
    expect(ctx.requireAdmin).toHaveBeenCalledExactlyOnceWith(ctx.event)
    expect(ctx.requireAdmin).toHaveBeenCalledBefore(ctx.createService)
    expect(ctx.createService).toHaveBeenCalledExactlyOnceWith(ctx.event)
    expect(call).toHaveBeenCalledTimes(1)
    expect(call.mock.calls[0]?.[0]).toEqual(actor)
  })
})

describe('[NFR-005][UT-ADM-01] service authorization', () => {
  it.each([
    [{ ...actor, role: 'MEMBER' as const }, 'FORBIDDEN'],
    [{ ...actor, isActive: false }, 'ACCOUNT_SUSPENDED'],
  ] as const)('[NFR-005][UT-ADM-01] denies invalid actor %j at the service boundary', async (invalid, code) => {
    const ctx = setup()
    await expect(ctx.service.getDeadlineSettings(invalid)).rejects.toMatchObject({ code })
    expect(ctx.repository.readDeadlineSettings).not.toHaveBeenCalled()
  })
})
