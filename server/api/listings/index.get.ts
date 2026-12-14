import { createListingServiceForEvent, setPrivateNoStore } from '../../modules/listing/listing.runtime'
import { requireAuth } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setPrivateNoStore(event)
  try {
    const actor = await requireAuth(event)
    const service = await createListingServiceForEvent(event)
    const listings = await service.listMyListings(actor)
    setResponseStatus(event, 200)
    return listings
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
