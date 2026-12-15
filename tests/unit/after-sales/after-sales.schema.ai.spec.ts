/**
 * [FR-017][BR-007][UT-AFS-03] Buyer dispute reason, description and evidence limits.
 * [FR-018][BR-007][UT-AFS-03] Seller response and optional evidence limits.
 * [FR-017][NFR-005][UT-AFS-04] Dispute bodies cannot supply the actor identity.
 * [FR-019][NFR-005][UT-AFS-13] Review rating, comment and fields protected from client input.
 * [FR-019][UT-AFS-14] Review queries require exactly one target and bounded pagination.
 */
import { describe, expect, it } from 'vitest'
import { toHttpError } from '#server/utils/http-error'
import { CreateDisputeSchema, CreateReviewSchema, ListReviewsQuerySchema, SellerDisputeResponseSchema } from '#shared/schemas/after-sales.schema'

const orderId = '10000000-0000-4000-8000-000000000001'
const buyerId = '10000000-0000-4000-8000-000000000002'
const sellerId = '10000000-0000-4000-8000-000000000003'
const paths = (count: number) => Array.from({ length: count }, (_, index) =>
  `dispute_evidence/${buyerId}/20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}.jpg`,
)
const [firstPath] = paths(1)
const dispute = {
  orderId,
  reason: 'CONDITION_MISMATCH',
  description: '封面破損未揭露',
  evidencePhotoPaths: paths(1),
}

describe('[FR-017][BR-007][UT-AFS-03] buyer dispute schema', () => {
  it.each([[1, '破'], [10, '破'.repeat(2000)]])(
    '[FR-017][BR-007][UT-AFS-03] accepts and trims text with %i valid evidence paths',
    (count, description) => {
      const evidencePhotoPaths = paths(count)
      expect(CreateDisputeSchema.parse({
        ...dispute,
        description: ` ${description} `,
        evidencePhotoPaths: evidencePhotoPaths.map(path => ` ${path} `),
      })).toEqual({ ...dispute, description, evidencePhotoPaths })
    },
  )

  it.each([
    ['another reason', { reason: 'LATE_SHIPMENT' }],
    ['blank text', { description: ' \t\n ' }],
    ['2001 characters', { description: '破'.repeat(2001) }],
    ['zero attachments', { evidencePhotoPaths: [] }],
    ['11 attachments', { evidencePhotoPaths: paths(11) }],
    ['duplicate paths after trimming', { evidencePhotoPaths: [firstPath, ` ${firstPath} `] }],
  ])('[FR-017][BR-007][UT-AFS-03] rejects %s', (_label, overrides) => {
    expect(CreateDisputeSchema.safeParse({ ...dispute, ...overrides }).success).toBe(false)
  })
})

describe('[FR-018][BR-007][UT-AFS-03] seller dispute response schema', () => {
  it('[FR-018][BR-007][UT-AFS-03] defaults omitted attachments to an empty array and trims text', () => {
    expect(SellerDisputeResponseSchema.parse({ response: ' 補 ' })).toEqual({
      response: '補',
      evidencePhotoPaths: [],
    })
  })

  it.each([[0, '補'], [1, '補'], [10, '補'.repeat(2000)]])(
    '[FR-018][BR-007][UT-AFS-03] accepts and trims text with %i valid evidence paths',
    (count, response) => {
      const evidencePhotoPaths = paths(count)
      expect(SellerDisputeResponseSchema.parse({
        response: ` ${response} `,
        evidencePhotoPaths: evidencePhotoPaths.map(path => ` ${path} `),
      })).toEqual({ response, evidencePhotoPaths })
    },
  )

  it.each([
    ['blank text', { response: ' \t\n ' }],
    ['2001 characters', { response: '補'.repeat(2001) }],
    ['11 attachments', { evidencePhotoPaths: paths(11) }],
    ['duplicate paths after trimming', { evidencePhotoPaths: [firstPath, ` ${firstPath} `] }],
  ])('[FR-018][BR-007][UT-AFS-03] rejects %s', (_label, overrides) => {
    expect(SellerDisputeResponseSchema.safeParse({ response: '書況照片已補上', ...overrides }).success).toBe(false)
  })
})

describe('[FR-017][NFR-005][UT-AFS-04] protected dispute fields', () => {
  it('[FR-017][NFR-005][UT-AFS-04] rejects a client-supplied actorId', () => {
    expect(CreateDisputeSchema.safeParse({ ...dispute, actorId: sellerId }).success).toBe(false)
  })
})

describe('[FR-019][NFR-005][UT-AFS-13] review submission schema', () => {
  it.each([1, 5])('[FR-019][UT-AFS-13] accepts %i stars without a comment', (rating) => {
    expect(CreateReviewSchema.parse({ orderId, rating })).toEqual({ orderId, rating })
  })

  it.each([0, 6, 4.5])('[FR-019][UT-AFS-13] maps invalid rating %s to HTTP 400', (rating) => {
    const result = CreateReviewSchema.safeParse({ orderId, rating })
    expect(result.success).toBe(false)
    expect(toHttpError(result.error, 'review-schema-test').statusCode).toBe(400)
  })

  it('[FR-019][UT-AFS-13] gives a choice prompt when rating is missing', () => {
    const result = CreateReviewSchema.safeParse({ orderId })
    expect(result.success).toBe(false)
    expect(result.error?.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: ['rating'], message: '請選擇 1～5 顆星等' }),
    ]))
    expect(toHttpError(result.error, 'review-schema-test').statusCode).toBe(400)
  })

  it('[FR-019][UT-AFS-13] accepts a trimmed comment of 500 characters', () => {
    const comment = '好'.repeat(500)
    expect(CreateReviewSchema.parse({ orderId, rating: 4, comment: ` ${comment} ` }))
      .toEqual({ orderId, rating: 4, comment })
  })

  it('[FR-019][UT-AFS-13] rejects a comment of 501 characters', () => {
    expect(CreateReviewSchema.safeParse({ orderId, rating: 4, comment: '好'.repeat(501) }).success).toBe(false)
  })

  it.each(['reviewerId', 'revieweeId'])('[FR-019][NFR-005][UT-AFS-13] rejects a client-supplied %s', (field) => {
    expect(CreateReviewSchema.safeParse({ orderId, rating: 4, [field]: sellerId }).success).toBe(false)
  })
})

describe('[FR-019][UT-AFS-14] review listing query schema', () => {
  it('[FR-019][UT-AFS-14] defaults the pagination of a user query', () => {
    expect(ListReviewsQuerySchema.parse({ userId: buyerId })).toEqual({ userId: buyerId, page: 1, pageSize: 20 })
  })

  it('[FR-019][UT-AFS-14] accepts an order-only query and coerces pagination', () => {
    expect(ListReviewsQuerySchema.parse({ orderId, page: '2', pageSize: '50' }))
      .toEqual({ orderId, page: 2, pageSize: 50 })
  })

  it.each([
    ['no target', {}],
    ['two targets', { userId: buyerId, orderId }],
    ['page zero', { userId: buyerId, page: '0' }],
    ['a fractional page', { userId: buyerId, page: '1.5' }],
    ['page size greater than 50', { userId: buyerId, pageSize: '51' }],
  ])('[FR-019][UT-AFS-14] rejects %s', (_label, query) => {
    expect(ListReviewsQuerySchema.safeParse(query).success).toBe(false)
  })
})
