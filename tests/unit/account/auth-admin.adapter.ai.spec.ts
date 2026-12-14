/**
 * [FR-002][UT-ACC-07] SSR 登入與統一憑證錯誤。
 * [FR-002][INT-ACC-03] Session 登出委派。
 * [FR-004][NFR-004][UT-ACC-11] 以獨立 Auth Client 重驗，只修改目標帳號的密碼。
 */
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { SupabaseAuthAdminAdapter } from '#server/modules/account/auth-admin.adapter'

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient }))

function setup() {
  createClient.mockReset()
  const event = { context: {} } as H3Event
  const userId = randomUUID()
  const email = 'member@example.test'
  const password = randomUUID()
  const publicKey = randomUUID()
  const url = 'https://supabase.example.test'
  const signInWithPassword = vi.fn().mockResolvedValue({ data: { user: { id: userId }, session: {} }, error: null })
  const signOut = vi.fn().mockResolvedValue({ error: null })
  const updateUserById = vi.fn().mockResolvedValue({ error: null })
  const clients = {
    getUserClient: vi.fn<SupabaseClientProvider['getUserClient']>().mockImplementation(async () => ({ auth: { signInWithPassword, signOut } }) as unknown as SupabaseClient),
    getServiceRoleClient: vi.fn<SupabaseClientProvider['getServiceRoleClient']>().mockImplementation(() => ({ auth: { admin: { updateUserById } } }) as unknown as SupabaseClient),
  }
  const adapter = new SupabaseAuthAdminAdapter(clients, { url, key: publicKey })
  return { event, userId, email, password, publicKey, url, clients, adapter, signInWithPassword, signOut, updateUserById }
}

describe('[FR-002][UT-ACC-07][INT-ACC-03] Supabase 登入與登出', () => {
  it('[FR-002][UT-ACC-07] 登入使用請求範圍的 Client 並回傳已認證的 ID', async () => {
    const f = setup()
    await expect(f.adapter.signInWithPassword(f.event, f.email, f.password)).resolves.toBe(f.userId)
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    const [payload] = f.signInWithPassword.mock.calls[0]!
    expect(payload.email).toBe(f.email)
    expect(payload.password === f.password).toBe(true)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it.each(['invalid_credentials', 'user_not_found'])('[FR-002][UT-ACC-07] %s 統一映射為 401', async (code) => {
    const f = setup()
    f.signInWithPassword.mockResolvedValueOnce({ data: null, error: { code, message: 'private Auth message' } })
    await expect(f.adapter.signInWithPassword(f.event, f.email, f.password)).rejects.toMatchObject({
      httpStatus: 401, code: 'UNAUTHORIZED', message: 'Email 或密碼不正確',
    })
  })

  it('[FR-002][UT-ACC-07] Auth 服務異常回通用錯誤', async () => {
    const f = setup()
    f.signInWithPassword.mockResolvedValueOnce({ data: null, error: { status: 500, message: 'private Auth message' } })
    const result = f.adapter.signInWithPassword(f.event, f.email, f.password)
    await expect(result).rejects.toMatchObject({ httpStatus: 500, code: 'INTERNAL_ERROR' })
    await expect(result).rejects.not.toThrow('private Auth message')
  })

  it('[FR-002][INT-ACC-03] 清除當前請求的 Session', async () => {
    const f = setup()
    await expect(f.adapter.signOut(f.event)).resolves.toBeUndefined()
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})

describe('[FR-004][NFR-004][UT-ACC-11] Supabase 密碼操作', () => {
  it('[FR-004][NFR-004][UT-ACC-11] 在非持久化 Client 重驗後清掉臨時 Session', async () => {
    const f = setup()
    const signInWithPassword = vi.fn().mockResolvedValue({ data: { user: { id: f.userId }, session: {} }, error: null })
    const signOut = vi.fn().mockResolvedValue({ error: null })
    createClient.mockReturnValue({ auth: { signInWithPassword, signOut } })
    await expect(f.adapter.verifyCurrentPassword(f.email, f.password)).resolves.toBe(true)
    expect(createClient.mock.calls[0]?.[0]).toBe(f.url)
    expect(createClient.mock.calls[0]?.[1] === f.publicKey).toBe(true)
    expect(createClient.mock.calls[0]?.[2]).toMatchObject({
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const [payload] = signInWithPassword.mock.calls[0]!
    expect(payload.email).toBe(f.email)
    expect(payload.password === f.password).toBe(true)
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
    expect(f.clients.getUserClient).not.toHaveBeenCalled()
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][UT-ACC-11] 舊密碼不符回 false，未建立或登出現有 Session', async () => {
    const f = setup()
    const signInWithPassword = vi.fn().mockResolvedValue({ data: null, error: { code: 'invalid_credentials' } })
    const signOut = vi.fn()
    createClient.mockReturnValue({ auth: { signInWithPassword, signOut } })
    await expect(f.adapter.verifyCurrentPassword(f.email, f.password)).resolves.toBe(false)
    expect(signOut).not.toHaveBeenCalled()
    expect(f.clients.getUserClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-004][UT-ACC-11] 只送 password 欄位，並限定 Auth 目標 ID', async () => {
    const f = setup()
    await expect(f.adapter.updatePassword(f.userId, f.password)).resolves.toBeUndefined()
    expect(f.clients.getUserClient).not.toHaveBeenCalled()
    expect(f.clients.getServiceRoleClient).toHaveBeenCalledOnce()
    expect(f.updateUserById).toHaveBeenCalledOnce()
    const [id, payload] = f.updateUserById.mock.calls[0]!
    expect(id).toBe(f.userId)
    expect(Object.keys(payload)).toEqual(['password'])
    expect(payload.password === f.password).toBe(true)
  })
})
