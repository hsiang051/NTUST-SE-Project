import type { H3Event } from 'h3'
import type { OrderAfterSalesContext } from './dispute.service'
import { AppError } from '#shared/constants/error-codes'
import { getInfra } from '../shared-infra/container'
import { createAfterSalesAdminHandlers, createAfterSalesHandlers } from './after-sales.handlers'
import { SupabaseAfterSalesRepository } from './after-sales.repository'
import { DisputeService } from './dispute.service'
import { ReviewService } from './review.service'

export interface OrderContextReader {
  getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
}

type OrderReaderFactory = (event: H3Event) => OrderContextReader | Promise<OrderContextReader>
let createOrderReader: OrderReaderFactory | undefined

/** The composition layer supplies Order's public reader for each request. */
export function registerAfterSalesOrderReader(factory: OrderReaderFactory) {
  createOrderReader = factory
}

export async function getAfterSales(event: H3Event) {
  const { clients, clock, imageUpload, storage } = await getInfra(event)
  const repo = new SupabaseAfterSalesRepository(clients, event)
  const orderService: OrderContextReader = {
    async getOrderContextForAfterSales(orderId) {
      if (!createOrderReader) throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
      const order = await createOrderReader(event)
      return order.getOrderContextForAfterSales(orderId)
    },
  }
  return {
    disputes: new DisputeService({ repo, orderService, clock, imageUploadService: imageUpload, storage }),
    reviews: new ReviewService({ repo, orderService, clock }),
  }
}

export const afterSalesHandlers = createAfterSalesHandlers(getAfterSales)
export const afterSalesAdminHandlers = createAfterSalesAdminHandlers(getAfterSales)
