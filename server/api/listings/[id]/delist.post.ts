import {
  createListingServiceForEvent,
  readListingIdParam,
  setPrivateNoStore,
} from '../../../modules/listing/listing.runtime'
import { requireAuth } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setPrivateNoStore(event)
  try {
    const actor = await requireAuth(event)
    const listingId = readListingIdParam(event)
    const service = await createListingServiceForEvent(event)
    const delisted = await service.delistListing(actor, listingId)
    setResponseStatus(event, 200)
    return delisted
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
