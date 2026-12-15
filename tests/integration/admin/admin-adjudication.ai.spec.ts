/**
 * [FR-018][FR-023][BR-007][BR-008][BR-012][NFR-002][NFR-005][NFR-006][INT-ADM-05] Evidence signed-url authorization, concurrent adjudication, review deadline snapshot, and audit rollback.
 */
import type { AdminDisputeDetail, AdminDisputeSummary, Page } from '#shared/types/admin'
import type { SignedUrlResult } from '#shared/types/upload'
import { setTimeout as delay } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAdminIntegrationStack, quote } from './admin-http-stack.fixture'

describe('[FR-018][FR-023][BR-007][BR-008][BR-012][NFR-002][NFR-005][NFR-006][INT-ADM-05] 審閱證據、並行裁決與回滾', () => {
  const stack = createAdminIntegrationStack()

  beforeAll(stack.start, 220_000)
  afterAll(stack.stop, 15_000)

  it('[FR-018][FR-023][BR-007][BR-008][BR-012][NFR-002][NFR-005][NFR-006][INT-ADM-05] 本案雙邊證據可簽、別案 403、並行裁決至多一勝並快照評價期限、稽核失敗回滾', async () => {
    const admin1 = stack.createUser({ role: 'ADMIN', active: true })
    const admin2 = stack.createUser({ role: 'ADMIN', active: true })
    const seller = stack.createUser({ role: 'MEMBER', active: true })
    const buyer = stack.createUser({ role: 'MEMBER', active: true })

    // Set review deadline to 24 hours via admin API.
    const setReview = await stack.request('PUT', '/api/admin/settings/deadlines/review', {
      actor: admin1,
      body: { hours: 24 },
    })
    expect(setReview.status).toBe(200)

    const cases = [0, 1, 2].map((index) => {
      const listing = stack.createListing(seller.id, { status: 'ACTIVE', title: `爭議書-${index}` })
      const orderId = stack.createOrder(buyer.id, listing.listingId)
      const buyerPath = `dispute_evidence/${buyer.id}/buyer-${index}.jpg`
      const sellerPath = `dispute_evidence/${seller.id}/seller-${index}.jpg`
      const disputeId = stack.createDispute(orderId, buyer.id, {
        buyerPaths: [buyerPath],
        sellerResponse: `賣家說明-${index}`,
        sellerPaths: [sellerPath],
      })
      return { listingId: listing.listingId, orderId, disputeId, buyerPath, sellerPath }
    })

    // Step 1: List & detail disputes, sign own-case buyer/seller evidence, reject other-case path with 403.
    const listRes = await stack.request<Page<AdminDisputeSummary>>('GET', '/api/admin/disputes?page=1&pageSize=20', { actor: admin1 })
    expect(listRes.status).toBe(200)
    expect(listRes.data.total).toBeGreaterThanOrEqual(3)

    const detail0 = await stack.request<AdminDisputeDetail>('GET', `/api/admin/disputes/${cases[0]!.disputeId}`, { actor: admin1 })
    expect(detail0.status).toBe(200)
    expect(detail0.data.buyerEvidence).toEqual([{ path: cases[0]!.buyerPath }])
    expect(detail0.data.sellerEvidence).toEqual([{ path: cases[0]!.sellerPath }])

    stack.createSignedUrlSpy.mockClear()
    for (const path of [cases[0]!.buyerPath, cases[0]!.sellerPath]) {
      const query = new URLSearchParams({ disputeId: cases[0]!.disputeId, path }).toString()
      const signed = await stack.request<SignedUrlResult>('GET', `/api/uploads/signed-url?${query}`, { actor: admin1 })
      expect(signed.status).toBe(200)
      expect(signed.data.signedUrl).toContain(encodeURIComponent(path))
    }
    expect(stack.createSignedUrlSpy).toHaveBeenCalledTimes(2)

    const crossCaseQuery = new URLSearchParams({
      disputeId: cases[0]!.disputeId,
      path: cases[1]!.buyerPath,
    }).toString()
    const crossCase = await stack.request<{ error: { code: string } }>('GET', `/api/uploads/signed-url?${crossCaseQuery}`, { actor: admin1 })
    expect(crossCase.status).toBe(403)
    expect(crossCase.data.error.code).toBe('FORBIDDEN')
    expect(stack.createSignedUrlSpy).toHaveBeenCalledTimes(2)

    async function waitForAdjudicateLockWaiters(expectedCount: number) {
      for (let attempt = 0; attempt < 250; attempt++) {
        const waiting = Number(stack.sql(
          "SELECT count(*) FROM pg_stat_activity WHERE state = 'active' AND wait_event_type = 'Lock' AND query ILIKE '%adjudicate_dispute_atomic%';",
        ))
        if (waiting >= expectedCount) return
        await delay(20)
      }
      throw new Error(`Timed out waiting for ${expectedCount} adjudicate_dispute_atomic lock waiter(s)`)
    }

    // Step 2: Concurrent opposing adjudications on Case 0 (BUYER_FAVORED wins) and Case 1 (SELLER_FAVORED wins).
    const holdOrder0 = await stack.spawnHeldPsql(`SELECT id FROM public.orders WHERE id = ${quote(cases[0]!.orderId)} FOR UPDATE;`)
    const req0Winner = stack.request('POST', `/api/admin/disputes/${cases[0]!.disputeId}/adjudicate`, {
      actor: admin1,
      body: { ruling: 'BUYER_FAVORED' },
    })
    await waitForAdjudicateLockWaiters(1)
    const req0Loser = stack.request<{ error?: { code: string } }>('POST', `/api/admin/disputes/${cases[0]!.disputeId}/adjudicate`, {
      actor: admin2,
      body: { ruling: 'SELLER_FAVORED' },
    })
    await waitForAdjudicateLockWaiters(2)
    await holdOrder0.release('COMMIT')
    const [res0a, res0b] = await Promise.all([req0Winner, req0Loser])
    expect(res0a.status).toBe(204)
    expect(res0b.status).toBe(409)
    expect(stack.sql(`SELECT o.status || '|' || l.status || '|' || d.ruling
      FROM public.orders o
      JOIN public.listings l ON l.id = o.listing_id
      JOIN public.disputes d ON d.order_id = o.id
      WHERE d.id = ${quote(cases[0]!.disputeId)};`)).toBe('CANCELLED|INACTIVE|BUYER_FAVORED')
    expect(stack.sql(`SELECT count(*) FROM public.audit_logs WHERE action_type = 'DISPUTE_ADJUDICATE' AND target_id = ${quote(cases[0]!.disputeId)};`)).toBe('1')

    const holdOrder1 = await stack.spawnHeldPsql(`SELECT id FROM public.orders WHERE id = ${quote(cases[1]!.orderId)} FOR UPDATE;`)
    const req1Winner = stack.request('POST', `/api/admin/disputes/${cases[1]!.disputeId}/adjudicate`, {
      actor: admin2,
      body: { ruling: 'SELLER_FAVORED' },
    })
    await waitForAdjudicateLockWaiters(1)
    const req1Loser = stack.request<{ error?: { code: string } }>('POST', `/api/admin/disputes/${cases[1]!.disputeId}/adjudicate`, {
      actor: admin1,
      body: { ruling: 'BUYER_FAVORED' },
    })
    await waitForAdjudicateLockWaiters(2)
    await holdOrder1.release('COMMIT')
    const [res1a, res1b] = await Promise.all([req1Winner, req1Loser])
    expect(res1a.status).toBe(204)
    expect(res1b.status).toBe(409)
    expect(stack.sql(`SELECT o.status || '|' || l.status || '|' || d.ruling || '|' || round(extract(epoch FROM o.review_deadline - d.ruled_at) / 3600)::integer
      FROM public.orders o
      JOIN public.listings l ON l.id = o.listing_id
      JOIN public.disputes d ON d.order_id = o.id
      WHERE d.id = ${quote(cases[1]!.disputeId)};`)).toBe('COMPLETED|SOLD|SELLER_FAVORED|24')
    expect(stack.sql(`SELECT count(*) FROM public.audit_logs WHERE action_type = 'DISPUTE_ADJUDICATE' AND target_id = ${quote(cases[1]!.disputeId)};`)).toBe('1')

    // Step 3: Case 2 fails audit -> 500 and full rollback.
    const auditFail = await stack.withAuditFailure('DISPUTE_ADJUDICATE', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/disputes/${cases[2]!.disputeId}/adjudicate`, {
        actor: admin1,
        body: { ruling: 'BUYER_FAVORED' },
      }),
    )
    expect(auditFail.status).toBe(500)
    expect(auditFail.data.error.code).toBe('INTERNAL_ERROR')
    expect(stack.sql(`SELECT o.status || '|' || l.status || '|' || d.ruling
      FROM public.orders o
      JOIN public.listings l ON l.id = o.listing_id
      JOIN public.disputes d ON d.order_id = o.id
      WHERE d.id = ${quote(cases[2]!.disputeId)};`)).toBe('DISPUTED|LOCKED|PENDING')
    expect(stack.sql(`SELECT count(*) FROM public.audit_logs WHERE action_type = 'DISPUTE_ADJUDICATE' AND target_id = ${quote(cases[2]!.disputeId)};`)).toBe('0')
  })
})
