// @vitest-environment node
/**
 * [FR-004][FR-024][NFR-005][NFR-008][INT-ACC-05] 刪帳 HTTP 邊界、未結交易及歷史保留。
 * [FR-024][INT-ACC-06] 真實去識別化後仍可受控重試 Auth 清理。
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer, request as relay } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createTest } from '@nuxt/test-utils/e2e'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SupabaseAccountRepository } from '#server/modules/account/account.repository'
import { AccountService } from '#server/modules/account/account.service'
import { SupabaseAuthAdminAdapter } from '#server/modules/account/auth-admin.adapter'
import { verificationStack } from './verification-stack.fixture'

const stack = verificationStack()
const deletePath = '/api/auth/account/delete'
let local: Awaited<ReturnType<typeof stack.start>>
let app: ReturnType<typeof createTest> | undefined
let origin: string
let rejectDeletionOf: string | undefined
let injectedFailures = 0

// The single fault is at GoTrue's admin delete boundary. All other Auth and PostgREST traffic is real.
const authBoundary = createServer((incoming, outgoing) => {
  const source = new URL(incoming.url ?? '/', local.url)
  if (incoming.method === 'DELETE' && rejectDeletionOf
    && source.pathname === `/auth/v1/admin/users/${rejectDeletionOf}`) {
    rejectDeletionOf = undefined
    injectedFailures++
    outgoing.writeHead(503, { 'Content-Type': 'application/json' })
    outgoing.end(JSON.stringify({ message: 'Fixture: Auth unavailable' }))
    return
  }
  const upstream = relay(new URL(source.pathname + source.search, local.url), {
    method: incoming.method, headers: incoming.headers,
  }, (response) => {
    outgoing.writeHead(response.statusCode ?? 502, response.headers)
    response.pipe(outgoing)
  })
  upstream.on('error', () => outgoing.writeHead(502).end())
  incoming.pipe(upstream)
})

async function listen(server: ReturnType<typeof createServer>) {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return (server.address() as AddressInfo).port
}

beforeAll(async () => {
  local = await stack.start()
  const proxyPort = await listen(authBoundary)
  const reservation = createServer()
  const port = await listen(reservation)
  await new Promise<void>((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()))
  origin = `http://127.0.0.1:${port}`
  app = createTest({
    rootDir: process.cwd(),
    dev: false,
    port,
    browser: false,
    env: {
      NUXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${proxyPort}`,
      NUXT_PUBLIC_SUPABASE_KEY: local.anonKey,
      NUXT_SUPABASE_SECRET_KEY: local.serviceKey,
      NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE: 'false',
      NUXT_PUBLIC_APP_BASE_URL: origin,
      NUXT_EMAIL_PROVIDER: 'nodemailer',
      NUXT_EMAIL_FROM: 'verification@example.test',
      NUXT_SMTP_URL: local.smtp,
      NUXT_RESEND_API_KEY: '',
    },
  })
  await app.beforeAll()
}, 420_000)

afterAll(async () => {
  try {
    await app?.afterAll()
  }
  finally {
    if (authBoundary.listening) {
      authBoundary.closeAllConnections()
      await new Promise<void>(resolve => authBoundary.close(() => resolve()))
    }
    await stack.stop()
  }
}, 60_000)

function isolatedClient(key: string) {
  return createClient(local.url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

async function member() {
  const email = `${randomUUID()}@example.test`
  const password = `Aa0${randomBytes(18).toString('hex')}`
  const { data, error } = await isolatedClient(local.serviceKey).auth.admin.createUser({
    email, password, email_confirm: true,
  })
  if (error || !data.user) throw new Error('Fixture could not create a GoTrue member')
  const id = data.user.id
  stack.sql(`INSERT INTO public.users (id, email, nickname, is_email_verified)
    VALUES ('${id}', '${email}', '合成會員', true);`)
  return { id, email, password }
}

function request(path: string, body?: Record<string, string>, cookie?: string) {
  const headers = new Headers({ Accept: 'application/json' })
  if (body) headers.set('Content-Type', 'application/json')
  if (cookie) headers.set('Cookie', cookie)
  return fetch(new URL(path, origin), {
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined, headers,
  })
}

async function login(user: { email: string, password: string }) {
  const response = await request('/api/auth/login', { email: user.email, password: user.password })
  expect(response.status).toBe(200)
  const cookie = response.headers.getSetCookie().map(header => header.split(';', 1)[0]).join('; ')
  expect(cookie.length > 0).toBe(true)
  return cookie
}

function listing(seller: string) {
  const id = randomUUID()
  const book = randomUUID()
  stack.sql(`INSERT INTO public.books (id, title, author, category)
    VALUES ('${book}', '合成書目', '合成作者', 'OTHER');
    INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
    VALUES ('${id}', '${book}', '${seller}', 100, '合成書況', true, 'ACTIVE');
    INSERT INTO public.listing_photos (listing_id, position, storage_path)
    VALUES ('${id}', 1, 'listing_photo/${seller}/${randomUUID()}.jpg');`)
  return id
}

function order(buyer: string, listingId: string) {
  return stack.sql(`SET ROLE service_role; SELECT id FROM public.create_order_atomic(
    '${buyer}', '${listingId}', 'HOME_DELIVERY', '合成收件人', '0123456789', '合成地址');`)
}

function completedOrder(buyer: string, seller: string) {
  const listingId = listing(seller)
  const id = order(buyer, listingId)
  stack.sql(`UPDATE public.orders SET status = 'COMPLETED' WHERE id = '${id}';
    UPDATE public.listings SET status = 'SOLD' WHERE id = '${listingId}';`)
  return id
}

function cleanupService() {
  const client = isolatedClient(local.serviceKey)
  const clients = { getUserClient: async () => client, getServiceRoleClient: () => client }
  const repo = new SupabaseAccountRepository(clients)
  const auth = new SupabaseAuthAdminAdapter(clients, { url: local.url, key: local.anonKey })
  return new AccountService({ repo, auth })
}

async function retryAuthCleanup(userId: string) {
  const service = cleanupService()
  const run = Reflect.get(service, 'retryAuthCleanup') as ((userId: string) => Promise<unknown>) | undefined
  expect(typeof run, 'AccountService 提供受控的 Auth 清理重試').toBe('function')
  return run!.call(service, userId)
}

describe('[FR-004][FR-024][NFR-005][NFR-008][INT-ACC-05] 真實刪帳 HTTP', () => {
  it('[FR-024][NFR-005][INT-ACC-05] 訪客回 401，錯誤密碼回 401 且帳號與 Auth 身分仍可使用', async () => {
    const guest = await request(deletePath, { currentPassword: 'wrong' })
    expect(guest.status).toBe(401)
    const seller = await member()
    const cookie = await login(seller)
    const denied = await request(deletePath, { currentPassword: 'wrong' }, cookie)
    expect(denied.status).toBe(401)
    expect(await denied.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
    expect((await request('/api/auth/me', undefined, cookie)).status).toBe(200)
    expect(stack.sql(`SELECT EXISTS (SELECT FROM auth.users WHERE id = '${seller.id}');`)).toBe('t')
  })

  it('[FR-004][FR-024][NFR-008][INT-ACC-05] 未結訂單阻擋，結清後刪帳並保留交易與評價署名', async () => {
    const seller = await member()
    const buyer = await member()
    const sellerCookie = await login(seller)
    const buyerCookie = await login(buyer)
    const active = listing(seller.id)
    const pending = order(buyer.id, listing(seller.id))
    const history = completedOrder(buyer.id, seller.id)
    const review = randomUUID()
    const tokenHash = createHash('sha256').update(randomBytes(32)).digest('hex')
    stack.sql(`INSERT INTO public.reviews (id, order_id, reviewer_id, reviewee_id, rating)
      VALUES ('${review}', '${history}', '${seller.id}', '${buyer.id}', 5);
      INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at)
      VALUES ('${seller.id}', '${tokenHash}', now() + interval '1 hour');`)

    const denied = await request(deletePath, { currentPassword: seller.password }, sellerCookie)
    expect(denied.status).toBe(409)
    expect(await denied.json()).toMatchObject({ error: { code: 'CONFLICT' } })
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = '${active}';`)).toBe('ACTIVE')

    const cancelled = await request(`/api/orders/${pending}/cancel`, {}, buyerCookie)
    expect(cancelled.status).toBe(200)
    const removed = await request(deletePath, { currentPassword: seller.password }, sellerCookie)
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ deleted: true })
    expect(removed.headers.getSetCookie().some(header => /Max-Age=0/i.test(header))).toBe(true)
    expect((await request('/api/auth/login', { email: seller.email, password: seller.password })).status).toBe(401)

    expect(stack.sql(`SELECT (SELECT email IS NULL AND deleted_at IS NOT NULL AND NOT is_active
          FROM public.users WHERE id = '${seller.id}')
        AND NOT EXISTS (SELECT FROM auth.users WHERE id = '${seller.id}')
        AND NOT EXISTS (SELECT FROM public.email_verification_tokens WHERE user_id = '${seller.id}')
        AND (SELECT status = 'INACTIVE' FROM public.listings WHERE id = '${active}');`)).toBe('t')

    const publicProfile = await request(`/api/users/${seller.id}/public`)
    expect(publicProfile.status).toBe(200)
    expect(await publicProfile.json()).toEqual({ id: seller.id, nickname: '已刪除使用者', averageRating: null })
    const buyerHistory = await request(`/api/orders/${history}`, undefined, buyerCookie)
    expect(buyerHistory.status).toBe(200)
    expect(await buyerHistory.json()).toMatchObject({ id: history, sellerId: seller.id, status: 'COMPLETED' })
    const publicReview = await isolatedClient(local.anonKey).from('public_reviews')
      .select('reviewer_nickname, rating')
      .eq('id', review)
      .single()
    expect(publicReview.error).toBeNull()
    expect(publicReview.data).toEqual({ reviewer_nickname: '已刪除使用者', rating: 5 })
  })
})

describe('[FR-024][INT-ACC-06] 真實 GoTrue 邊界中斷與受控重試', () => {
  it('[FR-024][INT-ACC-06] GoTrue 刪除失敗回 500，保留停用，恢復後以同 UUID 清理且不重寫去識別化時間', async () => {
    const user = await member()
    const buyer = await member()
    const history = completedOrder(buyer.id, user.id)
    const cookie = await login(user)
    const beforeFailures = injectedFailures
    rejectDeletionOf = user.id
    const failure = await request(deletePath, { currentPassword: user.password }, cookie)
    expect(failure.status).toBe(500)
    expect(await failure.json()).toMatchObject({ error: { code: 'INTERNAL_ERROR' } })
    expect(injectedFailures).toBe(beforeFailures + 1)
    expect(stack.sql(`SELECT email IS NULL AND NOT is_active AND deleted_at IS NOT NULL
      AND EXISTS (SELECT FROM auth.users WHERE id = '${user.id}')
      FROM public.users WHERE id = '${user.id}';`)).toBe('t')
    expect([401, 403]).toContain((await request('/api/auth/me', undefined, cookie)).status)
    const deletedAt = stack.sql(`SELECT deleted_at FROM public.users WHERE id = '${user.id}';`)
    await retryAuthCleanup(user.id)
    await retryAuthCleanup(user.id)
    expect(stack.sql(`SELECT NOT EXISTS (SELECT FROM auth.users WHERE id = '${user.id}');`)).toBe('t')
    expect(stack.sql(`SELECT deleted_at FROM public.users WHERE id = '${user.id}';`)).toBe(deletedAt)
    expect(stack.sql(`SELECT seller_id = '${user.id}' AND buyer_id = '${buyer.id}' AND status = 'COMPLETED'
      FROM public.orders WHERE id = '${history}';`)).toBe('t')
  })

  it('[FR-024][INT-ACC-06] 受控重試拒絕仍有效的帳號並保留登入憑證', async () => {
    const user = await member()
    await expect(retryAuthCleanup(user.id)).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 })
    expect((await request('/api/auth/login', { email: user.email, password: user.password })).status).toBe(200)
  })
})
