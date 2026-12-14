import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { ListingRepository } from './listing.ports'
import type { ListingService } from './listing.service'
import { AppError } from '#shared/constants/error-codes'
import { createListingService } from './listing.service'

function unsupportedListingOperation(): never {
  throw new AppError('INTERNAL_ERROR')
}

export class SupabaseListingCountRepository implements Pick<ListingRepository, 'countListingsBySeller'> {
  constructor(
    private readonly event: H3Event,
    private readonly clients: SupabaseClientProvider,
  ) {}

  async countListingsBySeller(sellerId: string): Promise<number> {
    const client = await this.clients.getUserClient(this.event)
    const { count, error } = await (client as SupabaseClient).from('listings')
      .select('id', { count: 'exact', head: true })
      .eq('seller_id', sellerId)
    if (error || count === null) throw new AppError('INTERNAL_ERROR')
    return count
  }
}

export function createListingCountService(
  event: H3Event,
  clients: SupabaseClientProvider,
): Pick<ListingService, 'countListingsBySeller'> {
  const countRepository = new SupabaseListingCountRepository(event, clients)
  const repository: ListingRepository = {
    findOwnedListings: unsupportedListingOperation,
    findOwnedListing: unsupportedListingOperation,
    createListing: unsupportedListingOperation,
    editListing: unsupportedListingOperation,
    delistListing: unsupportedListingOperation,
    relistListing: unsupportedListingOperation,
    countListingsBySeller: sellerId => countRepository.countListingsBySeller(sellerId),
    listListingsForAdmin: unsupportedListingOperation,
    findListingForAdmin: unsupportedListingOperation,
    forceDelistForAdmin: unsupportedListingOperation,
  }
  const service = createListingService({
    repository,
    externalBookClient: { lookupByIsbn: unsupportedListingOperation },
    imageUploadService: { verifyOwnedImages: unsupportedListingOperation },
    buildPublicPhotoUrl: unsupportedListingOperation,
  })
  return {
    countListingsBySeller: (actor, sellerId) => service.countListingsBySeller(actor, sellerId),
  }
}
