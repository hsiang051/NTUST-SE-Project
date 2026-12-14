/**
 * [FR-004][NFR-005][UT-ACC-09] 正式 Repository 的公開投影與私人讀取分流。
 * [FR-004][NFR-005][UT-ACC-10] 暱稱寫入限制。
 */
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { SupabaseAccountRepository } from '#server/modules/account/account.repository'

function setup() {
  const event = { context: {} } as H3Event
  const id = randomUUID()
  const user = {
    id,
    email: 'member@example.test',
    role: 'MEMBER',
    nickname: '讀者',
    average_rating: null,
    registered_at: '2026-12-12T00:00:00.000Z',
    is_email_verified: false,
    is_active: true,
    deleted_at: null,
  }
  const maybeSingle = vi.fn().mockResolvedValue({ data: user, error: null })
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    maybeSingle,
  }
  const userFrom = vi.fn().mockReturnValue(query)
  const adminFrom = vi.fn().mockReturnValue(query)
  const clients = {
    getUserClient: vi.fn(async () => ({ from: userFrom }) as unknown as SupabaseClient),
    getServiceRoleClient: vi.fn(() => ({ from: adminFrom }) as unknown as SupabaseClient),
  }
  const repository = new SupabaseAccountRepository(clients)
  return { event, id, user, query, clients, repository, userFrom, adminFrom }
}

describe('[FR-004][NFR-005][UT-ACC-09] 公開與私人資料來源', () => {
  it('[FR-004][NFR-005][UT-ACC-09] 公開查詢只向公開 View 選取三欄', async () => {
    const f = setup()
    await expect(f.repository.findPublicById(f.event, f.id))
      .resolves.toStrictEqual({ id: f.id, nickname: '讀者', averageRating: null })
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(f.userFrom).toHaveBeenCalledExactlyOnceWith('public_user_profiles')
    expect(f.query.select).toHaveBeenCalledExactlyOnceWith('id, nickname, average_rating')
    expect(f.query.eq).toHaveBeenCalledExactlyOnceWith('id', f.id)
  })

  it('[FR-004][NFR-005][UT-ACC-09] 私人查詢使用 RLS Client 並轉換欄位', async () => {
    const f = setup()
    await expect(f.repository.findById(f.event, f.id)).resolves.toStrictEqual({
      id: f.id,
      email: f.user.email,
      role: 'MEMBER',
      nickname: '讀者',
      averageRating: null,
      registeredAt: f.user.registered_at,
      isEmailVerified: false,
      isActive: true,
      deletedAt: null,
    })
    expect(f.userFrom).toHaveBeenCalledExactlyOnceWith('users')
    expect(f.query.eq).toHaveBeenCalledExactlyOnceWith('id', f.id)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][UT-ACC-09] RLS 找不到本人列時回 null，無特權重試', async () => {
    const f = setup()
    f.query.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(f.repository.findById(f.event, f.id)).resolves.toBeNull()
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][UT-ACC-09] 查詢異常以通用錯誤回報，無特權讀取', async () => {
    const f = setup()
    f.query.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'private database error' } })
    const result = f.repository.findById(f.event, f.id)
    await expect(result).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    await expect(result).rejects.not.toThrow('private database error')
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})

describe('[FR-004][NFR-005][UT-ACC-10] 限定暱稱更新對象', () => {
  it('[FR-004][NFR-005][UT-ACC-10] 只寫入暱稱與更新時間，只更新仍有效且未刪除的目標', async () => {
    const f = setup()
    f.query.maybeSingle.mockResolvedValueOnce({ data: { ...f.user, nickname: '新暱稱' }, error: null })
    await expect(f.repository.updateNickname(f.id, '新暱稱')).resolves.toMatchObject({ id: f.id, nickname: '新暱稱' })
    expect(f.adminFrom).toHaveBeenCalledExactlyOnceWith('users')
    expect(f.userFrom).not.toHaveBeenCalled()
    expect(f.query.eq.mock.calls).toEqual([['id', f.id], ['is_active', true]])
    expect(f.query.is).toHaveBeenCalledExactlyOnceWith('deleted_at', null)
    const [payload] = f.query.update.mock.calls[0]!
    expect(payload).toStrictEqual({ nickname: '新暱稱', updated_at: expect.any(String) })
    expect(Number.isFinite(Date.parse(payload.updated_at))).toBe(true)
  })

  it('[FR-004][NFR-005][UT-ACC-10] 帳號已停用或刪除時，資料庫沒有更新列即回 403', async () => {
    const f = setup()
    f.query.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(f.repository.updateNickname(f.id, '新暱稱')).rejects.toMatchObject({
      code: 'ACCOUNT_SUSPENDED', httpStatus: 403,
    })
  })
})
