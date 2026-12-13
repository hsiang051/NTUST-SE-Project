import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { ListingRepository } from './listing.ports'
import type { ListingService } from './listing.service'

export class SupabaseListingCountRepository implements Pick<ListingRepository, 'countListingsBySeller'> {
  constructor(
    private readonly event: H3Event,
    private readonly clients: SupabaseClientProvider,
  ) {}

  async countListingsBySeller(_sellerId: string): Promise<number> {
    throw new Error('Not implemented')
  }
}

export function createListingCountService(
  _event: H3Event,
  _clients: SupabaseClientProvider,
): Pick<ListingService, 'countListingsBySeller'> {
  return {
    async countListingsBySeller() {
      throw new Error('Not implemented')
    },
  }
}
