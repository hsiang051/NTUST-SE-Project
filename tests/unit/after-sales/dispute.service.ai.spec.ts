/**
 * [FR-017][BR-006][NFR-002][UT-AFS-01] Only pending-confirmation orders can be disputed.
 * [FR-017][BR-004][BR-005][UT-AFS-02] Deadline uses the server's request-receipt timestamp.
 * [FR-017][NFR-005][NFR-007][UT-AFS-04] Buyer identity and evidence ownership.
 */
import type { AfterSalesRepository, DisputeRow } from '#server/modules/after-sales/after-sales.repository'
import type { OrderAfterSalesContext } from '#server/modules/after-sales/dispute.service'
import type { ImageUploadService } from '#server/modules/shared-infra/image-upload.service'
import type { AuthContext } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { DisputeService } from '#server/modules/after-sales/dispute.service'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import { AppError } from '#shared/constants/error-codes'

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
