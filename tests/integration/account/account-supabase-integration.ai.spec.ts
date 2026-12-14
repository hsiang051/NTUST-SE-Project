/**
 * [FR-002][FR-003][FR-004][NFR-004][NFR-005][INT-ACC-03][INT-ACC-05]
 * 使用真實 PostgreSQL 17、全部正式 Migration（0000～0011）、GoTrue、PostgREST 與正式 Nitro Route Handlers 驗證帳號登入、私人檔案、暱稱修改、改密碼、登出及 Listing 刊登數整合。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { Server } from 'node:http'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createListingCountService } from '#server/modules/listing/listing.repository'
import { requireAuth } from '#server/utils/guards'

const dbImage = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const authImage = 'public.ecr.aws/supabase/gotrue:v2.199.0'
const restImage = 'public.ecr.aws/supabase/postgrest:v16.7'
const jwtSecret = randomBytes(32).toString('hex')

let network: string | undefined
let db: string | undefined
let auth: string | undefined
let rest: string | undefined
let proxyServer: Server | undefined
let supabaseUrl = ''

function signJwt(payload: Record<string, unknown>) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = Buffer.from(JSON.stringify({ iss: 'supabase', iat: now, exp: now + 3600, ...payload })).toString('base64url')
  const signature = createHmac('sha256', jwtSecret).update(`${header}.${body}`).digest('base64url')
  return `${header}.${body}.${signature}`
}

const anonKey = signJwt({ role: 'anon' })
const serviceRoleKey = signJwt({ role: 'service_role' })

function docker(args: string[], input?: string) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    env: {
      ...process.env,
      GOTRUE_JWT_SECRET: jwtSecret,
      PGRST_JWT_SECRET: jwtSecret,
    },
    input,
    stdio: 'pipe',
    timeout: 180_000,
  }).trim()
}

function sql(statement: string) {
  return docker(['exec', '-i', db!, 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], statement)
}

function officialMigrations() {
  const files = readdirSync('supabase/migrations')
  return Array.from({ length: 12 }, (_, index) => {
    const prefix = String(index).padStart(4, '0')
    const matches = files.filter(file => file.startsWith(`${prefix}_`) && file.endsWith('.sql'))
    if (matches.length !== 1) throw new Error(`Expected one official migration for ${prefix}; found ${matches.length}`)
    return `supabase/migrations/${matches[0]}`
  })
}

function forwardProxy(authPort: number, restPort: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = req.url ?? '/'
      let targetPort: number | undefined
      let targetPath = url
      if (url.startsWith('/auth/v1')) {
        targetPort = authPort
        targetPath = url.slice('/auth/v1'.length) || '/'
      }
      else if (url.startsWith('/rest/v1')) {
        targetPort = restPort
        targetPath = url.slice('/rest/v1'.length) || '/'
      }
      if (!targetPort) {
        res.statusCode = 404
        res.end('Not Found')
        return
      }
      const headers = { ...req.headers }
      delete headers.host
      const upstream = httpRequest({
        hostname: '127.0.0.1',
        port: targetPort,
        path: targetPath,
        method: req.method,
        headers,
      }, (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
        upstreamRes.pipe(res)
      })
      upstream.on('error', (error) => {
        if (!res.headersSent) res.statusCode = 502
        res.end(error.message)
      })
      req.pipe(upstream)
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

function portNumber(portMapping: string) {
  const match = /^127\.0\.0\.1:(\d+)$/.exec(portMapping)
  if (!match) throw new Error(`Unexpected loopback port mapping: ${portMapping}`)
  return Number(match[1])
}

let loginHandler: typeof import('~~/server/api/auth/login.post').default
let meHandler: typeof import('~~/server/api/auth/me.get').default
let profileHandler: typeof import('~~/server/api/auth/profile.patch').default
let passwordHandler: typeof import('~~/server/api/auth/password.put').default
let logoutHandler: typeof import('~~/server/api/auth/logout.post').default
let publicProfileHandler: typeof import('~~/server/api/users/[id]/public.get').default

const requestBodies = new WeakMap<H3Event, unknown>()
const requestParams = new WeakMap<H3Event, Record<string, string>>()
const responseStatuses = new WeakMap<H3Event, number>()

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readBody', async (event: H3Event) => requestBodies.get(event))
  vi.stubGlobal('getRouterParam', (event: H3Event, key: string) => requestParams.get(event)?.[key])
  vi.stubGlobal('setResponseStatus', (event: H3Event, status: number) => {
    responseStatuses.set(event, status)
  })
  vi.stubGlobal('setResponseHeader', vi.fn())
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { supabase: { url: supabaseUrl, key: anonKey } } }))

  loginHandler = (await import('~~/server/api/auth/login.post')).default
  meHandler = (await import('~~/server/api/auth/me.get')).default
  profileHandler = (await import('~~/server/api/auth/profile.patch')).default
  passwordHandler = (await import('~~/server/api/auth/password.put')).default
  logoutHandler = (await import('~~/server/api/auth/logout.post')).default
  publicProfileHandler = (await import('~~/server/api/users/[id]/public.get')).default

  network = docker(['network', 'create', `account-stack-${randomUUID()}`])
  db = docker([
    'run', '-d', '--rm', '--network', network,
    '-p', '127.0.0.1::9999',
    '-p', '127.0.0.1::3000',
    '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
    dbImage,
    '-c', 'shared_preload_libraries=pg_cron',
    '-c', 'cron.database_name=postgres',
  ])
  docker(['exec', db, 'sh', '-ec', 'for i in $(seq 1 100); do if pg_isready -h 127.0.0.1 -q -U postgres; then exit 0; fi; sleep 0.25; done; exit 1'])

  const authPort = portNumber(docker(['port', db, '9999/tcp']))
  const restPort = portNumber(docker(['port', db, '3000/tcp']))

  // Match Supabase CLI bootstrap before applying all 12 official migrations.
  docker(['exec', db, 'psql', '-Xq', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE EXTENSION IF NOT EXISTS pg_cron;'])
  for (const file of officialMigrations()) {
    sql(readFileSync(file, 'utf8'))
  }

  auth = docker([
    'run', '-d', '--rm', '--network', `container:${db}`,
    '-e', 'GOTRUE_API_HOST=0.0.0.0', '-e', 'GOTRUE_API_PORT=9999',
    '-e', `API_EXTERNAL_URL=http://127.0.0.1:${authPort}`,
    '-e', `GOTRUE_SITE_URL=http://127.0.0.1:${authPort}`,
    '-e', 'GOTRUE_DB_DRIVER=postgres',
    '-e', 'GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:5432/postgres?sslmode=disable',
    '-e', 'GOTRUE_JWT_SECRET', '-e', 'GOTRUE_JWT_ADMIN_ROLES=service_role',
    '-e', 'GOTRUE_JWT_AUD=authenticated', '-e', 'GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated',
    '-e', 'GOTRUE_MAILER_AUTOCONFIRM=true',
    '-e', 'GOTRUE_EXTERNAL_EMAIL_ENABLED=true', authImage,
  ])

  rest = docker([
    'run', '-d', '--rm', '--network', `container:${db}`,
    '-e', 'PGRST_DB_URI=postgres://authenticator@127.0.0.1:5432/postgres?sslmode=disable',
    '-e', 'PGRST_DB_SCHEMAS=public',
    '-e', 'PGRST_DB_ANON_ROLE=anon',
    '-e', 'PGRST_JWT_SECRET',
    '-e', 'PGRST_SERVER_PORT=3000',
    restImage,
  ])

  for (let attempt = 0; attempt < 100; attempt++) {
    const authHealth = await fetch(`http://127.0.0.1:${authPort}/health`).catch(() => null)
    const restHealth = await fetch(`http://127.0.0.1:${restPort}/public_user_profiles`).catch(() => null)
    const ready = Boolean(authHealth?.ok && restHealth?.ok)
    await authHealth?.body?.cancel()
    await restHealth?.body?.cancel()
    if (ready) break
    if (attempt === 99) throw new Error('GoTrue or PostgREST did not become healthy')
    await delay(200)
  }

  proxyServer = await forwardProxy(authPort, restPort)
  const address = proxyServer.address()
  if (!address || typeof address === 'string') throw new Error('Proxy did not bind a TCP port')
  supabaseUrl = `http://127.0.0.1:${address.port}`
}, 420_000)

afterAll(async () => {
  vi.unstubAllGlobals()
  if (proxyServer) {
    await new Promise<void>(resolve => proxyServer!.close(() => resolve()))
  }
  for (const container of [rest, auth, db]) {
    if (container) spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore', timeout: 10_000 })
  }
  if (network) spawnSync('docker', ['network', 'rm', network], { stdio: 'ignore', timeout: 5000 })
}, 30_000)

function createBrowserSession() {
  const store = new Map<string, string>()
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  }
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const makeUserClient = () => createClient(supabaseUrl, anonKey, {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  })

  function newEvent(options: { body?: unknown, params?: Record<string, string> } = {}): H3Event {
    const userClient = makeUserClient()
    const clients: SupabaseClientProvider = {
      getUserClient: async () => userClient as unknown as SupabaseClient,
      getServiceRoleClient: () => serviceClient as unknown as SupabaseClient,
    }
    const event = {
      context: {
        requestId: `req_${randomUUID()}`,
        authSource: {
          verifySession: async () => {
            const { data, error } = await userClient.auth.getUser()
            if (error || !data.user?.id || !data.user.email) return null
            return { sub: data.user.id, email: data.user.email }
          },
          clients,
        },
      },
    } as H3Event
    if (options.body !== undefined) requestBodies.set(event, options.body)
    if (options.params !== undefined) requestParams.set(event, options.params)
    responseStatuses.set(event, 200)
    return event
  }

  return { newEvent, serviceClient }
}

async function seedMember(options: {
  role?: 'MEMBER' | 'ADMIN'
  verified?: boolean
  active?: boolean
  deleted?: boolean
  nickname?: string
  averageRating?: number | null
} = {}) {
  const email = `${randomUUID()}@example.test`
  const password = randomBytes(12).toString('hex') + 'A1'
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await serviceClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (error || !data.user) throw new Error(`Failed to seed Auth user: ${error?.message}`)
  const userId = data.user.id
  const nickname = options.nickname ?? '測試會員'
  sql(`INSERT INTO public.users (id, email, nickname, role, is_email_verified, is_active, average_rating, deleted_at)
    VALUES (
      '${userId}',
      ${options.deleted ? 'NULL' : `'${email}'`},
      '${options.deleted ? '已刪除使用者' : nickname}',
      '${options.role ?? 'MEMBER'}',
      ${options.verified ?? false},
      ${options.active ?? true},
      ${options.averageRating === null || options.averageRating === undefined ? 'NULL' : options.averageRating},
      ${options.deleted ? 'clock_timestamp()' : 'NULL'}
    );`)
  return { userId, email, password }
}

function seedListing(sellerId: string, status: 'ACTIVE' | 'LOCKED' | 'SOLD' | 'INACTIVE') {
  const bookId = randomUUID()
  const listingId = randomUUID()
  sql(`BEGIN;
    INSERT INTO public.books (id, title, author, category)
    VALUES ('${bookId}', '整合測試書目', '整合測試作者', 'OTHER');
    INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
    VALUES ('${listingId}', '${bookId}', '${sellerId}', 200, '書況良好', true, '${status}');
    COMMIT;`)
  return listingId
}

describe('[FR-002][FR-003][FR-004][NFR-004][NFR-005][INT-ACC-03][INT-ACC-05] 正式 Supabase 全流程整合', () => {
  it('[FR-002][FR-003][FR-004][NFR-005][INT-ACC-05] 未驗證會員登入、私人檔案、暱稱修改、公開投影及跨狀態 Listing 刊登數', async () => {
    const member = await seedMember({ verified: false, nickname: '原始暱稱', averageRating: 4.5 })
    const other = await seedMember({ verified: true, nickname: '其他賣家' })
    const admin = await seedMember({ role: 'ADMIN', verified: true })

    seedListing(member.userId, 'ACTIVE')
    seedListing(member.userId, 'LOCKED')
    seedListing(member.userId, 'SOLD')
    seedListing(member.userId, 'INACTIVE')
    seedListing(other.userId, 'ACTIVE')
    seedListing(other.userId, 'INACTIVE')

    const browser = createBrowserSession()

    const loginEvent = browser.newEvent({ body: { email: `  ${member.email.toUpperCase()}  `, password: member.password } })
    const loggedIn = await loginHandler(loginEvent)
    expect(responseStatuses.get(loginEvent)).toBe(200)
    expect(loggedIn).toMatchObject({
      id: member.userId,
      email: member.email,
      nickname: '原始暱稱',
      role: 'MEMBER',
      isEmailVerified: false,
      averageRating: 4.5,
      listingCount: 4,
    })

    const meEvent = browser.newEvent()
    const myProfile = await meHandler(meEvent)
    expect(responseStatuses.get(meEvent)).toBe(200)
    expect(myProfile).toStrictEqual(loggedIn)

    const patchEvent = browser.newEvent({ body: { nickname: '  更新後暱稱  ' } })
    const updatedProfile = await profileHandler(patchEvent)
    expect(responseStatuses.get(patchEvent)).toBe(200)
    expect(updatedProfile).toMatchObject({
      id: member.userId,
      email: member.email,
      nickname: '更新後暱稱',
      listingCount: 4,
    })

    const meAfterPatch = browser.newEvent()
    await expect(meHandler(meAfterPatch)).resolves.toMatchObject({
      nickname: '更新後暱稱',
      listingCount: 4,
    })

    const forbiddenPatch = browser.newEvent({ body: { nickname: '不應更新', email: 'other@example.test' } })
    await expect(profileHandler(forbiddenPatch)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    })
    expect(responseStatuses.get(forbiddenPatch)).toBe(400)

    const anonBrowser = createBrowserSession()
    const publicEvent = anonBrowser.newEvent({ params: { id: member.userId } })
    const publicProfile = await publicProfileHandler(publicEvent)
    expect(responseStatuses.get(publicEvent)).toBe(200)
    expect(publicProfile).toStrictEqual({
      id: member.userId,
      nickname: '更新後暱稱',
      averageRating: 4.5,
    })

    const otherBrowser = createBrowserSession()
    await loginHandler(otherBrowser.newEvent({ body: { email: other.email, password: other.password } }))
    const otherCheckEvent = otherBrowser.newEvent()
    const otherActor = await requireAuth(otherCheckEvent)
    await expect(
      createListingCountService(otherCheckEvent, otherCheckEvent.context.authSource.clients)
        .countListingsBySeller(otherActor, member.userId),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' })

    const adminBrowser = createBrowserSession()
    await loginHandler(adminBrowser.newEvent({ body: { email: admin.email, password: admin.password } }))
    const adminCheckEvent = adminBrowser.newEvent()
    const adminActor = await requireAuth(adminCheckEvent)
    await expect(
      createListingCountService(adminCheckEvent, adminCheckEvent.context.authSource.clients)
        .countListingsBySeller(adminActor, member.userId),
    ).resolves.toBe(4)
  })

  it('[FR-002][NFR-005][INT-ACC-05] 停用帳號與已刪除帳號登入清除 Session 並依規格回應 403／401', async () => {
    const suspended = await seedMember({ active: false })
    const deleted = await seedMember({ active: false, deleted: true })

    const suspendedBrowser = createBrowserSession()
    const suspendedLogin = suspendedBrowser.newEvent({ body: { email: suspended.email, password: suspended.password } })
    await expect(loginHandler(suspendedLogin)).resolves.toMatchObject({
      error: { code: 'ACCOUNT_SUSPENDED' },
    })
    expect(responseStatuses.get(suspendedLogin)).toBe(403)
    const suspendedMe = suspendedBrowser.newEvent()
    await expect(meHandler(suspendedMe)).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect(responseStatuses.get(suspendedMe)).toBe(401)

    const deletedBrowser = createBrowserSession()
    const deletedLogin = deletedBrowser.newEvent({ body: { email: deleted.email, password: deleted.password } })
    await expect(loginHandler(deletedLogin)).resolves.toMatchObject({
      error: { code: 'UNAUTHORIZED', message: 'Email 或密碼不正確' },
    })
    expect(responseStatuses.get(deletedLogin)).toBe(401)
    const deletedMe = deletedBrowser.newEvent()
    await expect(meHandler(deletedMe)).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect(responseStatuses.get(deletedMe)).toBe(401)
  })

  it('[FR-002][FR-004][NFR-004][INT-ACC-03] 改密碼 72／73 bytes 驗證、舊密碼失效、新密碼登入與登出後 /api/auth/me 拒絕', async () => {
    const member = await seedMember({ verified: true })
    const browser = createBrowserSession()

    const loginEvent = browser.newEvent({ body: { email: member.email, password: member.password } })
    await loginHandler(loginEvent)
    expect(responseStatuses.get(loginEvent)).toBe(200)

    const tooLongPassword = '🎉'.repeat(17) + 'Aa123'
    expect(Buffer.byteLength(tooLongPassword, 'utf8')).toBe(73)
    const rejectedChange = browser.newEvent({ body: { currentPassword: member.password, newPassword: tooLongPassword } })
    await expect(passwordHandler(rejectedChange)).resolves.toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
    expect(responseStatuses.get(rejectedChange)).toBe(400)

    const valid72BytePassword = '🎉'.repeat(17) + 'Aa12'
    expect(Buffer.byteLength(valid72BytePassword, 'utf8')).toBe(72)
    const acceptedChange = browser.newEvent({ body: { currentPassword: member.password, newPassword: valid72BytePassword } })
    await expect(passwordHandler(acceptedChange)).resolves.toStrictEqual({ updated: true })
    expect(responseStatuses.get(acceptedChange)).toBe(200)

    const oldPasswordLogin = createBrowserSession().newEvent({ body: { email: member.email, password: member.password } })
    await expect(loginHandler(oldPasswordLogin)).resolves.toMatchObject({
      error: { code: 'UNAUTHORIZED', message: 'Email 或密碼不正確' },
    })
    expect(responseStatuses.get(oldPasswordLogin)).toBe(401)

    const secondBrowser = createBrowserSession()
    const newPasswordLogin = secondBrowser.newEvent({ body: { email: member.email, password: valid72BytePassword } })
    await expect(loginHandler(newPasswordLogin)).resolves.toMatchObject({ id: member.userId })
    expect(responseStatuses.get(newPasswordLogin)).toBe(200)

    const logoutEvent = secondBrowser.newEvent()
    await expect(logoutHandler(logoutEvent)).resolves.toBeUndefined()
    expect(responseStatuses.get(logoutEvent)).toBe(204)

    const meAfterLogout = secondBrowser.newEvent()
    await expect(meHandler(meAfterLogout)).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect(responseStatuses.get(meAfterLogout)).toBe(401)
  })
})
