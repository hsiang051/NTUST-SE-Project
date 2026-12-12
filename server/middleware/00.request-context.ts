import { randomUUID } from 'node:crypto'
import * as supabase from '#supabase/server'
import { SystemDeadlineClock } from '../modules/shared-infra/deadline-clock'
import { NuxtSupabaseClientProvider } from '../modules/shared-infra/supabase.client'

const clock = new SystemDeadlineClock()

export default defineEventHandler((event) => {
  event.context.receivedAt ??= clock.nowUtc()
  event.context.requestId ??= `req_${randomUUID()}`
  setResponseHeader(event, 'x-request-id', event.context.requestId)
  // Keep Nitro-only bindings at the server entry point. Both clients remain lazy.
  event.context.authSource = {
    verifySession: supabase.serverSupabaseUser,
    clients: new NuxtSupabaseClientProvider(event, supabase),
  }
})
