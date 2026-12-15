/**
 * [FR-011][FR-020][FR-021][BR-002][NFR-006][INT-ADM-03] Suspension, force-delist, checkout/relist lock races, Browse projection, and audit rollback.
 */
import type { AdminListingDetail, AdminListingSummary, AuditLogDto, Page } from '#shared/types/admin'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAdminIntegrationStack, quote } from './admin-http-stack.fixture'

describe('[FR-011][FR-020][FR-021][BR-002][NFR-006][INT-ADM-03] 停用、強制下架及交易競爭', () => {
  const stack = createAdminIntegrationStack()

  beforeAll(stack.start, 220_000)
  afterAll(stack.stop, 15_000)

  it('[FR-020][FR-021][BR-002][INT-ADM-03] 交換鎖序驗證下單與強制下架／停用競爭，以及下架後合規重上架', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const seller = stack.createUser({ role: 'MEMBER', active: true })
    const buyer = stack.createUser({ role: 'MEMBER', active: true })

    // Case A: Checkout locks listing first -> listing becomes LOCKED -> force-delist receives 409 INVALID_STATE_TRANSITION.
    const itemA = stack.createListing(seller.id, { status: 'ACTIVE', title: '競爭測試書A' })
    const heldCheckout = await stack.spawnHeldPsql(
      `SET LOCAL ROLE service_role;
       SELECT id FROM public.create_order_atomic(${quote(buyer.id)}, ${quote(itemA.listingId)}, 'HOME_DELIVERY', '買家甲', '0900111222', '地址甲');`,
    )
    const forceDelistDuringCheckout = stack.request<{ error: { code: string } }>(
      'POST',
      `/api/admin/listings/${itemA.listingId}/force-delist`,
      { actor: admin },
    )
    await heldCheckout.release('COMMIT')
    const delistResA = await forceDelistDuringCheckout
    expect(delistResA.status).toBe(409)
    expect(delistResA.data.error.code).toBe('INVALID_STATE_TRANSITION')
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(itemA.listingId)};`)).toBe('LOCKED')

    // Case B: Force-delist commits first -> subsequent checkout fails; seller can relist INACTIVE listing while active.
    const itemB = stack.createListing(seller.id, { status: 'ACTIVE', title: '競爭測試書B' })
    const delistResB = await stack.request('POST', `/api/admin/listings/${itemB.listingId}/force-delist`, { actor: admin })
    expect(delistResB.status).toBe(204)
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(itemB.listingId)};`)).toBe('INACTIVE')
    expect(() => stack.createOrder(buyer.id, itemB.listingId)).toThrow()

    // Relist succeeds on INACTIVE for active seller.
    stack.serviceSql(`SELECT public.listing_relist(
      ${quote(seller.id)},
      ${quote(itemB.listingId)},
      ${quote(JSON.stringify({ inStockConfirmed: true, price: 200, conditionDescription: '重新確認書況', photoDeclaration: true, photoPaths: [itemB.photoPath] }))}::jsonb
    );`)
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(itemB.listingId)};`)).toBe('ACTIVE')
  })

  it('[FR-011][FR-020][FR-021][NFR-006][INT-ADM-03] 停用下架在售刊登並保留 LOCKED／SOLD 與原照片 URL，後台全狀態可查而 Browse 僅顯示 ACTIVE', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const seller = stack.createUser({ role: 'MEMBER', active: true })
    const active1 = stack.createListing(seller.id, { status: 'ACTIVE', title: '停用下架書1' })
    const active2 = stack.createListing(seller.id, { status: 'ACTIVE', title: '停用下架書2' })
    const locked = stack.createListing(seller.id, { status: 'LOCKED', title: '鎖定中書' })
    const sold = stack.createListing(seller.id, { status: 'SOLD', title: '已售出書' })

    const suspendRes = await stack.request('POST', `/api/admin/users/${seller.id}/suspend`, { actor: admin })
    expect(suspendRes.status).toBe(204)

    expect(stack.sql(`SELECT count(*) FROM public.listings WHERE seller_id = ${quote(seller.id)} AND status = 'ACTIVE';`)).toBe('0')
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(locked.listingId)};`)).toBe('LOCKED')
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(sold.listingId)};`)).toBe('SOLD')

    // Admin listing endpoints expose all 4 statuses and preserve photo URLs.
    const adminList = await stack.request<Page<AdminListingSummary>>('GET', '/api/admin/listings?page=1&pageSize=50', { actor: admin })
    expect(adminList.status).toBe(200)
    const sellerItems = adminList.data.items.filter(item => item.sellerId === seller.id)
    expect(sellerItems.map(item => item.status).sort()).toEqual(['INACTIVE', 'INACTIVE', 'LOCKED', 'SOLD'])

    const detail = await stack.request<AdminListingDetail>('GET', `/api/admin/listings/${active1.listingId}`, { actor: admin })
    expect(detail.status).toBe(200)
    expect(detail.data.status).toBe('INACTIVE')
    expect(detail.data.photoUrls).toHaveLength(1)
    expect(detail.data.photoUrls[0]).toContain(active1.photoPath)

    // Public Browse excludes delisted books.
    const browseList = await stack.request<{ books: Array<{ id: string }> }>('GET', '/api/books?q=%E5%81%9C%E7%94%A8%E4%B8%8B%E6%9E%B6%E6%9B%B8')
    expect(browseList.status).toBe(200)
    expect(browseList.data.books.some(b => b.id === active1.bookId || b.id === active2.bookId)).toBe(false)

    // Audit records delistedCount=2 for USER_SUSPEND.
    const audits = await stack.request<Page<AuditLogDto>>('GET', '/api/admin/audit-logs?page=1&pageSize=50', { actor: admin })
    const suspendAudit = audits.data.items.find(a => a.actionType === 'USER_SUSPEND' && a.targetId === seller.id)
    expect(suspendAudit?.newState).toEqual({ isActive: false, delistedCount: 2 })
  })

  it('[FR-020][FR-021][NFR-006][INT-ADM-03] 停用與強制下架稽核失敗時皆回 500 並完整回滾帳號與刊登狀態', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const seller = stack.createUser({ role: 'MEMBER', active: true })
    const activeItem = stack.createListing(seller.id, { status: 'ACTIVE', title: '回滾測試書' })

    const delistFail = await stack.withAuditFailure('LISTING_FORCE_DELIST', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/listings/${activeItem.listingId}/force-delist`, { actor: admin }),
    )
    expect(delistFail.status).toBe(500)
    expect(delistFail.data.error.code).toBe('INTERNAL_ERROR')
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(activeItem.listingId)};`)).toBe('ACTIVE')

    const suspendFail = await stack.withAuditFailure('USER_SUSPEND', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${seller.id}/suspend`, { actor: admin }),
    )
    expect(suspendFail.status).toBe(500)
    expect(suspendFail.data.error.code).toBe('INTERNAL_ERROR')
    expect(stack.sql(`SELECT is_active FROM public.users WHERE id = ${quote(seller.id)};`)).toBe('t')
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = ${quote(activeItem.listingId)};`)).toBe('ACTIVE')
  })
})
