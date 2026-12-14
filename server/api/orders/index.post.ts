import { CreateOrderSchema } from '#shared/schemas/order.schema'
import { createOrderServiceForEvent, readOrderJsonBody } from '../../modules/order/order.runtime'
import { requireVerifiedUser } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  try {
    const actor = await requireVerifiedUser(event)
    const input = CreateOrderSchema.parse(await readOrderJsonBody(event))
    const { service } = await createOrderServiceForEvent(event)
    const order = await service.createOrder(actor, input)
    setResponseStatus(event, 201)
    return order
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
