import type { H3Event } from 'h3'
import { ERROR_CODES } from '#shared/constants/error-codes'
import { ListingIdSchema } from '#shared/schemas/listing.schema'
import { getInfra } from '../shared-infra/container'
import { createListingError } from './listing.errors'
import { createListingRepository } from './listing.repository'
import { createListingService, type ListingService } from './listing.service'

/** Builds a public object URL matching ImageUploadService (`listing-photos` bucket). */
export function buildListingPublicPhotoUrl(supabaseUrl: string, storagePath: string): string {
  const baseUrl = supabaseUrl.trim().replace(/\/$/, '')
  return `${baseUrl}/storage/v1/object/public/listing-photos/${storagePath}`
}

/** Assembles request-scoped ListingService from Shared Infra and ListingRepository. */
export async function createListingServiceForEvent(event: H3Event): Promise<ListingService> {
  const infra = await getInfra(event)
  const repository = createListingRepository(event, infra.clients)
  const supabaseUrl = useRuntimeConfig(event).public?.supabase?.url ?? ''

  return createListingService({
    repository,
    externalBookClient: infra.bookClient,
    imageUploadService: infra.imageUpload,
    buildPublicPhotoUrl: storagePath => buildListingPublicPhotoUrl(supabaseUrl, storagePath),
  })
}

/** Validates and extracts the UUID `:id` route parameter. */
export function readListingIdParam(event: H3Event): string {
  return ListingIdSchema.parse({ id: getRouterParam(event, 'id') }).id
}

/** Parses JSON request body, converting malformed payloads to 400 VALIDATION_ERROR. */
export async function readListingJsonBody(event: H3Event): Promise<unknown> {
  try {
    return await readBody(event)
  }
  catch {
    throw createListingError(400, ERROR_CODES.VALIDATION_ERROR, '請求內容格式不正確')
  }
}

/** Applies no-store caching policy for private seller management responses. */
export function setPrivateNoStore(event: H3Event): void {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
}
