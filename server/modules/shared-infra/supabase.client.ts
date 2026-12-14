import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { ServerResponse } from 'node:http'
import { createEvent } from 'h3'

export interface SupabaseClientProvider {
  getUserClient(event: H3Event): Promise<SupabaseClient>
  getServiceRoleClient(): SupabaseClient
  withDeferredCookies?<T>(run: (clients: SupabaseClientProvider) => Promise<T>): Promise<T>
}

/** Only the bindings are loaded up front. Nitro creates each client lazily on its event. */
export class NuxtSupabaseClientProvider implements SupabaseClientProvider {
  constructor(
    private readonly event: H3Event,
    private readonly api: Pick<typeof import('#supabase/server'), 'serverSupabaseClient' | 'serverSupabaseServiceRole'>,
    private readonly userClientEvent = event,
  ) {}

  async getUserClient(event: H3Event): Promise<SupabaseClient> {
    if (event !== this.event) throw new Error('Supabase provider belongs to a different request')
    return this.api.serverSupabaseClient(this.userClientEvent)
  }

  getServiceRoleClient(): SupabaseClient {
    return this.api.serverSupabaseServiceRole(this.event)
  }

  async withDeferredCookies<T>(run: (clients: SupabaseClientProvider) => Promise<T>): Promise<T> {
    const { req, res } = this.event.node
    // Keep the original request cookies and give Nuxt's SSR adapter a response with no socket.
    const pending = new ServerResponse(req)
    const cookieEvent = createEvent(req, pending)
    cookieEvent.context.nitro = this.event.context.nitro
    const result = await run(new NuxtSupabaseClientProvider(this.event, this.api, cookieEvent))

    // Only successful login publishes the adapter's cookies and cache headers.
    for (const [name, value] of Object.entries(pending.getHeaders())) {
      if (value === undefined) continue
      if (name === 'set-cookie') res.appendHeader(name, Array.isArray(value) ? value : String(value))
      else res.setHeader(name, value)
    }
    return result
  }
}
