import { CancelOrderSchema } from '#shared/schemas/order.schema'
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
    const input = CancelOrderSchema.parse(await readOrderJsonBody(event, { allowEmpty: true }))
    const { service, receivedAt } = await createOrderServiceForEvent(event)
    const detail = await service.cancelOrder(actor, orderId, input, receivedAt)
    setResponseStatus(event, 200)
    return detail
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
