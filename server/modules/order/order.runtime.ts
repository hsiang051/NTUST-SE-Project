import type { H3Event } from 'h3'
import { AppError } from '#shared/constants/error-codes'
import { OrderIdParamSchema } from '#shared/schemas/order.schema'
import { getInfra } from '../shared-infra/container'
import { createOrderRepository } from './order.repository'
import { createOrderService, type IOrderService } from './order.service'

export interface OrderRouteRuntime {
  service: IOrderService
  receivedAt: Date
}

/** Assembles request-scoped OrderService and captures a single server receipt timestamp. */
export async function createOrderServiceForEvent(event: H3Event): Promise<OrderRouteRuntime> {
  const infra = await getInfra(event)
  const repository = createOrderRepository(infra.clients, event)
  const service = createOrderService({ repository, clock: infra.clock })
  const receivedAt = event.context.receivedAt ?? infra.clock.nowUtc()
  return { service, receivedAt }
}

/** Validates and extracts the UUID `:id` route parameter. */
export function readOrderIdParam(event: H3Event): string {
  return OrderIdParamSchema.parse({ id: getRouterParam(event, 'id') }).id
}

/** Parses JSON request body, converting malformed payloads to 400 VALIDATION_ERROR. */
export async function readOrderJsonBody(
  event: H3Event,
  options: { allowEmpty?: boolean } = {},
): Promise<unknown> {
  let raw: unknown
  try {
    raw = await readBody(event)
  }
  catch {
    throw new AppError('VALIDATION_ERROR', '請求內容格式不正確')
  }
  if (options.allowEmpty && (raw === undefined || raw === '')) {
    return {}
  }
  return raw
}
