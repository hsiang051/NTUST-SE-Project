import { createOrderServiceForEvent, readOrderIdParam } from '../../../modules/order/order.runtime'
import { requireAuth } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  try {
    const actor = await requireAuth(event)
    const orderId = readOrderIdParam(event)
    const { service } = await createOrderServiceForEvent(event)
    const detail = await service.getOrderDetail(actor, event, orderId)
    setResponseStatus(event, 200)
    return detail
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
