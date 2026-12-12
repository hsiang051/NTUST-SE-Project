/**
 * Supabase adapter contract subset with a recording transport. Live data invariants are separate.
 * [FR-017][BR-004][UT-AFS-02] Trusted identity and receivedAt bind to the create RPC.
 * [FR-018][BR-008][NFR-006][UT-AFS-08] Adjudication delegates to one atomic RPC.
 * [FR-019][BR-009][UT-AFS-12] The adapter maps review write conflicts.
 * [FR-019][UT-AFS-14] Public reads use persisted averages and the request client.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { SupabaseAfterSalesRepository } from '#server/modules/after-sales/after-sales.repository'

const buyerId = '10000000-0000-4000-8000-000000000001'
const orderId = '10000000-0000-4000-8000-000000000002'
const disputeId = '10000000-0000-4000-8000-000000000003'
const adminId = '10000000-0000-4000-8000-000000000004'
const reviewId = '10000000-0000-4000-8000-000000000005'
const receivedAt = new Date('2026-12-01T00:00:00.000Z')
const event = {} as H3Event
const rpcRow = { id: disputeId, order_id: orderId }
const reviewInput = { orderId, reviewerId: buyerId, rating: 4, receivedAt }

function setup() {
  const rpc = vi.fn()
  const userFrom = vi.fn()
  const serviceFrom = vi.fn()
  const getServiceRoleClient = vi.fn(() => ({ rpc, from: serviceFrom }) as unknown as SupabaseClient)
  const getUserClient = vi.fn(async () => ({ from: userFrom }) as unknown as SupabaseClient)
  const repo = new SupabaseAfterSalesRepository({ getUserClient, getServiceRoleClient }, event)

  return { repo, rpc, userFrom, serviceFrom, getServiceRoleClient, getUserClient }
}

function readQuery() {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn(),
    maybeSingle: vi.fn(),
    single: vi.fn(),
  }
  return query
}

describe('[FR-017][BR-004][UT-AFS-02] RPC write binding', () => {
  it('[FR-017][BR-004][UT-AFS-02] binds the server identity and receipt time to create_dispute_atomic', async () => {
    const { repo, rpc, getUserClient } = setup()
    const evidencePaths = [`dispute_evidence/${buyerId}/${disputeId}.jpg`]
    rpc.mockResolvedValue({ data: rpcRow, error: null })
    await expect(repo.createDisputeAtomic({
      buyerId, orderId, description: '封面破損', evidencePaths, receivedAt,
    })).resolves.toEqual(rpcRow)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('create_dispute_atomic', {
      p_buyer_id: buyerId,
      p_order_id: orderId,
      p_description: '封面破損',
      p_evidence_paths: evidencePaths,
      p_received_at: receivedAt.toISOString(),
    })
    expect(getUserClient).not.toHaveBeenCalled()
  })

  it('[FR-018][BR-008][NFR-006][UT-AFS-08] delegates the ruling in one RPC without client table writes', async () => {
    const { repo, rpc, serviceFrom } = setup()
    const row = { ...rpcRow, ruling: 'BUYER_FAVORED' }
    rpc.mockResolvedValue({ data: row, error: null })
    await expect(repo.adjudicateDisputeAtomic({
      adminId, disputeId, ruling: 'BUYER_FAVORED',
    })).resolves.toEqual(row)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('adjudicate_dispute_atomic', {
      p_admin_id: adminId,
      p_dispute_id: disputeId,
      p_ruling: 'BUYER_FAVORED',
    })
    expect(serviceFrom).not.toHaveBeenCalled()
  })
})

describe('[FR-019][BR-009][UT-AFS-12] review write conflict', () => {
  it.each([
    { code: 'P0001', message: 'CONFLICT:ALREADY_REVIEWED' },
    { code: '23505', message: 'duplicate key value violates unique constraint' },
  ])('[FR-019][BR-009][UT-AFS-12] translates $code to AppError CONFLICT', async (error) => {
    const { repo, rpc, serviceFrom, userFrom } = setup()
    const profile = readQuery()
    profile.maybeSingle.mockResolvedValue({ data: { nickname: '評價者' }, error: null })
    profile.single.mockResolvedValue({ data: { nickname: '評價者' }, error: null })
    serviceFrom.mockReturnValue(profile)
    userFrom.mockReturnValue(profile)
    rpc.mockResolvedValue({ data: null, error })

    await expect(repo.submitReviewAtomic(reviewInput)).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('submit_review_atomic', {
      p_order_id: orderId,
      p_reviewer_id: buyerId,
      p_rating: 4,
      p_received_at: receivedAt.toISOString(),
      p_comment: null,
    })
  })
})

describe('[FR-019][UT-AFS-14] persisted public average', () => {
  it('[FR-019][UT-AFS-14] uses only public request-client projections and the stored average', async () => {
    const { repo, userFrom, getUserClient, getServiceRoleClient } = setup()
    const profile = readQuery()
    const reviews = readQuery()
    const item = {
      id: reviewId,
      reviewer_nickname: '讀者',
      rating: 5,
      comment: '書況相符',
      created_at: receivedAt.toISOString(),
    }
    profile.maybeSingle.mockResolvedValue({ data: { average_rating: 4.8 }, error: null })
    profile.single.mockResolvedValue({ data: { average_rating: 4.8 }, error: null })
    reviews.range.mockResolvedValue({ data: [item], error: null, count: 4 })
    userFrom.mockImplementation(table => table === 'public_user_profiles' ? profile : reviews)
    await expect(repo.findReviewsByReviewee(event, buyerId, { page: 2, pageSize: 1 }))
      .resolves.toEqual({ items: [item], averageRating: 4.8, total: 4 })
    expect(getUserClient).toHaveBeenCalledWith(event)
    expect(getServiceRoleClient).not.toHaveBeenCalled()
    expect(userFrom.mock.calls.flat().sort()).toEqual(['public_reviews', 'public_user_profiles'])
    expect(profile.eq).toHaveBeenCalledWith('id', buyerId)
    expect(reviews.eq).toHaveBeenCalledWith('reviewee_id', buyerId)
    expect(reviews.range).toHaveBeenCalledWith(1, 1)
  })
})
