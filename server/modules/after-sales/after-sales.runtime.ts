import type { H3Event } from 'h3'
import { createOrderRepository } from '../order/order.repository'
import { createOrderService } from '../order/order.service'
import { getInfra } from '../shared-infra/container'
import { createAfterSalesAdminHandlers, createAfterSalesHandlers } from './after-sales.handlers'
import { SupabaseAfterSalesRepository } from './after-sales.repository'
import { DisputeService } from './dispute.service'
import { ReviewService } from './review.service'

export async function getAfterSales(event: H3Event) {
  const { clients, clock, auditLog, imageUpload, storage } = await getInfra(event)
  const repo = new SupabaseAfterSalesRepository(clients, event)
  const orderService = createOrderService({
    repository: createOrderRepository(clients, event),
    clock,
    auditLog,
  })
  return {
    disputes: new DisputeService({ repo, orderService, clock, imageUploadService: imageUpload, storage }),
    reviews: new ReviewService({ repo, orderService, clock }),
  }
}

export const afterSalesHandlers = createAfterSalesHandlers(getAfterSales)
export const afterSalesAdminHandlers = createAfterSalesAdminHandlers(getAfterSales)
