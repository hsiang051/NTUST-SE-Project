/**
 * [FR-020][NFR-006][UT-ADM-03] Server identity and status flags
 * [FR-020][NFR-005][NFR-006][UT-ADM-04] Membership protections
 */
import { describe, expect, it } from 'vitest'
import { actor, failure, id, setup } from './admin.fixtures'

describe('[FR-020][NFR-006][UT-ADM-03] suspend and restore', () => {
  it.each([['suspendUser', false], ['restoreUser', true]] as const)(
    '[FR-020][NFR-006][UT-ADM-03] %s ignores the account DTO and returns 204',
    async (name, active) => {
      const ctx = setup({ body: active ? {} : undefined })
      ctx.account.setUserActiveStatus.mockResolvedValue({ id, email: 'member@example.test' })
      expect(await ctx.handlers[name](ctx.event)).toBeUndefined()
      expect(ctx.account.setUserActiveStatus).toHaveBeenCalledExactlyOnceWith(actor.userId, id, active)
      expect(ctx.status).toHaveBeenCalledExactlyOnceWith(ctx.event, 204)
    },
  )

  it('[FR-020][UT-ADM-03] missing account stays NOT_FOUND', async () => {
    const ctx = setup()
    ctx.account.setUserActiveStatus.mockRejectedValue(failure('NOT_FOUND'))
    await expect(ctx.handlers.restoreUser(ctx.event)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(ctx.status).not.toHaveBeenCalled()
  })
})

describe('[FR-020][NFR-005][NFR-006][UT-ADM-04] grant admin and membership conflicts', () => {
  it.each([
    ['suspended', 'grantAdmin', 'CONFLICT'], ['deleted', 'restoreUser', 'NOT_FOUND'],
    ['self', 'suspendUser', 'CONFLICT'], ['last admin', 'suspendUser', 'CONFLICT'],
  ] as const)('[FR-020][NFR-005][UT-ADM-04] preserves Account rejection for %s', async (target, name, code) => {
    const ctx = setup({ id: target === 'self' ? actor.userId : id })
    const action = name === 'grantAdmin' ? ctx.account.grantAdmin : ctx.account.setUserActiveStatus
    action.mockRejectedValue(failure(code))
    await expect(ctx.handlers[name](ctx.event)).rejects.toMatchObject({ code })
    expect(ctx.status).not.toHaveBeenCalled()
  })

  it.each([{ role: 'ADMIN' }, { actorId: id }, { auditNote: 'override' }, { isActive: true }, null])(
    '[NFR-005][UT-ADM-04] rejects additional body %j for every empty-body account command',
    async (body) => {
      const ctx = setup({ body })
      for (const command of [ctx.handlers.suspendUser, ctx.handlers.restoreUser, ctx.handlers.grantAdmin]) {
        await expect(command(ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
      }
      expect(ctx.account.grantAdmin).not.toHaveBeenCalled()
      expect(ctx.account.setUserActiveStatus).not.toHaveBeenCalled()
    },
  )

  it('[NFR-005][NFR-006][UT-ADM-04] grants only ADMIN with the verified actor', async () => {
    const ctx = setup({ body: {} })
    await ctx.handlers.grantAdmin(ctx.event)
    expect(ctx.account.grantAdmin).toHaveBeenCalledExactlyOnceWith(actor, id)
    expect(ctx.status).toHaveBeenCalledExactlyOnceWith(ctx.event, 204)
  })
})
