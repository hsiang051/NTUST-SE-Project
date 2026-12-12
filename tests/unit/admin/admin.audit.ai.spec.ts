/** [NFR-006][UT-ADM-11] Audit query delegation and projection. */
import { describe, expect, it } from 'vitest'
import { actor, id, otherId, setup } from './admin.fixtures'

describe('[NFR-006][UT-ADM-11] restricted audit list', () => {
  it('[NFR-006][UT-ADM-11] preserves descending timestamp and ID across pages with nullable fields', async () => {
    const common = { createdAt: '2026-12-10T00:00:00.000Z', operatorId: actor.userId, targetId: id }
    const newest = {
      ...common, id: otherId, actionType: 'USER_ADMIN_GRANT', targetEntity: 'USER',
      previousState: { role: 'MEMBER' }, newState: { role: 'ADMIN' }, note: null,
    }
    const earlier = {
      ...common, id, actionType: 'RECIPIENT_PII_VIEW', targetEntity: 'ORDER',
      previousState: null, newState: null, note: 'ORDER',
    }
    const ctx = setup()
    const rows = [newest, earlier]
    ctx.repository.listAuditLogs.mockImplementation(async (_actorId, { page }) => ({
      items: [{ ...rows[page - 1], internal: 'private' }], total: 2,
    }))
    for (const [index, item] of rows.entries()) {
      const page = index + 1
      ctx.query.mockReturnValue({ page: String(page), pageSize: '1' })
      expect(await ctx.handlers.listAuditLogs(ctx.event)).toStrictEqual({ items: [item], total: 2 })
      expect(ctx.repository.listAuditLogs).toHaveBeenNthCalledWith(page, actor.userId, { page, pageSize: 1 })
    }
    expect(ctx.repository.listAuditLogs).toHaveBeenCalledTimes(2)
  })
})
