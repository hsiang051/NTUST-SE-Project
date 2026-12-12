/** [FR-028][BR-012][NFR-006][UT-ADM-10] Single-setting changes and failure propagation. */
import { describe, expect, it } from 'vitest'
import { actor, defaults, failure, setup } from './admin.fixtures'

describe('[FR-028][BR-012][NFR-006][UT-ADM-10] deadline settings', () => {
  it('[FR-028][BR-012][UT-ADM-10] reads the three settings without database metadata', async () => {
    const ctx = setup()
    ctx.repository.readDeadlineSettings.mockResolvedValue({ ...defaults, updatedAt: 'internal' })
    expect(await ctx.handlers.getDeadlineSettings(ctx.event)).toStrictEqual(defaults)
    expect(ctx.repository.readDeadlineSettings).toHaveBeenCalledTimes(1)
  })

  it.each(['ship', 'confirm', 'review'])('[FR-028][BR-012][UT-ADM-10] updates %s only', async (kind) => {
    const ctx = setup({ kind, body: { hours: 24 } })
    const expected = { ...defaults, [kind + 'DeadlineHours']: 24 }
    ctx.repository.updateDeadlineHours.mockResolvedValue({ ...expected, updatedAt: 'internal' })
    expect(await ctx.handlers.setDeadlineHours(ctx.event)).toStrictEqual(expected)
    expect(ctx.repository.updateDeadlineHours).toHaveBeenCalledExactlyOnceWith(actor.userId, kind, 24)
    expect(ctx.repository.readDeadlineSettings).not.toHaveBeenCalled()
  })

  it('[FR-028][NFR-006][UT-ADM-10] no fallback on failed atomic audit', async () => {
    const ctx = setup({ kind: 'review', body: { hours: 24 } })
    ctx.repository.updateDeadlineHours.mockRejectedValue(failure('INTERNAL_ERROR'))
    await expect(ctx.handlers.setDeadlineHours(ctx.event)).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
    expect(ctx.repository.updateDeadlineHours).toHaveBeenCalledTimes(1)
    expect(ctx.repository.readDeadlineSettings).not.toHaveBeenCalled()
  })
})
