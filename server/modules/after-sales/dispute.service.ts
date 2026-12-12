import type { z } from 'zod'
import type { DisputeDetailDto } from '#shared/types/after-sales'
import type { AuthContext } from '#shared/types/auth'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { ImageUploadService } from '../shared-infra/image-upload.service'
import type { AfterSalesRepository, DisputeRow } from './after-sales.repository'
import { AppError } from '#shared/constants/error-codes'
import { CreateDisputeSchema } from '#shared/schemas/after-sales.schema'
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

interface DisputeServiceDependencies {
  repo: Pick<AfterSalesRepository, 'createDisputeAtomic'>
  orderService: {
    getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
  }
  imageUploadService: Pick<ImageUploadService, 'verifyOwnedImages'>
  clock: DeadlineClock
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

export class DisputeService {
  constructor(private readonly deps: DisputeServiceDependencies) {}

  async raiseDispute(
    actor: AuthContext,
    input: z.infer<typeof CreateDisputeSchema>,
    receivedAt: Date,
  ): Promise<DisputeDetailDto> {
    if (!actor.isActive) throw new AppError('ACCOUNT_SUSPENDED')
    const { orderId, description, evidencePhotoPaths } = CreateDisputeSchema.parse(input)
    const { orderService, clock, imageUploadService, repo } = this.deps
    const order = await orderService.getOrderContextForAfterSales(orderId)
    if (!order) throw new AppError('NOT_FOUND')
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
}
