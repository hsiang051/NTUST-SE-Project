import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'

export interface SupabaseClientProvider {
  getUserClient(event: H3Event): Promise<SupabaseClient>
  getServiceRoleClient(): SupabaseClient
}

/** Only the bindings are loaded up front. Nitro creates each client lazily on its event. */
export class NuxtSupabaseClientProvider implements SupabaseClientProvider {
  private constructor(
    private readonly event: H3Event,
    private readonly api: typeof import('#supabase/server'),
  ) {}

  static async create(event: H3Event): Promise<NuxtSupabaseClientProvider> {
    return new NuxtSupabaseClientProvider(event, await import('#supabase/server'))
  }

  async getUserClient(event: H3Event): Promise<SupabaseClient> {
    if (event !== this.event) throw new Error('Supabase provider belongs to a different request')
    return this.api.serverSupabaseClient(event)
  }

  getServiceRoleClient(): SupabaseClient {
    return this.api.serverSupabaseServiceRole(this.event)
  }
}
