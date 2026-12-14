/**
 * [FR-002][FR-003][NFR-005][UT-ACC-07][UT-ACC-08] SSR 登入及登出 Cookie 時序與清除。
 */
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { createEvent, setResponseHeader, setResponseStatus, splitCookiesString } from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AccountService } from '#server/modules/account/account.service'
import { SupabaseAuthAdminAdapter } from '#server/modules/account/auth-admin.adapter'
import { NuxtSupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import { serverSupabaseClient } from '../../../node_modules/@nuxtjs/supabase/dist/runtime/server/services/serverSupabaseClient.js'

// Match Nitro's H3 runtime, since the Nuxt test environment can resolve H3 v2 instead.
vi.mock('h3', async () => {
  const { createRequire } = await import('node:module')
  const fromNuxt = createRequire(import.meta.resolve('nuxt'))
  const fromNitro = createRequire(fromNuxt.resolve('nitropack/package.json'))
  return fromNitro('h3')
})

const { serverRuntimeConfig } = vi.hoisted(() => ({ serverRuntimeConfig: vi.fn() }))
mockNuxtImport<typeof useRuntimeConfig>('useRuntimeConfig', original => event => event ? serverRuntimeConfig() : original())

const credentials = { email: 'reader@example.test', password: 'Example123' }
const cookieName = 'sb-account-auth-token'
const unrelatedCookie = 'ui_preference=compact; Path=/'
const account = {
  id: '00000000-0000-4000-8000-000000000047',
  email: credentials.email,
  role: 'MEMBER',
  nickname: '書櫃讀者',
  average_rating: 4.8,
  registered_at: '2026-12-12T00:00:00.000Z',
  is_email_verified: false,
  is_active: true,
  deleted_at: null,
}

let loginHandler: typeof import('~~/server/api/auth/login.post').default

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readBody', async () => credentials)
  vi.stubGlobal('setResponseHeader', setResponseHeader)
  vi.stubGlobal('setResponseStatus', setResponseStatus)
  vi.stubGlobal('useRuntimeConfig', serverRuntimeConfig)
  loginHandler = (await import('~~/server/api/auth/login.post')).default
})

afterAll(() => vi.unstubAllGlobals())

function session(refreshToken: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  const jwt = [
    { alg: 'HS256', typ: 'JWT' },
    { sub: account.id, exp: expiresAt, role: 'authenticated' },
  ].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.')

  return {
    access_token: jwt + '.signature',
    refresh_token: refreshToken,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: account.id,
      aud: 'authenticated',
      email: account.email,
      app_metadata: {},
      user_metadata: { padding: 'x'.repeat(7500) },
      created_at: account.registered_at,
    },
  }
}

function responseCookies(response: ServerResponse) {
  const header = response.getHeader('set-cookie')
  return header ? splitCookiesString(header as string | string[]) : []
}

function authCookies(response: ServerResponse) {
  return responseCookies(response).filter(cookie => cookie.startsWith(cookieName))
}

function asRequestCookies(cookies: string[]) {
  return cookies.map(cookie => cookie.split(';')[0]).join('; ')
}

function request(cookie?: string) {
  const req = new IncomingMessage(new Socket())
  req.method = 'POST'
  req.url = '/api/auth/login'
  if (cookie) req.headers.cookie = cookie
  const response = new ServerResponse(req)
  const event = createEvent(req, response)
  const clients = new NuxtSupabaseClientProvider(event, {
    serverSupabaseClient,
    serverSupabaseServiceRole: () => { throw new Error('Unexpected service role client') },
  })
  event.context.authSource = { clients }
  event.context.requestId = 'req_account_login_cookies'
  return { event, response, clients }
}

function stubSupabase({ user = account, listingError = false }: { user?: typeof account | null, listingError?: boolean } = {}) {
  const onListingCount = vi.fn()
  const onLogout = vi.fn()
  const onRefresh = vi.fn()
  const config = {
    url: 'https://account.example.test',
    key: 'test-placeholder-anon-key',
    cookiePrefix: cookieName,
    cookieOptions: { secure: true },
    clientOptions: {
      global: {
        fetch: async (input: string | URL | Request, init?: RequestInit) => {
          const url = new URL(input.toString())
          if (url.pathname === '/auth/v1/token') {
            if (url.searchParams.get('grant_type') === 'refresh_token') {
              onRefresh(JSON.parse(String(init?.body)).refresh_token)
              return Response.json(session('refreshed-token'))
            }
            return Response.json(session('initial-token'))
          }
          if (url.pathname === '/auth/v1/logout') {
            onLogout(url.searchParams.get('scope'))
            return new Response(null, { status: 204 })
          }
          if (url.pathname === '/rest/v1/users') {
            return Response.json(user ? [user] : [])
          }
          if (url.pathname === '/rest/v1/listings') {
            onListingCount()
            return new Response(null, {
              status: listingError ? 500 : 200,
              headers: { 'content-range': '0-2/3' },
            })
          }
          throw new Error(`Unexpected Supabase request: ${url.pathname}`)
        },
      },
    },
  }
  serverRuntimeConfig.mockReturnValue({ public: { supabase: config } })
  return { config, onListingCount, onLogout, onRefresh }
}

describe('[FR-002][FR-003][NFR-005][UT-ACC-08] Supabase SSR 登入 Session Cookie', () => {
  it.each([
    { status: 403, code: 'ACCOUNT_SUSPENDED', user: { ...account, is_active: false } },
    { status: 401, code: 'UNAUTHORIZED', user: null },
    { status: 500, code: 'INTERNAL_ERROR', user: account, listingError: true },
  ])('[FR-002][NFR-005][UT-ACC-08] 登入回 $status 時不送出任何 Session 分片', async ({ status, code, user, listingError }) => {
    const { onLogout } = stubSupabase({ user, listingError })
    const { event, response } = request()
    response.setHeader('Set-Cookie', unrelatedCookie)

    await expect(loginHandler(event)).resolves.toMatchObject({ error: { code } })

    expect(response.statusCode).toBe(status)
    expect(onLogout).toHaveBeenCalledWith('local')
    expect(event.node.req.headers.cookie).toBeUndefined()
    expect(authCookies(response)).toHaveLength(0)
    expect(responseCookies(response)).toEqual([unrelatedCookie])
  })

  it('[FR-002][FR-003][UT-ACC-08] 成功後才送出全部分片，後續請求可刷新 Session 並登出清除', async () => {
    const { config, onListingCount, onLogout, onRefresh } = stubSupabase()
    const { event, response } = request()
    onListingCount.mockImplementation(() => authCookies(response).length)

    await expect(loginHandler(event)).resolves.toMatchObject({
      id: account.id,
      isEmailVerified: false,
      listingCount: 3,
    })

    expect(onListingCount).toHaveReturnedWith(0)
    const issued = authCookies(response)
    expect(issued.length).toBeGreaterThan(1)
    expect(issued.every(cookie => cookie.includes('Secure'))).toBe(true)
    const refresh = request(asRequestCookies(issued))
    const { auth } = await refresh.clients.getUserClient(refresh.event)
    const { data, error } = await auth.refreshSession()
    expect(error).toBeNull()
    expect(onRefresh).toHaveBeenCalledWith('initial-token')
    expect(data.session?.refresh_token).toBe('refreshed-token')

    const refreshed = authCookies(refresh.response)
    expect(refreshed.length).toBeGreaterThan(0)
    // A refresh sends only changed chunks. The browser keeps the other chunks.
    const cookieJar = new Map([...issued, ...refreshed].map(cookie => [cookie.split('=')[0], cookie]))
    const logout = request(asRequestCookies([...cookieJar.values()]))
    const adapter = new SupabaseAuthAdminAdapter(logout.clients, config)
    await new AccountService({ auth: adapter }).logout(logout.event)

    expect(onLogout).toHaveBeenCalledWith('local')
    expect(asRequestCookies(authCookies(logout.response))).toBe(
      [...cookieJar.keys()].map(name => name + '=').join('; '),
    )
    expect(authCookies(logout.response).every(cookie => cookie.includes('Max-Age=0'))).toBe(true)
  })
})
