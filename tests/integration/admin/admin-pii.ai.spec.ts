/**
 * [FR-022][NFR-002][NFR-006][NFR-009][INT-ADM-04] Masked order views, explicit per-access recipient PII audit, invalid dispute rejection, and audit failure rollback.
 */
import type { AdminOrderSummary, AuditLogDto, MaskedOrderDetail, Page, RecipientPiiDto } from '#shared/types/admin'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAdminIntegrationStack, quote } from './admin-http-stack.fixture'

describe('[FR-022][NFR-002][NFR-006][NFR-009][INT-ADM-04] 收件資訊查閱須逐次稽核', () => {
  const stack = createAdminIntegrationStack()

  beforeAll(stack.start, 220_000)
  afterAll(stack.stop, 15_000)

  it('[FR-022][NFR-002][NFR-006][NFR-009][INT-ADM-04] 六狀態列表與一般詳情固定遮罩零稽核，顯式查閱逐次留存無個資稽核，錯案與稽核失敗零外洩', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const seller = stack.createUser({ role: 'MEMBER', active: true })
    const buyer = stack.createUser({ role: 'MEMBER', active: true })

    const homeOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId, { deliveryType: 'HOME_DELIVERY' })
    const storeOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId, { deliveryType: 'CONVENIENCE_STORE' })
    const disputedOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId, { deliveryType: 'HOME_DELIVERY' })
    const shippingOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId, { deliveryType: 'HOME_DELIVERY' })
    const completedOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId, { deliveryType: 'CONVENIENCE_STORE' })
    const cancelledOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId, { deliveryType: 'HOME_DELIVERY' })

    stack.sql(`UPDATE public.orders SET status = 'SHIPPING' WHERE id = ${quote(shippingOrderId)};
      UPDATE public.orders SET status = 'PENDING_CONFIRMATION' WHERE id = ${quote(storeOrderId)};
      UPDATE public.orders SET status = 'COMPLETED' WHERE id = ${quote(completedOrderId)};
      UPDATE public.orders SET status = 'CANCELLED' WHERE id = ${quote(cancelledOrderId)};`)
    const disputeId = stack.createDispute(disputedOrderId, buyer.id)
    const unrelatedDisputeOrderId = stack.createOrder(buyer.id, stack.createListing(seller.id).listingId)
    const unrelatedDisputeId = stack.createDispute(unrelatedDisputeOrderId, buyer.id)

    // Step 1: List & normal detail omit/mask recipient PII and create zero RECIPIENT_PII_VIEW audits.
    const listRes = await stack.request<Page<AdminOrderSummary>>('GET', '/api/admin/orders?page=1&pageSize=20', { actor: admin })
    expect(listRes.status).toBe(200)
    expect(listRes.rawBody).not.toContain('合成宅配收件人')
    expect(listRes.rawBody).not.toContain('0900111222')
    expect(listRes.rawBody).not.toContain('0900333444')

    for (const orderId of [homeOrderId, storeOrderId, disputedOrderId, shippingOrderId, completedOrderId, cancelledOrderId]) {
      const detail = await stack.request<MaskedOrderDetail>('GET', `/api/admin/orders/${orderId}`, { actor: admin })
      expect(detail.status).toBe(200)
      expect(detail.data.recipientPii).toBeNull()
      expect(detail.data.isRecipientPiiMasked).toBe(true)
      expect(detail.rawBody).not.toContain('0900111222')
      expect(detail.rawBody).not.toContain('0900333444')
    }

    expect(stack.sql("SELECT count(*) FROM public.audit_logs WHERE action_type = 'RECIPIENT_PII_VIEW';")).toBe('0')

    // Step 2: Explicit views (twice each) under ORDER and DISPUTE contexts.
    for (let i = 0; i < 2; i++) {
      const homePii = await stack.request<RecipientPiiDto>('POST', `/api/admin/orders/${homeOrderId}/recipient-pii`, {
        actor: admin,
        body: { context: 'ORDER' },
      })
      expect(homePii.status).toBe(200)
      expect(homePii.headers['cache-control']).toBe('private, no-store')
      expect(homePii.data).toEqual({
        deliveryType: 'HOME_DELIVERY',
        recipientName: '合成宅配收件人',
        recipientPhone: '0900111222',
        recipientAddress: '測試市測試區一號',
        storeChain: null,
        storeName: null,
      })

      const storePii = await stack.request<RecipientPiiDto>('POST', `/api/admin/orders/${storeOrderId}/recipient-pii`, {
        actor: admin,
        body: { context: 'ORDER' },
      })
      expect(storePii.status).toBe(200)
      expect(storePii.headers['cache-control']).toBe('private, no-store')
      expect(storePii.data).toEqual({
        deliveryType: 'CONVENIENCE_STORE',
        recipientName: '合成超商收件人',
        recipientPhone: '0900333444',
        recipientAddress: null,
        storeChain: '7-ELEVEN',
        storeName: '台科門市',
      })

      const disputePii = await stack.request<RecipientPiiDto>('POST', `/api/admin/orders/${disputedOrderId}/recipient-pii`, {
        actor: admin,
        body: { context: 'DISPUTE', disputeId },
      })
      expect(disputePii.status).toBe(200)
      expect(disputePii.headers['cache-control']).toBe('private, no-store')
      expect(disputePii.data.recipientName).toBe('合成宅配收件人')
    }

    const audits = await stack.request<Page<AuditLogDto>>('GET', '/api/admin/audit-logs?page=1&pageSize=50', { actor: admin })
    const piiAudits = audits.data.items.filter(a => a.actionType === 'RECIPIENT_PII_VIEW')
    expect(piiAudits).toHaveLength(6)
    for (const entry of piiAudits) {
      expect(entry.operatorId).toBe(admin.id)
      expect(entry.targetEntity).toBe('ORDER')
      expect(entry.previousState).toBeNull()
      expect(entry.newState).toBeNull()
      expect(entry.note).not.toContain('0900111222')
      expect(entry.note).not.toContain('合成宅配收件人')
    }

    // Step 3: Unlinked or missing dispute returns 404 without PII or audit; audit failure returns 500 without PII.
    const wrongDispute = await stack.request<{ error: { code: string } }>('POST', `/api/admin/orders/${disputedOrderId}/recipient-pii`, {
      actor: admin,
      body: { context: 'DISPUTE', disputeId: unrelatedDisputeId },
    })
    expect(wrongDispute.status).toBe(404)
    expect(wrongDispute.rawBody).not.toContain('0900111222')

    const missingDispute = await stack.request<{ error: { code: string } }>('POST', `/api/admin/orders/${disputedOrderId}/recipient-pii`, {
      actor: admin,
      body: { context: 'DISPUTE', disputeId: randomUUID() },
    })
    expect(missingDispute.status).toBe(404)

    const auditFail = await stack.withAuditFailure('RECIPIENT_PII_VIEW', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/orders/${homeOrderId}/recipient-pii`, {
        actor: admin,
        body: { context: 'ORDER' },
      }),
    )
    expect(auditFail.status).toBe(500)
    expect(auditFail.data.error.code).toBe('INTERNAL_ERROR')
    expect(auditFail.rawBody).not.toContain('0900111222')
    expect(auditFail.rawBody).not.toContain('合成宅配收件人')
    expect(stack.sql("SELECT count(*) FROM public.audit_logs WHERE action_type = 'RECIPIENT_PII_VIEW';")).toBe('6')
  })
})
