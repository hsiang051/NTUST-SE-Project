/**
 * [FR-017][BR-006][NFR-002][UT-AFS-01] Only pending-confirmation orders can be disputed.
 * [FR-017][BR-004][BR-005][UT-AFS-02] Deadline uses the server's request-receipt timestamp.
 * [FR-017][NFR-005][NFR-007][UT-AFS-04] Buyer identity and evidence ownership.
 * [FR-018][BR-007][NFR-005][UT-AFS-05] Seller response and evidence verification.
 * [FR-018][NFR-005][NFR-007][UT-AFS-06] Participant and admin reads, private evidence signing.
 * [FR-018][BR-008][NFR-005][UT-AFS-07] Admin-only adjudication and two allowed rulings.
 * [FR-018][BR-008][BR-013][NFR-002][NFR-006][UT-AFS-08] Buyer-favored adjudication delegation.
 * [FR-018][BR-008][BR-012][NFR-002][UT-AFS-09] Seller-favored adjudication and rejection of a repeat.
 * [FR-024][UT-AFS-16] Open dispute lookup for account deletion.
 */
import type { H3Event } from 'h3'
import type { AfterSalesRepository, DisputeRow } from '#server/modules/after-sales/after-sales.repository'
import type { OrderAfterSalesContext } from '#server/modules/after-sales/dispute.service'
import type { ImageUploadService } from '#server/modules/shared-infra/image-upload.service'
import type { StorageGateway } from '#server/modules/shared-infra/storage.adapter'
import type { AuthContext } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { DisputeService } from '#server/modules/after-sales/dispute.service'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import { AppError } from '#shared/constants/error-codes'
import { AdjudicateDisputeSchema } from '#shared/schemas/after-sales.schema'

const orderId = '10000000-0000-4000-8000-000000000001'
const buyerId = '10000000-0000-4000-8000-000000000002'
const sellerId = '10000000-0000-4000-8000-000000000003'
const strangerId = '10000000-0000-4000-8000-000000000004'
const listingId = '10000000-0000-4000-8000-000000000005'
const disputeId = '10000000-0000-4000-8000-000000000006'
const attachmentId = '20000000-0000-4000-8000-000000000001'
const deadline = Date.parse('2026-01-05T12:00:00.000Z')
const beforeDeadline = new Date(deadline - 1)
const buyerEvidencePath = `dispute_evidence/${buyerId}/${attachmentId}.jpg`
const sellerEvidencePath = `dispute_evidence/${sellerId}/${attachmentId}.jpg`
const input = {
  orderId,
  reason: 'CONDITION_MISMATCH' as const,
  description: '封面破損未揭露',
  evidencePhotoPaths: [buyerEvidencePath],
}

function member(userId: string): AuthContext {
  return { userId, email: 'fixture@example.invalid', role: 'MEMBER', isEmailVerified: true, isActive: true }
}

function setup(status: OrderAfterSalesContext['status'] = 'PENDING_CONFIRMATION') {
  const order: OrderAfterSalesContext = {
    orderId,
    listingId,
    buyerId,
    sellerId,
    status,
    confirmDeadline: new Date(deadline).toISOString(),
    reviewDeadline: null,
  }
  const row: DisputeRow = {
    id: disputeId,
    order_id: orderId,
    initiator_id: buyerId,
    reason: input.reason,
    buyer_description: input.description,
    buyer_evidence_paths: [buyerEvidencePath],
    seller_response: null,
    seller_evidence_paths: [],
    ruling: 'PENDING',
    ruled_by_admin_id: null,
    ruled_at: null,
    created_at: beforeDeadline.toISOString(),
    updated_at: beforeDeadline.toISOString(),
  }
  const getOrderContextForAfterSales = vi.fn<(id: string) => Promise<OrderAfterSalesContext | null>>()
    .mockResolvedValue(order)
  const createDisputeAtomic = vi.fn<AfterSalesRepository['createDisputeAtomic']>().mockResolvedValue(row)
  const verifyOwnedImages = vi.fn<ImageUploadService['verifyOwnedImages']>()
    .mockResolvedValue([{ bucket: 'dispute-evidence', path: buyerEvidencePath, publicUrl: null }])
  const clock = new SystemDeadlineClock()
  vi.spyOn(clock, 'nowUtc').mockReturnValue(new Date(deadline + 1000))
  const service = new DisputeService({
    repo: { createDisputeAtomic },
    orderService: { getOrderContextForAfterSales },
    imageUploadService: { verifyOwnedImages },
    clock,
  })

  return { service, createDisputeAtomic, getOrderContextForAfterSales, verifyOwnedImages }
}

describe('[FR-017][BR-006][NFR-002][UT-AFS-01] buyer dispute state gate', () => {
  const ineligibleStatuses = ['PENDING_SHIPMENT', 'SHIPPING', 'COMPLETED', 'CANCELLED', 'DISPUTED'] as const

  it.each(ineligibleStatuses)('[FR-017][BR-006][NFR-002][UT-AFS-01] rejects %s before writing', async (status) => {
    const { service, verifyOwnedImages, createDisputeAtomic } = setup(status)

    await expect(service.raiseDispute(member(buyerId), input, beforeDeadline))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', httpStatus: 409 })
    expect(verifyOwnedImages).not.toHaveBeenCalled()
    expect(createDisputeAtomic).not.toHaveBeenCalled()
  })
})

describe('[FR-017][BR-004][BR-005][UT-AFS-02] confirmation deadline', () => {
  it('[FR-017][BR-004][UT-AFS-02] delegates once when the request arrived one millisecond before expiry', async () => {
    const { service, getOrderContextForAfterSales, verifyOwnedImages, createDisputeAtomic } = setup()

    const result = await service.raiseDispute(member(buyerId), input, beforeDeadline)

    expect(getOrderContextForAfterSales).toHaveBeenCalledExactlyOnceWith(orderId)
    expect(verifyOwnedImages).toHaveBeenCalledExactlyOnceWith({
      actorId: buyerId,
      purpose: 'dispute_evidence',
      paths: [buyerEvidencePath],
    })
    expect(verifyOwnedImages).toHaveBeenCalledBefore(createDisputeAtomic)
    expect(createDisputeAtomic).toHaveBeenCalledExactlyOnceWith({
      buyerId,
      orderId,
      description: input.description,
      evidencePaths: [buyerEvidencePath],
      receivedAt: beforeDeadline,
    })
    expect(result).toEqual({
      id: disputeId,
      orderId,
      initiatorId: buyerId,
      reason: input.reason,
      buyerDescription: input.description,
      buyerEvidence: [{ path: buyerEvidencePath }],
      sellerResponse: null,
      sellerEvidence: [],
      ruling: 'PENDING',
      ruledByAdminId: null,
      ruledAt: null,
      createdAt: beforeDeadline.toISOString(),
      updatedAt: beforeDeadline.toISOString(),
    })
  })

  it.each([0, 1])('[FR-017][BR-004][BR-005][UT-AFS-02] rejects at D + %i ms without writing', async (ms) => {
    const { service, verifyOwnedImages, createDisputeAtomic } = setup()

    await expect(service.raiseDispute(member(buyerId), input, new Date(deadline + ms)))
      .rejects.toMatchObject({ code: 'DEADLINE_EXPIRED', httpStatus: 422 })
    expect(verifyOwnedImages).not.toHaveBeenCalled()
    expect(createDisputeAtomic).not.toHaveBeenCalled()
  })
})

describe('[FR-017][NFR-005][NFR-007][UT-AFS-04] dispute actor and evidence ownership', () => {
  it.each([['seller', sellerId], ['third party', strangerId]])(
    '[FR-017][NFR-005][UT-AFS-04] rejects the %s before verifying images or writing',
    async (_label, actorId) => {
      const { service, verifyOwnedImages, createDisputeAtomic } = setup()

      await expect(service.raiseDispute(member(actorId), input, beforeDeadline))
        .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
      expect(verifyOwnedImages).not.toHaveBeenCalled()
      expect(createDisputeAtomic).not.toHaveBeenCalled()
    },
  )

  it.each([
    { label: 'another user’s image', path: sellerEvidencePath, code: 'FORBIDDEN', httpStatus: 403 },
    { label: 'a missing image', path: buyerEvidencePath, code: 'IMAGE_NOT_FOUND', httpStatus: 422 },
  ] as const)('[FR-017][NFR-005][NFR-007][UT-AFS-04] rejects $label without writing', async ({ path, code, httpStatus }) => {
    const { service, verifyOwnedImages, createDisputeAtomic } = setup()
    verifyOwnedImages.mockRejectedValueOnce(new AppError(code))

    await expect(service.raiseDispute(member(buyerId), { ...input, evidencePhotoPaths: [path] }, beforeDeadline))
      .rejects.toMatchObject({ code, httpStatus })
    expect(verifyOwnedImages).toHaveBeenCalledExactlyOnceWith({
      actorId: buyerId,
      purpose: 'dispute_evidence',
      paths: [path],
    })
    expect(createDisputeAtomic).not.toHaveBeenCalled()
  })
})

const adminId = '10000000-0000-4000-8000-000000000007'
const secondDisputeId = '10000000-0000-4000-8000-000000000008'
const screenshotPath = `dispute_evidence/${sellerId}/20000000-0000-4000-8000-000000000002.png`
const secondDisputePath = `dispute_evidence/${buyerId}/20000000-0000-4000-8000-000000000003.jpg`
const admin: AuthContext = { ...member(adminId), role: 'ADMIN' }
const event = {} as H3Event
const evidenceUrl = {
  signedUrl: 'https://storage.example.invalid/dispute-evidence/object',
  expiresAt: '2026-01-05T12:05:00.000Z',
}

function setupOpenDispute() {
  const order: OrderAfterSalesContext = {
    orderId,
    listingId,
    buyerId,
    sellerId,
    status: 'DISPUTED',
    confirmDeadline: new Date(deadline).toISOString(),
    reviewDeadline: null,
  }
  const row: DisputeRow = {
    id: disputeId,
    order_id: orderId,
    initiator_id: buyerId,
    reason: 'CONDITION_MISMATCH',
    buyer_description: input.description,
    buyer_evidence_paths: [buyerEvidencePath],
    seller_response: null,
    seller_evidence_paths: [sellerEvidencePath],
    ruling: 'PENDING',
    ruled_by_admin_id: null,
    ruled_at: null,
    created_at: beforeDeadline.toISOString(),
    updated_at: beforeDeadline.toISOString(),
  }
  const summary = { id: row.id, orderId, ruling: row.ruling, createdAt: row.created_at }
  const repo = {
    createDisputeAtomic: vi.fn<AfterSalesRepository['createDisputeAtomic']>(),
    respondDisputeAtomic: vi.fn<AfterSalesRepository['respondDisputeAtomic']>(),
    adjudicateDisputeAtomic: vi.fn<AfterSalesRepository['adjudicateDisputeAtomic']>(),
    findDisputeById: vi.fn<AfterSalesRepository['findDisputeById']>().mockResolvedValue(row),
    findDisputeByOrderId: vi.fn<AfterSalesRepository['findDisputeByOrderId']>().mockResolvedValue(row),
    listDisputesForAdmin: vi.fn<AfterSalesRepository['listDisputesForAdmin']>()
      .mockResolvedValue({ items: [summary], total: 1 }),
    findDisputeForAdmin: vi.fn<AfterSalesRepository['findDisputeForAdmin']>().mockResolvedValue(row),
    findDisputeForAuthCheck: vi.fn<AfterSalesRepository['findDisputeForAuthCheck']>()
      .mockImplementation(async (actorId, id) => ({
        activeActorRole: actorId === adminId ? 'ADMIN' : 'MEMBER',
        dispute: {
          orderId,
          ruling: row.ruling,
          buyerEvidencePaths: id === secondDisputeId ? [secondDisputePath] : row.buyer_evidence_paths,
          sellerEvidencePaths: id === secondDisputeId ? [] : row.seller_evidence_paths,
        },
      })),
    hasOpenDisputesForUser: vi.fn<AfterSalesRepository['hasOpenDisputesForUser']>()
      .mockImplementation(async userId => [buyerId, sellerId].includes(userId) && row.ruling === 'PENDING'),
  } satisfies AfterSalesRepository
  const getOrderContextForAfterSales = vi.fn().mockResolvedValue(order)
  const createSignedUrl = vi.fn<StorageGateway['createSignedUrl']>().mockResolvedValue(evidenceUrl)
  const verifyOwnedImages = vi.fn<ImageUploadService['verifyOwnedImages']>()
    .mockImplementation(async ({ paths }) => paths.map(path => ({ bucket: 'dispute-evidence', path, publicUrl: null })))
  const service = new DisputeService({
    repo,
    orderService: { getOrderContextForAfterSales },
    imageUploadService: { verifyOwnedImages },
    storage: { createSignedUrl },
    clock: new SystemDeadlineClock(),
  })

  return { service, repo, order, row, summary, createSignedUrl, verifyOwnedImages }
}

describe('[FR-018][BR-007][NFR-005][UT-AFS-05] seller response', () => {
  const response = '寄出前的實拍照片與對話截圖'
  const responseInput = { response, evidencePhotoPaths: [sellerEvidencePath, screenshotPath] }

  it('[FR-018][BR-007][UT-AFS-05] verifies photos and screenshots before one atomic response', async () => {
    const { service, repo, row, verifyOwnedImages } = setupOpenDispute()
    repo.respondDisputeAtomic.mockResolvedValue({
      ...row,
      seller_response: response,
      seller_evidence_paths: responseInput.evidencePhotoPaths,
    })

    await expect(service.submitSellerResponse(member(sellerId), disputeId, responseInput)).resolves.toMatchObject({
      sellerResponse: response,
      sellerEvidence: [{ path: sellerEvidencePath }, { path: screenshotPath }],
    })
    expect(verifyOwnedImages).toHaveBeenCalledExactlyOnceWith({
      actorId: sellerId,
      purpose: 'dispute_evidence',
      paths: responseInput.evidencePhotoPaths,
    })
    expect(verifyOwnedImages).toHaveBeenCalledBefore(repo.respondDisputeAtomic)
    expect(repo.respondDisputeAtomic).toHaveBeenCalledExactlyOnceWith({
      sellerId,
      disputeId,
      response,
      evidencePaths: responseInput.evidencePhotoPaths,
    })
  })

  it('[FR-018][BR-007][UT-AFS-05] accepts a text response without attachments', async () => {
    const { service, repo, row, verifyOwnedImages } = setupOpenDispute()
    repo.respondDisputeAtomic.mockResolvedValue({ ...row, seller_response: response, seller_evidence_paths: [] })

    await expect(service.submitSellerResponse(member(sellerId), disputeId, { response, evidencePhotoPaths: [] }))
      .resolves.toMatchObject({ sellerResponse: response, sellerEvidence: [] })
    expect(verifyOwnedImages).not.toHaveBeenCalled()
    expect(repo.respondDisputeAtomic).toHaveBeenCalledExactlyOnceWith({
      sellerId,
      disputeId,
      response,
      evidencePaths: [],
    })
  })

  it('[FR-018][NFR-005][UT-AFS-05] rejects a seller who does not own the order', async () => {
    const { service, repo, verifyOwnedImages } = setupOpenDispute()

    await expect(service.submitSellerResponse(member(strangerId), disputeId, responseInput))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    expect(verifyOwnedImages).not.toHaveBeenCalled()
    expect(repo.respondDisputeAtomic).not.toHaveBeenCalled()
  })

  it('[FR-018][NFR-005][UT-AFS-05] rejects a response to an adjudicated dispute', async () => {
    const { service, repo, row, order, verifyOwnedImages } = setupOpenDispute()
    row.ruling = 'BUYER_FAVORED'
    order.status = 'CANCELLED'

    await expect(service.submitSellerResponse(member(sellerId), disputeId, responseInput))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', httpStatus: 409 })
    expect(verifyOwnedImages).not.toHaveBeenCalled()
    expect(repo.respondDisputeAtomic).not.toHaveBeenCalled()
    expect(row.seller_evidence_paths).toEqual([sellerEvidencePath])
  })
})

describe('[FR-018][NFR-005][UT-AFS-06] dispute detail authorization', () => {
  it.each([['buyer', buyerId], ['seller', sellerId]])(
    '[FR-018][NFR-005][UT-AFS-06] allows the %s to read by dispute ID and order ID',
    async (_label, userId) => {
      const { service, repo } = setupOpenDispute()
      const evidence = {
        buyerEvidence: [{ path: buyerEvidencePath }],
        sellerEvidence: [{ path: sellerEvidencePath }],
      }

      await expect(service.getDisputeById(member(userId), event, disputeId)).resolves.toMatchObject(evidence)
      await expect(service.getDisputeByOrderId(member(userId), event, orderId)).resolves.toMatchObject(evidence)
      expect(repo.findDisputeById).toHaveBeenCalledExactlyOnceWith(event, disputeId)
      expect(repo.findDisputeByOrderId).toHaveBeenCalledExactlyOnceWith(event, orderId)
    },
  )

  it('[FR-018][NFR-005][UT-AFS-06] denies a third party on both participant endpoints', async () => {
    const { service } = setupOpenDispute()

    await expect(service.getDisputeById(member(strangerId), event, disputeId))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    await expect(service.getDisputeByOrderId(member(strangerId), event, orderId))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
  })

  it('[FR-018][FR-023][NFR-005][UT-AFS-06] allows admin listing and detail with evidence references', async () => {
    const { service, repo, summary } = setupOpenDispute()
    const page = { page: 1, pageSize: 20 }

    await expect(service.listDisputesForAdmin(admin, page)).resolves.toEqual({ items: [summary], total: 1 })
    await expect(service.getDisputeForAdmin(admin, disputeId)).resolves.toMatchObject({
      ...summary,
      buyerEvidence: [{ path: buyerEvidencePath }],
      sellerEvidence: [{ path: sellerEvidencePath }],
    })
    expect(repo.listDisputesForAdmin).toHaveBeenCalledExactlyOnceWith(page)
    expect(repo.findDisputeForAdmin).toHaveBeenCalledExactlyOnceWith(disputeId)
  })

  it('[FR-018][FR-023][NFR-005][UT-AFS-06] blocks admin reads by a member before querying', async () => {
    const { service, repo } = setupOpenDispute()

    await expect(service.listDisputesForAdmin(member(buyerId), { page: 1, pageSize: 20 }))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    await expect(service.getDisputeForAdmin(member(buyerId), disputeId))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    expect(repo.listDisputesForAdmin).not.toHaveBeenCalled()
    expect(repo.findDisputeForAdmin).not.toHaveBeenCalled()
  })
})

describe('[FR-018][NFR-005][NFR-007][UT-AFS-06] scoped evidence links', () => {
  it.each([
    { role: 'buyer', actor: member(buyerId) },
    { role: 'seller', actor: member(sellerId) },
    { role: 'admin', actor: admin },
  ])('[FR-018][NFR-005][UT-AFS-06] signs both parties’ attachments for the $role', async ({ actor }) => {
    const { service, repo, createSignedUrl } = setupOpenDispute()

    for (const path of [buyerEvidencePath, sellerEvidencePath]) {
      createSignedUrl.mockClear()
      repo.findDisputeForAuthCheck.mockClear()
      await expect(service.getEvidenceSignedUrl(actor, disputeId, path)).resolves.toEqual(evidenceUrl)
      expect(repo.findDisputeForAuthCheck).toHaveBeenCalledExactlyOnceWith(actor.userId, disputeId)
      expect(createSignedUrl).toHaveBeenCalledExactlyOnceWith('dispute-evidence', path, 300)
    }
  })

  it.each([
    { label: 'a third party', actor: member(strangerId), path: buyerEvidencePath },
    { label: 'an admin claim with the current role MEMBER', actor: { ...member(strangerId), role: 'ADMIN' as const }, path: buyerEvidencePath },
    { label: 'a valid path from another case', actor: member(buyerId), path: secondDisputePath },
    { label: 'a similar prefix', actor: admin, path: `${buyerEvidencePath}.extra` },
  ])('[FR-018][NFR-005][NFR-007][UT-AFS-06] rejects $label without signing', async ({ actor, path }) => {
    const { service, createSignedUrl } = setupOpenDispute()

    await expect(service.getEvidenceSignedUrl(actor, disputeId, path))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it.each(['suspended', 'deleted'])('[FR-018][NFR-005][UT-AFS-06] rejects a %s account despite its previously active context', async () => {
    const { service, repo, createSignedUrl } = setupOpenDispute()
    repo.findDisputeForAuthCheck.mockResolvedValueOnce({
      activeActorRole: null,
      dispute: { orderId, ruling: 'PENDING', buyerEvidencePaths: [buyerEvidencePath], sellerEvidencePaths: [] },
    })

    await expect(service.getEvidenceSignedUrl(member(buyerId), disputeId, buyerEvidencePath))
      .rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED', httpStatus: 403 })
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it('[FR-018][NFR-005][UT-AFS-06] reports a missing dispute without signing', async () => {
    const { service, repo, createSignedUrl } = setupOpenDispute()
    repo.findDisputeForAuthCheck.mockResolvedValueOnce({ activeActorRole: 'ADMIN', dispute: null })

    await expect(service.getEvidenceSignedUrl(admin, disputeId, buyerEvidencePath))
      .rejects.toMatchObject({ code: 'NOT_FOUND', httpStatus: 404 })
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it('[FR-018][UT-AFS-06] propagates a Storage outage with no link', async () => {
    const { service, createSignedUrl } = setupOpenDispute()
    createSignedUrl.mockRejectedValueOnce(new AppError('EXTERNAL_SERVICE_UNAVAILABLE'))

    await expect(service.getEvidenceSignedUrl(admin, disputeId, buyerEvidencePath))
      .rejects.toMatchObject({ code: 'EXTERNAL_SERVICE_UNAVAILABLE', httpStatus: 503 })
    expect(createSignedUrl).toHaveBeenCalledExactlyOnceWith('dispute-evidence', buyerEvidencePath, 300)
  })
})

describe('[FR-018][BR-008][NFR-005][UT-AFS-07] adjudication authorization', () => {
  it('[FR-018][BR-008][NFR-005][UT-AFS-07] rejects a member before invoking the RPC', async () => {
    const { service, repo } = setupOpenDispute()

    await expect(service.adjudicateDispute(member(buyerId), disputeId, { ruling: 'BUYER_FAVORED' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    expect(repo.adjudicateDisputeAtomic).not.toHaveBeenCalled()
  })

  it.each(['BUYER_FAVORED', 'SELLER_FAVORED'])('[FR-018][BR-008][UT-AFS-07] accepts %s', (ruling) => {
    expect(AdjudicateDisputeSchema.parse({ ruling })).toEqual({ ruling })
  })

  it.each([['missing ruling', {}], ['pending ruling', { ruling: 'PENDING' }], ['unknown ruling', { ruling: 'REFUND' }]])(
    '[FR-018][BR-008][UT-AFS-07] rejects a %s',
    (_label, decision) => {
      expect(AdjudicateDisputeSchema.safeParse(decision).success).toBe(false)
    },
  )
})

describe('[FR-018][BR-008][BR-013][NFR-002][NFR-006][UT-AFS-08] buyer-favored adjudication', () => {
  it('[FR-018][BR-008][BR-013][NFR-002][NFR-006][UT-AFS-08] delegates the buyer-favored ruling once', async () => {
    const { service, repo, row, order } = setupOpenDispute()
    const listing = { status: 'LOCKED' }
    const ruledAt = '2026-01-05T12:00:00.000Z'
    repo.adjudicateDisputeAtomic.mockImplementationOnce(async () => {
      order.status = 'CANCELLED'
      listing.status = 'INACTIVE'
      return { ...row, ruling: 'BUYER_FAVORED', ruled_by_admin_id: adminId, ruled_at: ruledAt }
    })

    await expect(service.adjudicateDispute(admin, disputeId, { ruling: 'BUYER_FAVORED' })).resolves.toMatchObject({
      ruling: 'BUYER_FAVORED',
      ruledByAdminId: adminId,
      ruledAt,
    })
    expect(repo.adjudicateDisputeAtomic).toHaveBeenCalledExactlyOnceWith({ adminId, disputeId, ruling: 'BUYER_FAVORED' })
    expect(order).toMatchObject({ status: 'CANCELLED', reviewDeadline: null })
    expect(listing.status).toBe('INACTIVE')
  })
})

describe('[FR-018][BR-008][BR-012][NFR-002][UT-AFS-09] seller-favored adjudication', () => {
  it('[FR-018][BR-008][BR-012][NFR-002][UT-AFS-09] delegates completion once and rejects a repeated ruling', async () => {
    const { service, repo, row, order } = setupOpenDispute()
    const listing = { status: 'LOCKED' }
    const ruledAt = '2026-01-05T12:00:00.000Z'
    const persistedDeadline = '2026-01-07T12:00:00.000Z'
    repo.adjudicateDisputeAtomic.mockImplementationOnce(async () => {
      Object.assign(order, { status: 'COMPLETED', reviewDeadline: persistedDeadline })
      listing.status = 'SOLD'
      Object.assign(row, { ruling: 'SELLER_FAVORED', ruled_by_admin_id: adminId, ruled_at: ruledAt })
      return row
    })

    await expect(service.adjudicateDispute(admin, disputeId, { ruling: 'SELLER_FAVORED' })).resolves.toMatchObject({
      ruling: 'SELLER_FAVORED',
      ruledByAdminId: adminId,
      ruledAt,
    })
    expect(order).toMatchObject({ status: 'COMPLETED', reviewDeadline: persistedDeadline })
    expect(listing.status).toBe('SOLD')
    await expect(service.adjudicateDispute(admin, disputeId, { ruling: 'BUYER_FAVORED' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', httpStatus: 409 })
    expect(repo.adjudicateDisputeAtomic).toHaveBeenCalledExactlyOnceWith({ adminId, disputeId, ruling: 'SELLER_FAVORED' })
    expect(row.ruling).toBe('SELLER_FAVORED')
  })
})

describe('[FR-024][UT-AFS-16] dispute lookup for account deletion', () => {
  it.each([
    { ruling: 'PENDING', isOpen: true },
    { ruling: 'BUYER_FAVORED', isOpen: false },
    { ruling: 'SELLER_FAVORED', isOpen: false },
  ] as const)('[FR-024][UT-AFS-16] reports $ruling for both parties', async ({ ruling, isOpen }) => {
    const { service, repo, row } = setupOpenDispute()
    row.ruling = ruling

    await expect(service.hasOpenDisputesForUser(buyerId)).resolves.toBe(isOpen)
    await expect(service.hasOpenDisputesForUser(sellerId)).resolves.toBe(isOpen)
    expect(repo.hasOpenDisputesForUser.mock.calls).toEqual([[buyerId], [sellerId]])
  })
})
