import type { H3Event } from 'h3'
import type { AdminDisputeSummary, Page, PageQuery, Ruling } from '#shared/types/admin'
import type { DisputeReason, DisputeRuling } from '#shared/types/after-sales'
import type { SystemRole } from '#shared/types/auth'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import { z } from 'zod'
import { AppError, isErrorCode } from '#shared/constants/error-codes'

export interface DisputeRow {
  id: string
  order_id: string
  initiator_id: string
  reason: DisputeReason
  buyer_description: string
  buyer_evidence_paths: string[]
  seller_response: string | null
  seller_evidence_paths: string[]
  ruling: DisputeRuling
  ruled_by_admin_id: string | null
  ruled_at: string | null
  created_at: string
  updated_at: string
}

export interface EvidenceAccessContext {
  activeActorRole: SystemRole | null
  dispute: {
    orderId: string
    ruling: DisputeRuling
    buyerEvidencePaths: string[]
    sellerEvidencePaths: string[]
  } | null
}

export interface AfterSalesRepository {
  createDisputeAtomic(params: {
    buyerId: string
    orderId: string
    description: string
    evidencePaths: string[]
    receivedAt: Date
  }): Promise<DisputeRow>
  respondDisputeAtomic(params: {
    sellerId: string
    disputeId: string
    response: string
    evidencePaths: string[]
  }): Promise<DisputeRow>
  adjudicateDisputeAtomic(params: {
    adminId: string
    disputeId: string
    ruling: Ruling
  }): Promise<DisputeRow>
  findDisputeById(event: H3Event, disputeId: string): Promise<DisputeRow | null>
  findDisputeByOrderId(event: H3Event, orderId: string): Promise<DisputeRow | null>
  listDisputesForAdmin(query: PageQuery): Promise<Page<AdminDisputeSummary>>
  findDisputeForAdmin(disputeId: string): Promise<DisputeRow | null>
  findDisputeForAuthCheck(actorId: string, disputeId: string): Promise<EvidenceAccessContext>
  hasOpenDisputesForUser(userId: string): Promise<boolean>
}

export interface PublicReviewRow {
  id: string
  reviewer_nickname: string
  rating: number
  comment: string | null
  created_at: string
}

export interface ReviewViewRow extends PublicReviewRow {
  order_id: string
  reviewer_id: string
  reviewee_id: string
}

export interface ReviewRepository {
  submitReviewAtomic(params: {
    orderId: string
    reviewerId: string
    rating: number
    receivedAt: Date
    comment?: string
  }): Promise<{ review: ReviewViewRow, averageRating: number }>
  findReviewsByOrderId(event: H3Event, orderId: string): Promise<ReviewViewRow[]>
  findReviewsByReviewee(event: H3Event, userId: string, query: PageQuery): Promise<{
    items: PublicReviewRow[]
    averageRating: number | null
    total: number
  }>
}

const disputeColumns = 'id,order_id,initiator_id,reason,buyer_description,buyer_evidence_paths,seller_response,seller_evidence_paths,ruling,ruled_by_admin_id,ruled_at,created_at,updated_at'
const publicReviewColumns = 'id,reviewer_nickname,rating,comment,created_at'

function requireNonEmptyString(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new AppError('INTERNAL_ERROR')
  return value
}

function parseNullableText(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new AppError('INTERNAL_ERROR')
  return value
}

function parseRating(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new AppError('INTERNAL_ERROR')
  }
  return value
}

function parseAverageRating(value: unknown): number {
  const parsed = typeof value === 'string' && value.trim().length > 0 ? Number(value) : value
  if (typeof parsed !== 'number' || !Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
    throw new AppError('INTERNAL_ERROR')
  }
  return parsed
}

function parseNullableAverageRating(value: unknown): number | null {
  if (value === null || value === undefined) return null
  return parseAverageRating(value)
}

function mapReviewRpcRow(raw: unknown, reviewerNickname: string) {
  if (!raw || typeof raw !== 'object') throw new AppError('INTERNAL_ERROR')
  const row = raw as Record<string, unknown>
  return {
    review: {
      id: requireNonEmptyString(row.review_id),
      order_id: requireNonEmptyString(row.order_id),
      reviewer_id: requireNonEmptyString(row.reviewer_id),
      reviewee_id: requireNonEmptyString(row.reviewee_id),
      reviewer_nickname: reviewerNickname,
      rating: parseRating(row.rating),
      // Generated database.types.ts types RETURNS TABLE comment as non-null string even when SQL returns NULL.
      comment: parseNullableText(row.comment),
      created_at: requireNonEmptyString(row.created_at),
    } satisfies ReviewViewRow,
    averageRating: parseAverageRating(row.updated_average_rating),
  }
}

function mapPublicReviewRow(raw: unknown): PublicReviewRow {
  if (!raw || typeof raw !== 'object') throw new AppError('INTERNAL_ERROR')
  const row = raw as Record<string, unknown>
  return {
    id: requireNonEmptyString(row.id),
    reviewer_nickname: requireNonEmptyString(row.reviewer_nickname),
    rating: parseRating(row.rating),
    comment: parseNullableText(row.comment),
    created_at: requireNonEmptyString(row.created_at),
  }
}

function mapOrderReviewRow(raw: unknown, nicknames: Map<string, string>): ReviewViewRow {
  if (!raw || typeof raw !== 'object') throw new AppError('INTERNAL_ERROR')
  const row = raw as Record<string, unknown>
  const reviewerId = requireNonEmptyString(row.reviewer_id)
  const nickname = nicknames.get(reviewerId)
  if (nickname === undefined) throw new AppError('INTERNAL_ERROR')
  return {
    id: requireNonEmptyString(row.id),
    order_id: requireNonEmptyString(row.order_id),
    reviewer_id: reviewerId,
    reviewee_id: requireNonEmptyString(row.reviewee_id),
    reviewer_nickname: nickname,
    rating: parseRating(row.rating),
    comment: parseNullableText(row.comment),
    created_at: requireNonEmptyString(row.created_at),
  }
}

function rpcError(error: { code: string, message: string }): AppError {
  if (error.code === '23505') return new AppError('CONFLICT')
  if (error.code === 'P0001') {
    const code = error.message.split(':', 1)[0]
    if (isErrorCode(code)) return new AppError(code)
  }
  return new AppError('INTERNAL_ERROR')
}

export class SupabaseAfterSalesRepository implements AfterSalesRepository, ReviewRepository {
  constructor(
    private readonly clients: SupabaseClientProvider,
    private readonly event: H3Event,
  ) {}

  createDisputeAtomic(params: Parameters<AfterSalesRepository['createDisputeAtomic']>[0]): Promise<DisputeRow> {
    return this.rpcOne('create_dispute_atomic', {
      p_buyer_id: params.buyerId,
      p_order_id: params.orderId,
      p_description: params.description,
      p_evidence_paths: params.evidencePaths,
      p_received_at: params.receivedAt.toISOString(),
    })
  }

  respondDisputeAtomic(params: Parameters<AfterSalesRepository['respondDisputeAtomic']>[0]): Promise<DisputeRow> {
    return this.rpcOne('respond_dispute_atomic', {
      p_seller_id: params.sellerId,
      p_dispute_id: params.disputeId,
      p_response: params.response,
      p_evidence_paths: params.evidencePaths,
    })
  }

  adjudicateDisputeAtomic(params: Parameters<AfterSalesRepository['adjudicateDisputeAtomic']>[0]): Promise<DisputeRow> {
    return this.rpcOne('adjudicate_dispute_atomic', {
      p_admin_id: params.adminId,
      p_dispute_id: params.disputeId,
      p_ruling: params.ruling,
    })
  }

  findDisputeById(event: H3Event, disputeId: string) {
    return this.findDispute(event, 'id', disputeId)
  }

  findDisputeByOrderId(event: H3Event, orderId: string) {
    return this.findDispute(event, 'order_id', orderId)
  }

  findDisputeForAdmin(disputeId: string) {
    return this.findDisputeById(this.event, disputeId)
  }

  async listDisputesForAdmin({ page, pageSize }: PageQuery): Promise<Page<AdminDisputeSummary>> {
    const client = await this.clients.getUserClient(this.event)
    const offset = (page - 1) * pageSize
    const { data, count, error } = await client.from('disputes')
      .select('id,order_id,ruling,created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)
      .overrideTypes<Pick<DisputeRow, 'id' | 'order_id' | 'ruling' | 'created_at'>[], { merge: false }>()
    if (error?.code === 'PGRST103') {
      const total = await client.from('disputes').select('id', { head: true, count: 'exact' })
      if (total.error || total.count === null) throw new AppError('INTERNAL_ERROR')
      return { items: [], total: total.count }
    }
    if (error || count === null) throw new AppError('INTERNAL_ERROR')
    return {
      items: data.map(row => ({ id: row.id, orderId: row.order_id, ruling: row.ruling, createdAt: row.created_at })),
      total: count,
    }
  }

  async findDisputeForAuthCheck(actorId: string, disputeId: string): Promise<EvidenceAccessContext> {
    const client = this.clients.getServiceRoleClient()
    const account = await client.from('users').select('role')
      .eq('id', actorId).eq('is_active', true).is('deleted_at', null).maybeSingle()
    if (account.error) throw new AppError('INTERNAL_ERROR')
    const activeActorRole = account.data?.role
    if (activeActorRole !== 'MEMBER' && activeActorRole !== 'ADMIN') return { activeActorRole: null, dispute: null }

    const { data, error } = await client.from('disputes')
      .select('order_id,ruling,buyer_evidence_paths,seller_evidence_paths')
      .eq('id', disputeId).maybeSingle()
      .overrideTypes<Pick<DisputeRow, 'order_id' | 'ruling' | 'buyer_evidence_paths' | 'seller_evidence_paths'>, { merge: false }>()
    if (error) throw new AppError('INTERNAL_ERROR')
    return {
      activeActorRole,
      dispute: data && {
        orderId: data.order_id,
        ruling: data.ruling,
        buyerEvidencePaths: data.buyer_evidence_paths,
        sellerEvidencePaths: data.seller_evidence_paths,
      },
    }
  }

  async hasOpenDisputesForUser(userId: string): Promise<boolean> {
    const id = z.uuid().parse(userId)
    const { data, error } = await this.clients.getServiceRoleClient().from('disputes')
      .select('id,orders!inner()')
      .eq('ruling', 'PENDING')
      .or(`buyer_id.eq.${id},seller_id.eq.${id}`, { referencedTable: 'orders' })
      .limit(1)
    if (error) throw new AppError('INTERNAL_ERROR')
    return data.length > 0
  }

  async submitReviewAtomic(params: Parameters<ReviewRepository['submitReviewAtomic']>[0]) {
    // Obtain the public display name before committing the write.
    const { data: profile, error } = await this.clients.getServiceRoleClient().from('public_user_profiles')
      .select('nickname').eq('id', params.reviewerId).maybeSingle()
    if (error) throw new AppError('INTERNAL_ERROR')
    if (!profile) throw new AppError('ACCOUNT_SUSPENDED')
    const reviewerNickname = requireNonEmptyString(profile.nickname)
    const result = await this.rpcOne<unknown>('submit_review_atomic', {
      p_order_id: params.orderId,
      p_reviewer_id: params.reviewerId,
      p_rating: params.rating,
      p_received_at: params.receivedAt.toISOString(),
      p_comment: params.comment ?? null,
    })
    return mapReviewRpcRow(result, reviewerNickname)
  }

  async findReviewsByOrderId(event: H3Event, orderId: string): Promise<ReviewViewRow[]> {
    const client = await this.clients.getUserClient(event)
    const { data: reviews, error } = await client.from('reviews')
      .select('id,order_id,reviewer_id,reviewee_id,rating,comment,created_at')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .overrideTypes<Omit<ReviewViewRow, 'reviewer_nickname'>[], { merge: false }>()
    if (error) throw new AppError('INTERNAL_ERROR')
    if (!reviews.length) return []

    const reviewerIds = [...new Set(reviews.map(row => row.reviewer_id))]
    const profiles = await client.from('public_user_profiles').select('id,nickname').in('id', reviewerIds)
      .overrideTypes<{ id: string, nickname: string | null }[], { merge: false }>()
    if (profiles.error) throw new AppError('INTERNAL_ERROR')
    const nicknames = new Map(profiles.data.map(row => [requireNonEmptyString(row.id), requireNonEmptyString(row.nickname)]))
    return reviews.map(row => mapOrderReviewRow(row, nicknames))
  }

  async findReviewsByReviewee(event: H3Event, userId: string, { page, pageSize }: PageQuery) {
    const client = await this.clients.getUserClient(event)
    const offset = (page - 1) * pageSize
    const profile = await client.from('public_user_profiles').select('average_rating').eq('id', userId).maybeSingle()
    if (profile.error) throw new AppError('INTERNAL_ERROR')
    if (!profile.data) throw new AppError('NOT_FOUND')
    const averageRating = parseNullableAverageRating(profile.data.average_rating)

    const { data, error, count } = await client.from('public_reviews')
      .select(publicReviewColumns, { count: 'exact' }).eq('reviewee_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)
    if (error?.code === 'PGRST103') {
      const total = await client.from('public_reviews').select('id', { count: 'exact', head: true }).eq('reviewee_id', userId)
      if (total.error || total.count === null) throw new AppError('INTERNAL_ERROR')
      return { items: [], averageRating, total: total.count }
    }
    if (error || count === null) throw new AppError('INTERNAL_ERROR')
    return { items: (data ?? []).map(mapPublicReviewRow), averageRating, total: count }
  }

  private async findDispute(event: H3Event, column: 'id' | 'order_id', id: string): Promise<DisputeRow | null> {
    const client = await this.clients.getUserClient(event)
    const { data, error } = await client.from('disputes').select(disputeColumns).eq(column, id).maybeSingle()
      .overrideTypes<DisputeRow, { merge: false }>()
    if (error) throw new AppError('INTERNAL_ERROR')
    return data
  }

  private async rpcOne<T>(method: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.clients.getServiceRoleClient().rpc(method, args)
    if (error) throw rpcError(error)
    const row = Array.isArray(data) ? data.length === 1 ? data[0] : null : data
    if (!row) throw new AppError('INTERNAL_ERROR')
    return row as T
  }
}
