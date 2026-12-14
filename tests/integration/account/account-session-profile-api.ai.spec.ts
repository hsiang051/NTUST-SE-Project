/**
 * [FR-002][FR-003][NFR-005][UT-ACC-07][UT-ACC-08] 登入 HTTP 契約。
 * [FR-004][NFR-005][INT-ACC-03][INT-ACC-05] 私人檔案查詢 HTTP 契約。
 * [FR-004][NFR-005][UT-ACC-10][INT-ACC-05] 暱稱修改 HTTP 契約。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const actor: AuthContext = {
  userId: randomUUID(),
  email: 'member@example.test',
  role: 'MEMBER',
  isEmailVerified: false,
  isActive: true,
}
const requestId = 'req_account_session_profile'
const registeredAt = '2026-12-12T00:00:00.000Z'

const readBody = vi.fn()
const setStatus = vi.fn()
const setHeader = vi.fn()

const signInWithPassword = vi.fn()
const signOut = vi.fn()
const userMaybeSingle = vi.fn()
const userEq = vi.fn(() => ({ maybeSingle: userMaybeSingle }))
const userSelect = vi.fn(() => ({ eq: userEq }))
const listingEq = vi.fn()
const listingSelect = vi.fn(() => ({ eq: listingEq }))
const userFrom = vi.fn((table: string) => {
  if (table === 'users') return { select: userSelect }
  if (table === 'listings') return { select: listingSelect }
  throw new Error(`Unexpected userFrom table: ${table}`)
})

const adminMaybeSingle = vi.fn()
const adminSelect = vi.fn(() => ({ maybeSingle: adminMaybeSingle }))
const adminIs = vi.fn(() => ({ select: adminSelect }))
const adminEq = vi.fn()
const adminUpdate = vi.fn(() => ({ eq: adminEq }))
const adminFrom = vi.fn(() => ({ update: adminUpdate }))

const clients = {
  getUserClient: vi.fn(async () => ({
    auth: { signInWithPassword, signOut },
    from: userFrom,
  }) as unknown as SupabaseClient),
  getServiceRoleClient: vi.fn(() => ({
    from: adminFrom,
  }) as unknown as SupabaseClient),
}

let loginHandler: typeof import('~~/server/api/auth/login.post').default
let meHandler: typeof import('~~/server/api/auth/me.get').default
let profileHandler: typeof import('~~/server/api/auth/profile.patch').default

function request(auth: AuthContext | null = null) {
  return { context: { auth, authSource: { clients }, requestId } } as H3Event
}

function makeUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: actor.userId,
    email: actor.email,
    role: 'MEMBER',
    nickname: '測試讀者',
    average_rating: 4.5,
    registered_at: registeredAt,
    is_email_verified: false,
    is_active: true,
    deleted_at: null,
    ...overrides,
  }
}

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readBody', readBody)
  vi.stubGlobal('setResponseStatus', setStatus)
  vi.stubGlobal('setResponseHeader', setHeader)
  const key = randomUUID()
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { supabase: { url: 'https://supabase.example.test', key } } }))
  loginHandler = (await import('~~/server/api/auth/login.post')).default
  meHandler = (await import('~~/server/api/auth/me.get')).default
  profileHandler = (await import('~~/server/api/auth/profile.patch')).default
})

beforeEach(() => {
  vi.clearAllMocks()
  adminEq.mockImplementation(() => ({ eq: adminEq, is: adminIs }))
  signInWithPassword.mockResolvedValue({ data: { user: { id: actor.userId }, session: {} }, error: null })
  signOut.mockResolvedValue({ error: null })
  userMaybeSingle.mockResolvedValue({ data: makeUserRow(), error: null })
  listingEq.mockResolvedValue({ count: 3, error: null })
  adminMaybeSingle.mockResolvedValue({ data: makeUserRow({ nickname: '新暱稱' }), error: null })
})

afterAll(() => vi.unstubAllGlobals())

describe('[FR-002][FR-003][NFR-005][UT-ACC-07][UT-ACC-08] POST /api/auth/login', () => {
  it('[FR-002][UT-ACC-07] 設定 no-store，輸入格式錯誤或 Body 無效回 400 且不呼叫 Auth 或 DB', async () => {
    readBody.mockResolvedValueOnce({ email: 'not-an-email', password: '' })
    const event = request()
    await expect(loginHandler(event)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR', requestId },
    })
    expect(setHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(event, 400)
    expect(signInWithPassword).not.toHaveBeenCalled()
    expect(userFrom).not.toHaveBeenCalled()
  })

  it.each(['invalid_credentials', 'user_not_found'])('[FR-002][UT-ACC-07] Auth 拒絕（%s）時回統一 401 訊息，不查詢 DB', async (code) => {
    readBody.mockResolvedValueOnce({ email: actor.email, password: randomUUID() })
    signInWithPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code } })
    const event = request()
    await expect(loginHandler(event)).resolves.toMatchObject({
      error: { code: 'UNAUTHORIZED', message: 'Email 或密碼不正確', requestId },
    })
    expect(setStatus).toHaveBeenCalledWith(event, 401)
    expect(userFrom).not.toHaveBeenCalled()
  })

  it('[FR-002][FR-003][NFR-005][UT-ACC-08] 未驗證有效帳號登入成功，使用 User Client 回傳完整私人檔案', async () => {
    const password = randomUUID()
    readBody.mockResolvedValueOnce({ email: `  ${actor.email.toUpperCase()}  `, password })
    const event = request()

    await expect(loginHandler(event)).resolves.toStrictEqual({
      id: actor.userId,
      email: actor.email,
      nickname: '測試讀者',
      role: 'MEMBER',
      isEmailVerified: false,
      averageRating: 4.5,
      listingCount: 3,
      registeredAt,
    })
    expect(setHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'no-store')
    expect(signInWithPassword).toHaveBeenCalledWith({ email: actor.email, password })
    expect(userFrom.mock.calls).toEqual([['users'], ['listings']])
    expect(clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it('[FR-002][NFR-005][UT-ACC-08] 停用帳號登入後清除 Session 並回 403 ACCOUNT_SUSPENDED', async () => {
    readBody.mockResolvedValueOnce({ email: actor.email, password: randomUUID() })
    userMaybeSingle.mockResolvedValueOnce({ data: makeUserRow({ is_active: false }), error: null })
    const event = request()

    await expect(loginHandler(event)).resolves.toMatchObject({
      error: { code: 'ACCOUNT_SUSPENDED', requestId },
    })
    expect(setStatus).toHaveBeenCalledWith(event, 403)
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  })

  it.each([
    { label: '查無帳號列', row: null },
    { label: '已刪除帳號', row: makeUserRow({ is_active: false, deleted_at: '2026-12-12T01:00:00.000Z' }) },
  ])('[FR-002][UT-ACC-07] $label 清除 Session 並回統一 401 訊息', async ({ row }) => {
    readBody.mockResolvedValueOnce({ email: actor.email, password: randomUUID() })
    userMaybeSingle.mockResolvedValueOnce({ data: row, error: null })
    const event = request()

    await expect(loginHandler(event)).resolves.toMatchObject({
      error: { code: 'UNAUTHORIZED', message: 'Email 或密碼不正確', requestId },
    })
    expect(setStatus).toHaveBeenCalledWith(event, 401)
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  })
})

describe('[FR-004][NFR-005][INT-ACC-03][INT-ACC-05] GET /api/auth/me', () => {
  it.each([
    { auth: null, code: 'UNAUTHORIZED', status: 401 },
    { auth: { ...actor, isActive: false }, code: 'ACCOUNT_SUSPENDED', status: 403 },
  ])('[FR-004][NFR-005][INT-ACC-03] $code 時拒絕請求且不查詢 DB', async ({ auth, code, status }) => {
    const event = request(auth)
    await expect(meHandler(event)).resolves.toMatchObject({ error: { code, requestId } })
    expect(setHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(event, status)
    expect(userFrom).not.toHaveBeenCalled()
    expect(clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][INT-ACC-05] 有效登入者（含未驗證）透過 User Client 讀取本人私人檔案與刊登數', async () => {
    const event = request(actor)
    await expect(meHandler(event)).resolves.toStrictEqual({
      id: actor.userId,
      email: actor.email,
      nickname: '測試讀者',
      role: 'MEMBER',
      isEmailVerified: false,
      averageRating: 4.5,
      listingCount: 3,
      registeredAt,
    })
    expect(setHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'no-store')
    expect(userFrom.mock.calls).toEqual([['users'], ['listings']])
    expect(userEq).toHaveBeenCalledExactlyOnceWith('id', actor.userId)
    expect(listingEq).toHaveBeenCalledExactlyOnceWith('seller_id', actor.userId)
    expect(clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})

describe('[FR-004][NFR-005][UT-ACC-10][INT-ACC-05] PATCH /api/auth/profile', () => {
  it.each([
    { auth: null, code: 'UNAUTHORIZED', status: 401 },
    { auth: { ...actor, isActive: false }, code: 'ACCOUNT_SUSPENDED', status: 403 },
  ])('[FR-004][NFR-005][INT-ACC-05] $code 時不讀取 Body 也不更新 DB', async ({ auth, code, status }) => {
    const event = request(auth)
    await expect(profileHandler(event)).resolves.toMatchObject({ error: { code, requestId } })
    expect(setHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(event, status)
    expect(readBody).not.toHaveBeenCalled()
    expect(adminUpdate).not.toHaveBeenCalled()
  })

  it.each([
    { label: '帶入 email', body: { nickname: '新暱稱', email: 'hack@example.test' } },
    { label: '帶入 role', body: { nickname: '新暱稱', role: 'ADMIN' } },
    { label: '空白暱稱', body: { nickname: '   ' } },
    { label: '超過 50 字暱稱', body: { nickname: '字'.repeat(51) } },
  ])('[FR-004][NFR-005][UT-ACC-10] 拒絕非法輸入（$label）並回 400 VALIDATION_ERROR', async ({ body }) => {
    readBody.mockResolvedValueOnce(body)
    const event = request(actor)
    await expect(profileHandler(event)).resolves.toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(setStatus).toHaveBeenCalledWith(event, 400)
    expect(adminUpdate).not.toHaveBeenCalled()
    expect(userFrom).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][UT-ACC-10][INT-ACC-05] 修剪並更新本人暱稱，透過 User Client 附帶最新刊登數', async () => {
    readBody.mockResolvedValueOnce({ nickname: '  新暱稱  ' })
    const event = request(actor)
    await expect(profileHandler(event)).resolves.toStrictEqual({
      id: actor.userId,
      email: actor.email,
      nickname: '新暱稱',
      role: 'MEMBER',
      isEmailVerified: false,
      averageRating: 4.5,
      listingCount: 3,
      registeredAt,
    })
    expect(setHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'no-store')
    expect(adminFrom).toHaveBeenCalledExactlyOnceWith('users')
    expect(adminUpdate).toHaveBeenCalledWith({ nickname: '新暱稱', updated_at: expect.any(String) })
    expect(adminEq.mock.calls).toEqual([['id', actor.userId], ['is_active', true]])
    expect(adminIs).toHaveBeenCalledExactlyOnceWith('deleted_at', null)
    expect(userFrom).toHaveBeenCalledExactlyOnceWith('listings')
  })
})
