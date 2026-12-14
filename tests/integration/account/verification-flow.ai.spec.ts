// @vitest-environment node
/**
 * [FR-001][FR-002][FR-003][FR-005][FR-012][NFR-005][NFR-008][INT-ACC-04] 註冊、Mailpit 驗證連結與交易權限切換。
 * [FR-001][FR-003][UT-ACC-04] 註冊寫入失敗的 Auth 補償。
 * [FR-003][UT-ACC-05] 無效、過期與重複使用的驗證連結。
 * [FR-003][UT-ACC-06][INT-ACC-01] 重寄的身分、冷卻、並行換發與舊連結作廢。
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { createTest } from '@nuxt/test-utils/e2e'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Database } from '#shared/types/database.types'
import { verificationStack } from './verification-stack.fixture'

const stack = verificationStack()
let local: Awaited<ReturnType<typeof stack.start>>
let app: ReturnType<typeof createTest> | undefined
let origin: string

beforeAll(async () => {
  local = await stack.start()
  const reservation = createServer()
  const port = await new Promise<number>((resolve, reject) => {
    reservation.once('error', reject)
    reservation.listen(0, '127.0.0.1', () => {
      const port = (reservation.address() as AddressInfo).port
      reservation.close(error => error ? reject(error) : resolve(port))
    })
  })
  origin = `http://127.0.0.1:${port}`
  app = createTest({
    rootDir: process.cwd(),
    dev: false,
    port,
    browser: false,
    env: {
      NUXT_PUBLIC_SUPABASE_URL: local.url,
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
    await stack.stop()
  }
}, 60_000)

function newMember() {
  return {
    email: `${randomUUID()}@example.test`,
    password: `Aa0${randomBytes(18).toString('hex')}`,
    nickname: '合成讀者',
  }
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function request(path: string, body?: object, cookie?: string) {
  const headers = new Headers({ Accept: 'application/json' })
  if (cookie) headers.set('Cookie', cookie)
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  return fetch(new URL(path, origin), {
    method: body === undefined ? 'GET' : 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
    redirect: 'manual',
  })
}

function errorBody(code: string, message?: string) {
  return {
    error: expect.objectContaining({ code, ...(message ? { message } : {}) }),
  }
}

async function mailbox(email: string) {
  const url = new URL('/api/v1/search', local.mailpit)
  url.searchParams.set('query', `to:${email}`)
  const response = await fetch(url)
  expect(response.status).toBe(200)
  const { messages } = await response.json() as { messages: Array<{ ID: string, To: Array<{ Address: string }> }> }
  return messages ?? []
}

async function verificationLink(id: string) {
  const response = await fetch(new URL(`/api/v1/message/${id}`, local.mailpit))
  expect(response.status).toBe(200)
  const { Text } = await response.json() as { Text: string }
  const link = Text.split(/\s+/).find(word => word.startsWith(`${origin}/auth/verify?token=`))
  if (!link) throw new Error('Mailpit message did not contain the local verification URL')
  const url = new URL(link)
  const token = url.searchParams.get('token') ?? ''
  expect(/^[a-f0-9]{64}$/.test(token)).toBe(true)
  return { url, token }
}

async function seedMember(member: ReturnType<typeof newMember>, verified = false) {
  const client = createClient<Database>(local.url, local.serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await client.auth.admin.createUser({
    email: member.email, password: member.password, email_confirm: true,
  })
  if (error || !data.user) throw new Error('Fixture could not create an isolated GoTrue identity')
  const id = data.user.id
  const { error: insertError } = await client.from('users').insert({
    id, email: member.email, nickname: member.nickname, is_email_verified: verified,
  })
  if (insertError) throw new Error('Fixture could not create an isolated profile')
  return id
}

function seedToken(id: string, { age = '61 seconds', expires = '23 hours' } = {}) {
  const token = randomBytes(32).toString('hex')
  stack.sql(`INSERT INTO public.email_verification_tokens (user_id, token_hash, created_at, expires_at)
    VALUES ('${id}', '${digest(token)}', now() - interval '${age}', now() + interval '${expires}');`)
  return token
}

async function login(member: ReturnType<typeof newMember>) {
  const response = await request('/api/auth/login', { email: member.email, password: member.password })
  expect(response.status).toBe(200)
  const cookie = response.headers.getSetCookie().map(header => header.split(';', 1)[0]).join('; ')
  expect(cookie.length > 0).toBe(true)
  return { profile: await response.json(), cookie }
}

function listingInput(sellerId: string) {
  return {
    book: { title: '合成驗收書目', author: '合成作者', category: 'OTHER' },
    price: 100,
    conditionDescription: '合成刊登書況',
    photoPaths: [`listing_photo/${sellerId}/${randomUUID()}.jpg`],
    photoDeclaration: true,
  }
}

function createListing(sellerId: string, input = listingInput(sellerId)) {
  // 0005 is available on main. The Listing HTTP adapter/ownership checks stay with Issue #49.
  return JSON.parse(stack.sql(`SET ROLE service_role;
    SELECT public.listing_create('${sellerId}', '${JSON.stringify(input)}'::jsonb);`)) as {
    listing: { id: string, status: string }
    book: { id: string }
  }
}

const invalidLink = '驗證連結無效或已過期，請重新寄送驗證信'

describe('[FR-001][FR-002][FR-003][FR-005][FR-012][NFR-005][NFR-008][INT-ACC-04] 真實本機 Account、Browse、Listing RPC 與 Order', () => {
  it('[FR-001][NFR-008][INT-ACC-04] 拒絕不合法註冊，Auth、平台與信箱皆無副作用', async () => {
    const member = newMember()
    const response = await request('/api/auth/register', { ...member, password: 'a1' })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject(errorBody('VALIDATION_ERROR'))
    expect(stack.sql(`SELECT NOT EXISTS (SELECT FROM auth.users WHERE email = '${member.email}')
      AND NOT EXISTS (SELECT FROM public.users WHERE email = '${member.email}');`)).toBe('t')
    expect(await mailbox(member.email)).toHaveLength(0)
  })

  it('[FR-001][FR-003][NFR-008][INT-ACC-04] 註冊 201，提交平台資料與摘要後只寄一封信，同信箱重複註冊 409', async () => {
    const member = newMember()
    const created = await request('/api/auth/register', {
      ...member, email: ` ${member.email.toUpperCase()} `, nickname: ` ${member.nickname} `,
    })
    expect(created.status).toBe(201)
    const profile = await created.json()
    expect(Object.keys(profile).sort()).toEqual([
      'averageRating', 'email', 'id', 'isEmailVerified', 'listingCount', 'nickname', 'registeredAt', 'role',
    ])
    expect(profile).toMatchObject({
      email: member.email, nickname: member.nickname, role: 'MEMBER',
      isEmailVerified: false, listingCount: 0, averageRating: null,
    })
    const duplicate = await request('/api/auth/register', member)
    expect(duplicate.status).toBe(409)
    expect(await duplicate.json()).toMatchObject(errorBody('CONFLICT', '此 Email 已被註冊'))

    const messages = await mailbox(member.email)
    expect(messages).toHaveLength(1)
    expect(messages[0]!.To).toEqual([expect.objectContaining({ Address: member.email })])
    const { token } = await verificationLink(messages[0]!.ID)
    expect(stack.sql(`
      SELECT (SELECT count(*) FROM auth.users WHERE email = '${member.email}') = 1
        AND (SELECT count(*) FROM public.users WHERE email = '${member.email}') = 1
        AND (SELECT count(*) FROM public.email_verification_tokens t
          JOIN public.users u ON u.id = t.user_id JOIN auth.users a ON a.id = u.id
          WHERE u.email = '${member.email}' AND NOT u.is_email_verified
            AND t.token_hash = '${digest(token)}' AND t.used_at IS NULL
            AND abs(extract(epoch FROM t.expires_at - t.created_at) - 86400) < 5) = 1;`)).toBe('t')
  })

  it('[FR-001][FR-003][UT-ACC-04] 資料庫拒絕首枚 Token 時回 500、回滾平台資料、清除本次 Auth 且不寄信', async () => {
    const member = newMember()
    stack.sql(`
      CREATE FUNCTION public.reject_fixture_token() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT FROM public.users WHERE id = NEW.user_id AND email = '${member.email}') THEN
          RAISE EXCEPTION 'integration fixture rejected token insert';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER reject_fixture_token BEFORE INSERT ON public.email_verification_tokens
      FOR EACH ROW EXECUTE FUNCTION public.reject_fixture_token();`)
    try {
      const response = await request('/api/auth/register', member)
      expect(response.status).toBe(500)
      expect(await response.json()).toMatchObject(errorBody('INTERNAL_ERROR'))
      expect(stack.sql(`SELECT NOT EXISTS (SELECT FROM auth.users WHERE email = '${member.email}')
        AND NOT EXISTS (SELECT FROM public.users WHERE email = '${member.email}');`)).toBe('t')
      expect(await mailbox(member.email)).toHaveLength(0)
    }
    finally {
      stack.sql('DROP TRIGGER reject_fixture_token ON public.email_verification_tokens; DROP FUNCTION public.reject_fixture_token();')
    }
  })

  it('[FR-002][FR-003][FR-005][FR-012][NFR-005][INT-ACC-04] 既有的未驗證會員能登入與瀏覽，兩種寫入都受保護', async () => {
    const sellerId = await seedMember(newMember(), true)
    const otherListing = createListing(sellerId)
    const member = newMember()
    const buyerId = await seedMember(member)
    const { profile, cookie } = await login(member)
    expect(profile.isEmailVerified).toBe(false)

    const browse = await request(`/api/books/${otherListing.book.id}`, undefined, cookie)
    expect(browse.status).toBe(200)
    expect(await browse.json()).toMatchObject({ listings: [expect.objectContaining({ id: otherListing.listing.id })] })
    expect(() => createListing(buyerId)).toThrow(/EMAIL_NOT_VERIFIED/)
    const denied = await request('/api/orders', {
      listingId: otherListing.listing.id, deliveryType: 'HOME_DELIVERY',
      recipientName: '合成收件人', recipientPhone: '0123456789', recipientAddress: '合成地址',
    }, cookie)
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject(errorBody('EMAIL_NOT_VERIFIED'))
  })

  it('[FR-002][FR-003][FR-005][FR-012][NFR-005][INT-ACC-04] 註冊進站後可瀏覽，真實連結驗證前後切換刊登 RPC 與下單權限', async () => {
    const sellerId = await seedMember(newMember(), true)
    const otherListing = createListing(sellerId)
    const member = newMember()
    const registered = await request('/api/auth/register', member)
    expect(registered.status).toBe(201)
    const { profile, cookie } = await login(member)
    expect(profile.isEmailVerified).toBe(false)
    const browse = await request(`/api/books/${otherListing.book.id}`, undefined, cookie)
    expect(browse.status).toBe(200)
    expect(await browse.json()).toMatchObject({ listings: [expect.objectContaining({ id: otherListing.listing.id })] })

    const input = listingInput(profile.id)
    expect(() => createListing(profile.id, input)).toThrow(/EMAIL_NOT_VERIFIED/)
    expect(stack.sql(`SELECT count(*) FROM public.listings WHERE seller_id = '${profile.id}';`)).toBe('0')

    const order = {
      listingId: otherListing.listing.id, deliveryType: 'HOME_DELIVERY',
      recipientName: '合成收件人', recipientPhone: '0123456789', recipientAddress: '合成地址',
    }
    const denied = await request('/api/orders', order, cookie)
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject(errorBody('EMAIL_NOT_VERIFIED'))

    const messages = await mailbox(member.email)
    expect(messages).toHaveLength(1)
    const { url, token } = await verificationLink(messages[0]!.ID)
    // Check the link in a fresh browser context without executing client JavaScript.
    const preview = await fetch(url, { redirect: 'manual' })
    expect(preview.status).toBe(200)
    await preview.body?.cancel()
    expect(stack.sql(`SELECT is_email_verified FROM public.users WHERE id = '${profile.id}';`)).toBe('f')

    const verified = await request('/api/auth/verify-email', { token })
    expect(verified.status).toBe(200)
    expect(await verified.json()).toEqual({ verified: true })
    const me = await request('/api/auth/me', undefined, cookie)
    expect(await me.json()).toMatchObject({ id: profile.id, isEmailVerified: true })
    expect(createListing(profile.id, input).listing.status).toBe('ACTIVE')
    const purchased = await request('/api/orders', order, cookie)
    expect(purchased.status).toBe(201)
    expect(await purchased.json()).toMatchObject({ listingId: otherListing.listing.id, status: 'PENDING_SHIPMENT' })
    expect(stack.sql(`SELECT status FROM public.listings WHERE id = '${otherListing.listing.id}';`)).toBe('LOCKED')

    const replay = await request('/api/auth/verify-email', { token })
    expect(replay.status).toBe(409)
    expect(await replay.json()).toMatchObject(errorBody('CONFLICT', invalidLink))
  })
})

describe('[FR-003][UT-ACC-05][UT-ACC-06][INT-ACC-01] 驗證與重寄 HTTP 契約', () => {
  it('[FR-003][UT-ACC-05] 訪客以有效 Token 驗證成功，重用回 409', async () => {
    const id = await seedMember(newMember())
    const token = seedToken(id)
    const response = await request('/api/auth/verify-email', { token })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ verified: true })
    expect(stack.sql(`SELECT u.is_email_verified AND t.used_at IS NOT NULL
      FROM public.users u JOIN public.email_verification_tokens t ON t.user_id = u.id WHERE u.id = '${id}';`)).toBe('t')
    const retry = await request('/api/auth/verify-email', { token })
    expect(retry.status).toBe(409)
    expect(await retry.json()).toMatchObject(errorBody('CONFLICT', invalidLink))
  })

  it('[FR-003][UT-ACC-05] 格式不符回 400，未知或過期連結回相同 409，過期 Token 不被消費', async () => {
    const malformed = await request('/api/auth/verify-email', { token: 'wrong-format' })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toMatchObject(errorBody('VALIDATION_ERROR'))

    const id = await seedMember(newMember())
    const expired = seedToken(id, { age: '25 hours', expires: '-1 hour' })
    for (const token of [expired, randomBytes(32).toString('hex')]) {
      const response = await request('/api/auth/verify-email', { token })
      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject(errorBody('CONFLICT', invalidLink))
    }
    expect(stack.sql(`SELECT NOT u.is_email_verified AND t.used_at IS NULL
      FROM public.users u JOIN public.email_verification_tokens t ON t.user_id = u.id WHERE u.id = '${id}';`)).toBe('t')
  })

  it('[FR-003][UT-ACC-06] 未登入回 401，已驗證回 409，停用會員的舊 Session 回 403，沒有寄件', async () => {
    const guest = await request('/api/auth/verification/resend', {})
    expect(guest.status).toBe(401)
    expect(await guest.json()).toMatchObject(errorBody('UNAUTHORIZED'))

    const verified = newMember()
    await seedMember(verified, true)
    const { cookie } = await login(verified)
    const denied = await request('/api/auth/verification/resend', {}, cookie)
    expect(denied.status).toBe(409)
    expect(await denied.json()).toMatchObject(errorBody('CONFLICT', '此帳號已完成 Email 驗證'))
    expect(await mailbox(verified.email)).toHaveLength(0)

    const suspended = newMember()
    const id = await seedMember(suspended)
    const activeSession = await login(suspended)
    stack.sql(`UPDATE public.users SET is_active = false WHERE id = '${id}';`)
    const response = await request('/api/auth/verification/resend', {}, activeSession.cookie)
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject(errorBody('ACCOUNT_SUSPENDED'))
    expect(await mailbox(suspended.email)).toHaveLength(0)
  })

  it('[FR-003][UT-ACC-06][INT-ACC-01] 冷卻內拒絕重寄，冷卻後並行僅寄一封並作廢舊連結', async () => {
    const member = newMember()
    const id = await seedMember(member)
    const oldToken = seedToken(id, { age: '0 seconds' })
    const { cookie } = await login(member)
    const cooldown = '請於 60 秒後再重新寄送驗證信'
    const tooSoon = await request('/api/auth/verification/resend', {}, cookie)
    expect(tooSoon.status).toBe(409)
    expect(await tooSoon.json()).toMatchObject(errorBody('CONFLICT', cooldown))
    expect(await mailbox(member.email)).toHaveLength(0)

    stack.sql(`UPDATE public.email_verification_tokens
      SET created_at = clock_timestamp() - interval '61 seconds' WHERE user_id = '${id}';`)
    const results = await Promise.all([
      request('/api/auth/verification/resend', {}, cookie),
      request('/api/auth/verification/resend', {}, cookie),
    ])
    expect(results.map(response => response.status).sort()).toEqual([200, 409])
    expect(await results.find(response => response.status === 200)!.json()).toEqual({ sent: true })
    expect(await results.find(response => response.status === 409)!.json()).toMatchObject(errorBody('CONFLICT', cooldown))

    const messages = await mailbox(member.email)
    expect(messages).toHaveLength(1)
    const { token } = await verificationLink(messages[0]!.ID)
    expect(stack.sql(`SELECT count(*) = 1 AND bool_and(token_hash = '${digest(token)}'
      AND expires_at - created_at = interval '24 hours') FROM public.email_verification_tokens
      WHERE user_id = '${id}' AND used_at IS NULL;`)).toBe('t')

    const stale = await request('/api/auth/verify-email', { token: oldToken })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject(errorBody('CONFLICT', invalidLink))
    const replacement = await request('/api/auth/verify-email', { token })
    expect(replacement.status).toBe(200)
    expect(await replacement.json()).toEqual({ verified: true })
  })
})
