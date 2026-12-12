/** [FR-028][BR-012][UT-ADM-09] Strict deadline request validation. */
import { describe, expect, it } from 'vitest'
import { actor, defaults, setup } from './admin.fixtures'

describe.each(['ship', 'confirm', 'review'])('[FR-028][BR-012][UT-ADM-09] %s deadline', (kind) => {
  it.each([1, 720])('[FR-028][BR-012][UT-ADM-09] accepts %i hours', async (hours) => {
    const ctx = setup({ kind, body: { hours } })
    ctx.repository.updateDeadlineHours.mockResolvedValue({ ...defaults, [kind + 'DeadlineHours']: hours })
    await ctx.handlers.setDeadlineHours(ctx.event)
    expect(ctx.repository.updateDeadlineHours).toHaveBeenCalledExactlyOnceWith(actor.userId, kind, hours)
  })

  it.each([
    { hours: 0 }, { hours: 721 }, { hours: 1.5 }, { hours: '24' }, { hours: true },
    { hours: null }, {}, { hours: 24, actorId: actor.userId }, { hours: 24, extra: 0 },
  ])('[FR-028][BR-012][UT-ADM-09] rejects %j without updating', async (body) => {
    const ctx = setup({ kind, body })
    await expect(ctx.handlers.setDeadlineHours(ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(ctx.repository.updateDeadlineHours).not.toHaveBeenCalled()
  })
})

describe('[FR-028][UT-ADM-09] deadline path', () => {
  it('[FR-028][UT-ADM-09] rejects unknown kind', async () => {
    const ctx = setup({ kind: 'pay', body: { hours: 24 } })
    await expect(ctx.handlers.setDeadlineHours(ctx.event)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(ctx.repository.updateDeadlineHours).not.toHaveBeenCalled()
  })
})
