import type { SupabaseClient } from '@supabase/supabase-js'
import type { BrowseSearchDto, BrowseSearchQuery } from '#shared/types/browse'

export class SupabaseBrowseRepository {
  constructor(private readonly client: SupabaseClient) {}

  async searchBooks(_query: BrowseSearchQuery): Promise<BrowseSearchDto> {
    throw new Error('Browse search is pending implementation')
  }
}
