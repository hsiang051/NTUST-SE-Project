import { EditListingSchema } from '#shared/schemas/listing.schema'
import {
  createListingServiceForEvent,
  readListingIdParam,
  readListingJsonBody,
  setPrivateNoStore,
} from '../../../modules/listing/listing.runtime'
import { requireAuth } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setPrivateNoStore(event)
  try {
    const actor = await requireAuth(event)
    const listingId = readListingIdParam(event)
    const input = EditListingSchema.parse(await readListingJsonBody(event))
    const service = await createListingServiceForEvent(event)
    const updated = await service.editListing(actor, listingId, input)
    setResponseStatus(event, 200)
    return updated
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
