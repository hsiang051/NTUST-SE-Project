/**
 * [FR-015][FR-018][FR-019][FR-028][BR-012][NFR-006][INT-ADM-06] HTTP deadline endpoints, concurrent updates, stage snapshots, and audit rollback.
 */
import type { DeadlineSettings } from '#shared/types/admin'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAdminIntegrationStack, quote } from './admin-http-stack.fixture'

describe('[FR-015][FR-018][FR-019][FR-028][BR-012][NFR-006][INT-ADM-06] 期限設定 HTTP 路由、並行更新與階段快照', () => {
  const stack = createAdminIntegrationStack()

  beforeAll(stack.start, 220_000)
  afterAll(stack.stop, 15_000)

  it('[FR-028][BR-012][NFR-006][INT-ADM-06] 預設值、上下界、非法輸入 400、同值重送與雙管理員並行更新無遺失', async () => {
    const admin1 = stack.createUser({ role: 'ADMIN', active: true })
    const admin2 = stack.createUser({ role: 'ADMIN', active: true })

    const initial = await stack.request<DeadlineSettings>('GET', '/api/admin/settings/deadlines', { actor: admin1 })
    expect(initial.status).toBe(200)
    expect(initial.data).toEqual({
      shipDeadlineHours: 72,
      confirmDeadlineHours: 72,
      reviewDeadlineHours: 336,
    })

    for (const badBody of [{ hours: 0 }, { hours: 721 }, { hours: 1.5 }, { hours: '24' }, { hours: 24, extra: true }]) {
      const bad = await stack.request<{ error: { code: string } }>('PUT', '/api/admin/settings/deadlines/ship', {
        actor: admin1,
        body: badBody,
      })
      expect(bad.status).toBe(400)
      expect(bad.data.error.code).toBe('VALIDATION_ERROR')
    }
    expect(stack.sql("SELECT count(*) FROM public.audit_logs WHERE action_type = 'DEADLINE_SETTING_UPDATE';")).toBe('0')

    // Boundaries + idempotent resend.
    expect((await stack.request<DeadlineSettings>('PUT', '/api/admin/settings/deadlines/ship', { actor: admin1, body: { hours: 1 } })).data.shipDeadlineHours).toBe(1)
    expect((await stack.request<DeadlineSettings>('PUT', '/api/admin/settings/deadlines/ship', { actor: admin1, body: { hours: 1 } })).status).toBe(200)
    expect((await stack.request<DeadlineSettings>('PUT', '/api/admin/settings/deadlines/review', { actor: admin1, body: { hours: 720 } })).data.reviewDeadlineHours).toBe(720)
    expect(stack.sql("SELECT count(*) FROM public.audit_logs WHERE action_type = 'DEADLINE_SETTING_UPDATE';")).toBe('2')

    // Concurrent updates to distinct columns preserve both values.
    const [putShip, putConfirm] = await Promise.all([
      stack.request<DeadlineSettings>('PUT', '/api/admin/settings/deadlines/ship', { actor: admin1, body: { hours: 12 } }),
      stack.request<DeadlineSettings>('PUT', '/api/admin/settings/deadlines/confirm', { actor: admin2, body: { hours: 36 } }),
    ])
    expect(putShip.status).toBe(200)
    expect(putConfirm.status).toBe(200)

    const afterConcurrent = await stack.request<DeadlineSettings>('GET', '/api/admin/settings/deadlines', { actor: admin1 })
    expect(afterConcurrent.data).toEqual({
      shipDeadlineHours: 12,
      confirmDeadlineHours: 36,
      reviewDeadlineHours: 720,
    })
  })

  it('[FR-015][FR-018][FR-019][FR-028][BR-012][NFR-006][INT-ADM-06] 階段期限快照不溯及既往，且稽核寫入失敗時回 500 並完整回滾', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const seller = stack.createUser({ role: 'MEMBER', active: true })
    const buyer = stack.createUser({ role: 'MEMBER', active: true })

    // Reset to defaults 72 / 72 / 336.
    await stack.request('PUT', '/api/admin/settings/deadlines/ship', { actor: admin, body: { hours: 72 } })
    await stack.request('PUT', '/api/admin/settings/deadlines/confirm', { actor: admin, body: { hours: 72 } })
    await stack.request('PUT', '/api/admin/settings/deadlines/review', { actor: admin, body: { hours: 336 } })

    // Order A created under 72h ship deadline; then update ship=1, confirm=2; Order B gets 1h ship deadline.
    const orderA = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId)
    await stack.request('PUT', '/api/admin/settings/deadlines/ship', { actor: admin, body: { hours: 1 } })
    await stack.request('PUT', '/api/admin/settings/deadlines/confirm', { actor: admin, body: { hours: 2 } })
    const orderB = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId)

    expect(stack.sql(`SELECT round(extract(epoch FROM ship_deadline - created_at) / 3600)::integer FROM public.orders WHERE id = ${quote(orderA)};`)).toBe('72')
    expect(stack.sql(`SELECT round(extract(epoch FROM ship_deadline - created_at) / 3600)::integer FROM public.orders WHERE id = ${quote(orderB)};`)).toBe('1')

    // Ship + pick up Order A under confirm=2h; then update confirm=3, review=4; Order B picks up under 3h.
    stack.serviceSql(`SELECT public.ship_order_atomic(${quote(orderA)}, ${quote(seller.id)}, '宅配', 'TRK-A', clock_timestamp());
      SELECT public.mark_order_picked_up_atomic(${quote(orderA)}, ${quote(buyer.id)});`)
    await stack.request('PUT', '/api/admin/settings/deadlines/confirm', { actor: admin, body: { hours: 3 } })
    await stack.request('PUT', '/api/admin/settings/deadlines/review', { actor: admin, body: { hours: 4 } })
    stack.serviceSql(`SELECT public.ship_order_atomic(${quote(orderB)}, ${quote(seller.id)}, '宅配', 'TRK-B', clock_timestamp());
      SELECT public.mark_order_picked_up_atomic(${quote(orderB)}, ${quote(buyer.id)});`)

    expect(stack.sql(`SELECT round(extract(epoch FROM o.confirm_deadline - s.picked_up_at) / 3600)::integer
      FROM public.orders o JOIN public.shipments s ON s.order_id = o.id WHERE o.id = ${quote(orderA)};`)).toBe('2')
    expect(stack.sql(`SELECT round(extract(epoch FROM o.confirm_deadline - s.picked_up_at) / 3600)::integer
      FROM public.orders o JOIN public.shipments s ON s.order_id = o.id WHERE o.id = ${quote(orderB)};`)).toBe('3')

    // Three completion paths under review=4h: manual confirm (orderA), cron auto-complete (orderB), and SELLER_FAVORED adjudication (orderC).
    const orderC = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId)
    const disputeC = stack.createDispute(orderC, buyer.id)
    stack.serviceSql(`SELECT public.confirm_order_receipt_atomic(${quote(orderA)}, ${quote(buyer.id)}, clock_timestamp());`)
    stack.sql(`UPDATE public.orders SET confirm_deadline = clock_timestamp() - interval '1 minute' WHERE id = ${quote(orderB)};`)
    stack.serviceSql('SELECT * FROM public.process_expired_orders();')
    expect((await stack.request('POST', `/api/admin/disputes/${disputeC}/adjudicate`, {
      actor: admin,
      body: { ruling: 'SELLER_FAVORED' },
    })).status).toBe(204)

    // Update review=5h -> existing 3 completed orders keep 4h, next completed order gets 5h.
    await stack.request('PUT', '/api/admin/settings/deadlines/review', { actor: admin, body: { hours: 5 } })
    const orderD = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId)
    stack.serviceSql(`SELECT public.ship_order_atomic(${quote(orderD)}, ${quote(seller.id)}, '宅配', 'TRK-D', clock_timestamp());
      SELECT public.mark_order_picked_up_atomic(${quote(orderD)}, ${quote(buyer.id)});
      SELECT public.confirm_order_receipt_atomic(${quote(orderD)}, ${quote(buyer.id)}, clock_timestamp());`)

    for (const id of [orderA, orderB, orderC]) {
      expect(stack.sql(`SELECT round(extract(epoch FROM review_deadline - updated_at) / 3600)::integer FROM public.orders WHERE id = ${quote(id)};`)).toBe('4')
    }
    expect(stack.sql(`SELECT round(extract(epoch FROM review_deadline - updated_at) / 3600)::integer FROM public.orders WHERE id = ${quote(orderD)};`)).toBe('5')

    // Audit failure rolls back both setting and audit row.
    const auditCountBefore = Number(stack.sql("SELECT count(*) FROM public.audit_logs WHERE action_type = 'DEADLINE_SETTING_UPDATE';"))
    const auditFail = await stack.withAuditFailure('DEADLINE_SETTING_UPDATE', () =>
      stack.request<{ error: { code: string } }>('PUT', '/api/admin/settings/deadlines/review', {
        actor: admin,
        body: { hours: 9 },
      }),
    )
    expect(auditFail.status).toBe(500)
    expect(auditFail.data.error.code).toBe('INTERNAL_ERROR')
    expect(stack.sql('SELECT review_deadline_hours FROM public.system_settings LIMIT 1;')).toBe('5')
    expect(Number(stack.sql("SELECT count(*) FROM public.audit_logs WHERE action_type = 'DEADLINE_SETTING_UPDATE';"))).toBe(auditCountBefore)
  })
})
