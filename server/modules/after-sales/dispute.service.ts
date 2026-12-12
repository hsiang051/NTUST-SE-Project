import type { H3Event } from 'h3'
import type { z } from 'zod'
import type { AdminDisputeDetail, AdminDisputeSummary, Page, PageQuery } from '#shared/types/admin'
import type { DisputeDetailDto } from '#shared/types/after-sales'
import type { AuthContext } from '#shared/types/auth'
import type { SignedUrlResult } from '#shared/types/upload'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { ImageUploadService } from '../shared-infra/image-upload.service'
import type { StorageGateway } from '../shared-infra/storage.adapter'
import type { AfterSalesRepository, DisputeRow } from './after-sales.repository'
import { AppError } from '#shared/constants/error-codes'
import { AdjudicateDisputeSchema, CreateDisputeSchema, SellerDisputeResponseSchema } from '#shared/schemas/after-sales.schema'
import { AfterSalesPolicy } from './after-sales.policy'

// Order §4.2 specifies this public read contract. Order supplies the implementation.
export interface OrderAfterSalesContext {
  orderId: string
  listingId: string
  buyerId: string
  sellerId: string
  status: 'PENDING_SHIPMENT' | 'SHIPPING' | 'PENDING_CONFIRMATION' | 'COMPLETED' | 'CANCELLED' | 'DISPUTED'
  confirmDeadline: string | null
  reviewDeadline: string | null
}

interface RaiseDisputeDependencies {
  repo: Pick<AfterSalesRepository, 'createDisputeAtomic'>
  orderService: {
    getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
  }
  imageUploadService: Pick<ImageUploadService, 'verifyOwnedImages'>
  clock: DeadlineClock
}

interface DisputeServiceDependencies extends RaiseDisputeDependencies {
  repo: AfterSalesRepository
  storage: Pick<StorageGateway, 'createSignedUrl'>
}

function toDisputeDetail(row: DisputeRow): DisputeDetailDto {
  return {
    id: row.id,
    orderId: row.order_id,
    initiatorId: row.initiator_id,
    reason: row.reason,
    buyerDescription: row.buyer_description,
    buyerEvidence: row.buyer_evidence_paths.map(path => ({ path })),
    sellerResponse: row.seller_response,
    sellerEvidence: row.seller_evidence_paths.map(path => ({ path })),
    ruling: row.ruling,
    ruledByAdminId: row.ruled_by_admin_id,
    ruledAt: row.ruled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export class DisputeService<Dependencies extends RaiseDisputeDependencies = DisputeServiceDependencies> {
  constructor(private readonly deps: Dependencies) {}

  async raiseDispute(
    actor: AuthContext,
    input: z.infer<typeof CreateDisputeSchema>,
    receivedAt: Date,
  ): Promise<DisputeDetailDto> {
    AfterSalesPolicy.assertActiveActor(actor)
    const { orderId, description, evidencePhotoPaths } = CreateDisputeSchema.parse(input)
    const { clock, imageUploadService, repo } = this.deps
    const order = await this.getOrderContext(orderId)
    AfterSalesPolicy.assertCanRaiseDispute(actor.userId, order, receivedAt, clock)

    const evidence = await imageUploadService.verifyOwnedImages({
      actorId: actor.userId,
      purpose: 'dispute_evidence',
      paths: evidencePhotoPaths,
    })
    const row = await repo.createDisputeAtomic({
      buyerId: actor.userId,
      orderId,
      description,
      evidencePaths: evidence.map(image => image.path),
      receivedAt,
    })
    return toDisputeDetail(row)
  }

  async submitSellerResponse(
    this: DisputeService,
    actor: AuthContext,
    disputeId: string,
    input: z.infer<typeof SellerDisputeResponseSchema>,
  ): Promise<DisputeDetailDto> {
    AfterSalesPolicy.assertActiveActor(actor)
    const { response, evidencePhotoPaths } = SellerDisputeResponseSchema.parse(input)
    const { dispute } = await this.getDisputeAccess(actor, disputeId)
    const order = await this.getOrderContext(dispute.orderId)
    AfterSalesPolicy.assertCanSellerRespond(actor.userId, order, dispute.ruling)

    const { imageUploadService, repo } = this.deps
    const evidence = evidencePhotoPaths.length
      ? await imageUploadService.verifyOwnedImages({
          actorId: actor.userId,
          purpose: 'dispute_evidence',
          paths: evidencePhotoPaths,
        })
      : []
    const row = await repo.respondDisputeAtomic({
      sellerId: actor.userId,
      disputeId,
      response,
      evidencePaths: evidence.map(image => image.path),
    })
    return toDisputeDetail(row)
  }

  async getDisputeById(
    this: DisputeService,
    actor: AuthContext,
    event: H3Event,
    disputeId: string,
  ): Promise<DisputeDetailDto> {
    AfterSalesPolicy.assertActiveActor(actor)
    const { dispute } = await this.getDisputeAccess(actor, disputeId)
    const order = await this.getOrderContext(dispute.orderId)
    AfterSalesPolicy.assertOrderParticipant(actor.userId, order)
    const row = await this.deps.repo.findDisputeById(event, disputeId)
    if (!row) throw new AppError('NOT_FOUND')
    return toDisputeDetail(row)
  }

  async getDisputeByOrderId(
    this: DisputeService,
    actor: AuthContext,
    event: H3Event,
    orderId: string,
  ): Promise<DisputeDetailDto> {
    AfterSalesPolicy.assertActiveActor(actor)
    const order = await this.getOrderContext(orderId)
    AfterSalesPolicy.assertOrderParticipant(actor.userId, order)
    const row = await this.deps.repo.findDisputeByOrderId(event, orderId)
    if (!row) throw new AppError('NOT_FOUND')
    return toDisputeDetail(row)
  }

  async listDisputesForAdmin(this: DisputeService, actor: AuthContext, page: PageQuery): Promise<Page<AdminDisputeSummary>> {
    AfterSalesPolicy.assertAdmin(actor)
    return this.deps.repo.listDisputesForAdmin(page)
  }

  async getDisputeForAdmin(this: DisputeService, actor: AuthContext, id: string): Promise<AdminDisputeDetail> {
    AfterSalesPolicy.assertAdmin(actor)
    const row = await this.deps.repo.findDisputeForAdmin(id)
    if (!row) throw new AppError('NOT_FOUND')
    return toDisputeDetail(row)
  }

  async adjudicateDispute(
    this: DisputeService,
    actor: AuthContext,
    disputeId: string,
    input: z.infer<typeof AdjudicateDisputeSchema>,
  ): Promise<DisputeDetailDto> {
    AfterSalesPolicy.assertAdmin(actor)
    const { ruling } = AdjudicateDisputeSchema.parse(input)
    const { repo } = this.deps
    const dispute = await repo.findDisputeForAdmin(disputeId)
    if (!dispute) throw new AppError('NOT_FOUND')
    const order = await this.getOrderContext(dispute.order_id)
    AfterSalesPolicy.assertCanAdjudicate(order, dispute.ruling)
    return toDisputeDetail(await repo.adjudicateDisputeAtomic({ adminId: actor.userId, disputeId, ruling }))
  }

  async getEvidenceSignedUrl(
    this: DisputeService,
    actor: AuthContext,
    disputeId: string,
    path: string,
  ): Promise<SignedUrlResult> {
    AfterSalesPolicy.assertActiveActor(actor)
    const { activeActorRole, dispute } = await this.getDisputeAccess(actor, disputeId)
    const order = await this.getOrderContext(dispute.orderId)
    if (activeActorRole !== 'ADMIN') AfterSalesPolicy.assertOrderParticipant(actor.userId, order)
    if (!dispute.buyerEvidencePaths.includes(path) && !dispute.sellerEvidencePaths.includes(path)) {
      throw new AppError('FORBIDDEN')
    }
    return this.deps.storage.createSignedUrl('dispute-evidence', path, 300)
  }

  hasOpenDisputesForUser(this: DisputeService, userId: string): Promise<boolean> {
    return this.deps.repo.hasOpenDisputesForUser(userId)
  }

  private async getOrderContext(orderId: string): Promise<OrderAfterSalesContext> {
    const order = await this.deps.orderService.getOrderContextForAfterSales(orderId)
    if (!order) throw new AppError('NOT_FOUND')
    return order
  }

  private async getDisputeAccess(this: DisputeService, actor: AuthContext, disputeId: string) {
    const { activeActorRole, dispute } = await this.deps.repo.findDisputeForAuthCheck(actor.userId, disputeId)
    if (!activeActorRole) throw new AppError('ACCOUNT_SUSPENDED')
    if (!dispute) throw new AppError('NOT_FOUND')
    return { activeActorRole, dispute }
  }
}
