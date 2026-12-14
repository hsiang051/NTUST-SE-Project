/**
 * [FR-004][NFR-005][INT-ACC-05] 外部 API 的公開投影（僅檔案部分）。
 * [FR-002][FR-004][NFR-004][INT-ACC-03] 登出與改密碼的 HTTP 契約。
 * 此層使用 Supabase 替身，驗證真實 route、Guard、Service 與 Adapter 的組合。
 */
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuthContext } from '#shared/types/auth'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient }))

const actor: AuthContext = {
  userId: randomUUID(),
  email: 'member@example.test',
  role: 'MEMBER',
  isEmailVerified: false,
  isActive: true,
}
const requestId = 'req_account_contract'
const readBody = vi.fn()
const getRouterParam = vi.fn()
const setStatus = vi.fn()
const setHeader = vi.fn()
const userSignOut = vi.fn()
const standaloneSignIn = vi.fn()
const standaloneSignOut = vi.fn()
const updatePassword = vi.fn()
const select = vi.fn()
const from = vi.fn()
const eq = vi.fn()
const maybeSingle = vi.fn()
const clients = {
  getUserClient: vi.fn(async () => ({ auth: { signOut: userSignOut }, from }) as unknown as SupabaseClient),
  getServiceRoleClient: vi.fn(() => ({ auth: { admin: { updateUserById: updatePassword } } }) as unknown as SupabaseClient),
}
let publicProfile: typeof import('~~/server/api/users/[id]/public.get').default
let logout: typeof import('~~/server/api/auth/logout.post').default
let password: typeof import('~~/server/api/auth/password.put').default

function request(auth: AuthContext | null = null) {
  return { context: { auth, authSource: { clients }, requestId } } as H3Event
}

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readBody', readBody)
  vi.stubGlobal('getRouterParam', getRouterParam)
  vi.stubGlobal('setResponseStatus', setStatus)
  vi.stubGlobal('setResponseHeader', setHeader)
  const key = randomUUID()
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { supabase: { url: 'https://supabase.example.test', key } } }))
  publicProfile = (await import('~~/server/api/users/[id]/public.get')).default
  logout = (await import('~~/server/api/auth/logout.post')).default
  password = (await import('~~/server/api/auth/password.put')).default
})

beforeEach(() => {
  vi.clearAllMocks()
  getRouterParam.mockReturnValue(actor.userId)
  from.mockReturnValue({ select })
  select.mockReturnValue({ eq })
  eq.mockReturnValue({ maybeSingle })
  maybeSingle.mockResolvedValue({ data: { id: actor.userId, nickname: '讀者', average_rating: null, email: actor.email }, error: null })
  userSignOut.mockResolvedValue({ error: null })
  createClient.mockReturnValue({ auth: { signInWithPassword: standaloneSignIn, signOut: standaloneSignOut } })
  standaloneSignIn.mockResolvedValue({ data: { user: { id: actor.userId }, session: {} }, error: null })
  standaloneSignOut.mockResolvedValue({ error: null })
  updatePassword.mockResolvedValue({ error: null })
})
afterAll(() => vi.unstubAllGlobals())

describe('[FR-004][NFR-005][INT-ACC-05] 公開檔案 HTTP 契約', () => {
  it('[FR-004][NFR-005][INT-ACC-05] 匿名也能取回公開三欄', async () => {
    await expect(publicProfile(request())).resolves.toStrictEqual({ id: actor.userId, nickname: '讀者', averageRating: null })
    expect(from).toHaveBeenCalledExactlyOnceWith('public_user_profiles')
    expect(clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][INT-ACC-05] 不合法 ID 回 400，無資料庫查詢', async () => {
    getRouterParam.mockReturnValueOnce('invalid')
    const event = request()
    await expect(publicProfile(event)).resolves.toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(setStatus).toHaveBeenCalledWith(event, 400)
    expect(clients.getUserClient).not.toHaveBeenCalled()
  })

  it('[FR-004][INT-ACC-05] 查無公開檔案回 404', async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    const event = request()
    await expect(publicProfile(event)).resolves.toMatchObject({ error: { code: 'NOT_FOUND', requestId } })
    expect(setStatus).toHaveBeenCalledWith(event, 404)
  })
})

describe('[FR-002][INT-ACC-03] 登出 HTTP 契約', () => {
  it('[FR-002][INT-ACC-03] 匿名請求回 401，不呼叫 Auth 登出', async () => {
    const event = request()
    await expect(logout(event)).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED', requestId } })
    expect(setStatus).toHaveBeenCalledWith(event, 401)
    expect(userSignOut).not.toHaveBeenCalled()
  })

  it('[FR-002][INT-ACC-03] 目前登入者登出，回 204 無本文', async () => {
    const event = request(actor)
    await expect(logout(event)).resolves.toBeUndefined()
    expect(setStatus).toHaveBeenCalledWith(event, 204)
    expect(userSignOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  })
})

describe('[FR-004][NFR-004][INT-ACC-03] 改密碼 HTTP 契約', () => {
  it.each([
    { auth: null, code: 'UNAUTHORIZED', status: 401 },
    { auth: { ...actor, isActive: false }, code: 'ACCOUNT_SUSPENDED', status: 403 },
  ])('[FR-004][NFR-004][INT-ACC-03] $code 不讀取 Body 或更新密碼', async ({ auth, code, status }) => {
    const event = request(auth)
    await expect(password(event)).resolves.toMatchObject({ error: { code, requestId } })
    expect(setStatus).toHaveBeenCalledWith(event, status)
    expect(readBody).not.toHaveBeenCalled()
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-004][INT-ACC-03] 拒絕帶入 userId，無 Auth 寫入', async () => {
    readBody.mockResolvedValueOnce({ userId: randomUUID(), currentPassword: randomUUID(), newPassword: randomUUID() + 'a1' })
    const event = request(actor)
    await expect(password(event)).resolves.toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(setStatus).toHaveBeenCalledWith(event, 400)
    expect(standaloneSignIn).not.toHaveBeenCalled()
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-004][INT-ACC-03] 回傳成功並只更新目前登入者的密碼', async () => {
    const currentPassword = randomUUID()
    const newPassword = randomUUID() + 'a1'
    readBody.mockResolvedValueOnce({ currentPassword, newPassword })
    await expect(password(request(actor))).resolves.toStrictEqual({ updated: true })
    expect(updatePassword).toHaveBeenCalledOnce()
    const [userId, payload] = updatePassword.mock.calls[0]!
    expect(userId).toBe(actor.userId)
    expect(Object.keys(payload)).toEqual(['password'])
    expect(payload.password === newPassword).toBe(true)
    expect(userSignOut).not.toHaveBeenCalled()
  })
})
