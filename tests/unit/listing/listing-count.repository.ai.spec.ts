/**
 * [FR-004][NFR-005][UT-ACC-09] 賣家刊登數量查詢僅使用 User Client（受 RLS 約束），並依角色控管存取權限。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createListingCountService, SupabaseListingCountRepository } from '#server/modules/listing/listing.repository'
import { ERROR_CODES } from '#shared/constants/error-codes'

function setup(count: number | null = 4, error: { message: string } | null = null) {
  const event = { context: {} } as H3Event
  const sellerId = randomUUID()
  const eq = vi.fn().mockResolvedValue({ count, error })
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))
  const clients = {
    getUserClient: vi.fn(async () => ({ from }) as unknown as SupabaseClient),
    getServiceRoleClient: vi.fn(),
  }
  const actor: AuthContext = {
    userId: sellerId,
    email: 'seller@example.test',
    role: 'MEMBER',
    isEmailVerified: true,
    isActive: true,
  }
  return { event, sellerId, actor, eq, select, from, clients }
}

describe('[FR-004][NFR-005][UT-ACC-09] SupabaseListingCountRepository', () => {
  it.each([0, 4])('[FR-004][NFR-005][UT-ACC-09] 使用 User Client 查詢指定賣家的刊登總數（%i）', async (expectedCount) => {
    const f = setup(expectedCount)
    const repo = new SupabaseListingCountRepository(f.event, f.clients)

    await expect(repo.countListingsBySeller(f.sellerId)).resolves.toBe(expectedCount)
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(f.from).toHaveBeenCalledExactlyOnceWith('listings')
    expect(f.select).toHaveBeenCalledExactlyOnceWith('id', { count: 'exact', head: true })
    expect(f.eq).toHaveBeenCalledExactlyOnceWith('seller_id', f.sellerId)
  })

  it.each([
    { count: null, error: { message: 'private db detail' } },
    { count: null, error: null },
  ])('[FR-004][NFR-005][UT-ACC-09] 查詢錯誤或缺乏 count 時回傳 500 INTERNAL_ERROR，不外洩細節也不降級為 Service Role', async ({ count, error }) => {
    const f = setup(count, error)
    const repo = new SupabaseListingCountRepository(f.event, f.clients)

    const result = repo.countListingsBySeller(f.sellerId)
    await expect(result).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL_ERROR,
      httpStatus: 500,
    })
    await expect(result).rejects.not.toThrow('private db detail')
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})

describe('[FR-004][NFR-005][UT-ACC-09] createListingCountService', () => {
  it.each([true, false])('[FR-004][NFR-005][UT-ACC-09] 允許有效會員（已驗證=%s）查詢自己的刊登數', async (isEmailVerified) => {
    const f = setup(3)
    const service = createListingCountService(f.event, f.clients)

    await expect(service.countListingsBySeller({ ...f.actor, isEmailVerified }, f.sellerId)).resolves.toBe(3)
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][UT-ACC-09] 允許有效管理員查詢其他賣家的刊登數', async () => {
    const f = setup(5)
    const service = createListingCountService(f.event, f.clients)
    const admin: AuthContext = {
      ...f.actor,
      userId: randomUUID(),
      role: 'ADMIN',
    }

    await expect(service.countListingsBySeller(admin, f.sellerId)).resolves.toBe(5)
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][UT-ACC-09] 拒絕其他一般會員查詢他人刊登數（403 FORBIDDEN）', async () => {
    const f = setup(2)
    const service = createListingCountService(f.event, f.clients)
    const otherMember: AuthContext = {
      ...f.actor,
      userId: randomUUID(),
      role: 'MEMBER',
    }

    await expect(service.countListingsBySeller(otherMember, f.sellerId)).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    expect(f.clients.getUserClient).not.toHaveBeenCalled()
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-005][UT-ACC-09] 拒絕停用帳號查詢刊登數（403 ACCOUNT_SUSPENDED）', async () => {
    const f = setup(2)
    const service = createListingCountService(f.event, f.clients)

    await expect(service.countListingsBySeller({ ...f.actor, isActive: false }, f.sellerId)).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })
    expect(f.clients.getUserClient).not.toHaveBeenCalled()
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})
