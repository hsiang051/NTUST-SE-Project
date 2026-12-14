import { ShipOrderSchema } from '#shared/schemas/order.schema'
import {
  createOrderServiceForEvent,
  readOrderIdParam,
  readOrderJsonBody,
} from '../../../modules/order/order.runtime'
import { requireAuth } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  try {
    const actor = await requireAuth(event)
    const orderId = readOrderIdParam(event)
    const input = ShipOrderSchema.parse(await readOrderJsonBody(event))
    const { service, receivedAt } = await createOrderServiceForEvent(event)
    const detail = await service.markShipped(actor, orderId, input, receivedAt)
    setResponseStatus(event, 200)
    return detail
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
