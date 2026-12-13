import { ListOrdersQuerySchema } from '#shared/schemas/order.schema'
import { createOrderServiceForEvent } from '../../modules/order/order.runtime'
import { requireAuth } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  try {
    const actor = await requireAuth(event)
    const query = ListOrdersQuerySchema.parse(getQuery(event))
    const { service } = await createOrderServiceForEvent(event)
    const page = await service.listMyOrders(actor, event, query)
    setResponseStatus(event, 200)
    return page
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
