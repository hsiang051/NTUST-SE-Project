import type { z } from 'zod'
import type { CreateDisputeSchema } from '#shared/schemas/after-sales.schema'
import type { DisputeDetailDto } from '#shared/types/after-sales'
import type { AuthContext } from '#shared/types/auth'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { ImageUploadService } from '../shared-infra/image-upload.service'
import type { AfterSalesRepository } from './after-sales.repository'
import { AppError } from '#shared/constants/error-codes'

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

export class DisputeService {
  constructor(private readonly deps: DisputeServiceDependencies) {}

  raiseDispute(
    _actor: AuthContext,
    _input: z.infer<typeof CreateDisputeSchema>,
    _receivedAt: Date,
  ): Promise<DisputeDetailDto> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }
}
