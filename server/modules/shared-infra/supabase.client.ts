import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'

export interface SupabaseClientProvider {
  getUserClient(event: H3Event): Promise<SupabaseClient>
  getServiceRoleClient(): SupabaseClient
}
