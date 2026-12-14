import { CreateListingSchema } from '#shared/schemas/listing.schema'
import {
  createListingServiceForEvent,
  readListingJsonBody,
  setPrivateNoStore,
} from '../../modules/listing/listing.runtime'
import { requireVerifiedUser } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setPrivateNoStore(event)
  try {
    const actor = await requireVerifiedUser(event)
    const input = CreateListingSchema.parse(await readListingJsonBody(event))
    const service = await createListingServiceForEvent(event)
    const created = await service.createListing(actor, input)
    setResponseStatus(event, 201)
    return created
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
