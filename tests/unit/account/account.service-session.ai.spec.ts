/**
 * [FR-002][UT-ACC-07] 登入失敗統一回應。
 * [FR-002][FR-003][NFR-005][UT-ACC-08] 登入與 Session 狀態。
 * [FR-002][INT-ACC-03] 登出委派，HTTP 與實際 Session 留待整合測試。
 */
import type { H3Event } from 'h3'
import type { AccountRepository, AccountRow } from '#server/modules/account/account.repository'
import type { AuthAdminAdapter } from '#server/modules/account/auth-admin.adapter'
import type { ListingService } from '#server/modules/listing/listing.service'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { AccountService } from '#server/modules/account/account.service'
import { AppError } from '#shared/constants/error-codes'

function sessionFixture() {
  const account: AccountRow = {
    id: randomUUID(),
    email: 'reader@example.test',
    nickname: '讀者',
    averageRating: null,
    role: 'MEMBER',
    isEmailVerified: false,
    isActive: true,
    deletedAt: null,
    registeredAt: '2026-12-12T00:00:00.000Z',
  }
  const event = { context: {} } as H3Event
  const input = { email: ' Reader@Example.Test ', password: randomUUID() }
  let hasSession = false
  const auth = {
    createAuthUser: vi.fn(),
    deleteAuthUser: vi.fn(),
    signInWithPassword: vi.fn<AuthAdminAdapter['signInWithPassword']>(async () => {
      hasSession = true
      return account.id
    }),
    signOut: vi.fn<AuthAdminAdapter['signOut']>(async () => {
      hasSession = false
    }),
  }
  const repo = {
    createUserWithToken: vi.fn(),
    findById: vi.fn<AccountRepository['findById']>().mockResolvedValue(account),
  }
  const countListingsBySeller = vi.fn<ListingService['countListingsBySeller']>().mockResolvedValue(3)
  const service = new AccountService({
    auth,
    repo,
    listingService: { countListingsBySeller },
    appBaseUrl: 'https://books.example.test',
    clock: { nowUtc: vi.fn(), addHours: vi.fn() },
    emailGateway: { sendVerificationEmail: vi.fn() },
  })
  return { event, account, input, auth, repo, service, countListingsBySeller, hasSession: () => hasSession }
}

describe('[FR-002][UT-ACC-07] 登入失敗一致', () => {
  it.each(['未知信箱', '密碼錯誤'])('[FR-002][UT-ACC-07] %s 回相同的 401，沒有建立 Session', async (reason) => {
    const f = sessionFixture()
    f.auth.signInWithPassword.mockRejectedValueOnce(new AppError('UNAUTHORIZED', reason))
    await expect(f.service.login(f.event, f.input)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Email 或密碼不正確',
    })
    expect(f.repo.findById).not.toHaveBeenCalled()
    expect(f.hasSession()).toBe(false)
  })

  it('[FR-002][UT-ACC-07] Auth 成功但沒有帳號列時，清除 Session 並回相同的 401', async () => {
    const f = sessionFixture()
    f.repo.findById.mockResolvedValueOnce(null)
    await expect(f.service.login(f.event, f.input)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Email 或密碼不正確',
    })
    expect(f.auth.signOut).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.countListingsBySeller).not.toHaveBeenCalled()
    expect(f.hasSession()).toBe(false)
  })

  it('[FR-002][UT-ACC-07] 輸入不合法時回 400，不呼叫 Auth', async () => {
    const f = sessionFixture()
    await expect(f.service.login(f.event, { email: 'invalid', password: '' }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 })
    expect(f.auth.signInWithPassword).not.toHaveBeenCalled()
  })
})

describe('[FR-002][FR-003][NFR-005][UT-ACC-08] 登入後的 Session', () => {
  it('[FR-002][FR-003][UT-ACC-08] 正規化信箱，未驗證帳號保留 Session 並取得本人檔案', async () => {
    const f = sessionFixture()
    await expect(f.service.login(f.event, f.input)).resolves.toStrictEqual({
      id: f.account.id,
      email: f.account.email,
      nickname: f.account.nickname,
      averageRating: null,
      registeredAt: f.account.registeredAt,
      role: 'MEMBER',
      isEmailVerified: false,
      listingCount: 3,
    })
    expect(f.auth.signInWithPassword).toHaveBeenCalledOnce()
    const [event, email, password] = f.auth.signInWithPassword.mock.calls[0]!
    expect(event).toBe(f.event)
    expect(email).toBe(f.account.email)
    expect(password === f.input.password).toBe(true)
    expect(f.repo.findById).toHaveBeenCalledExactlyOnceWith(f.event, f.account.id)
    expect(f.countListingsBySeller).toHaveBeenCalledExactlyOnceWith({
      userId: f.account.id,
      email: f.account.email,
      role: 'MEMBER',
      isEmailVerified: false,
      isActive: true,
    }, f.account.id)
    expect(f.auth.signOut).not.toHaveBeenCalled()
    expect(f.hasSession()).toBe(true)
  })

  it('[FR-002][NFR-005][UT-ACC-08] 停用帳號清除 Session 後回 403', async () => {
    const f = sessionFixture()
    f.repo.findById.mockResolvedValueOnce({ ...f.account, isActive: false })
    await expect(f.service.login(f.event, f.input)).rejects.toMatchObject({
      code: 'ACCOUNT_SUSPENDED',
      httpStatus: 403,
    })
    expect(f.auth.signOut).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.countListingsBySeller).not.toHaveBeenCalled()
    expect(f.hasSession()).toBe(false)
  })

  it('[FR-002][NFR-005][UT-ACC-08] 帳號查詢失敗時清除 Session，只回傳通用錯誤', async () => {
    const f = sessionFixture()
    f.repo.findById.mockRejectedValueOnce(new Error('private database message'))
    const login = f.service.login(f.event, f.input)
    await expect(login).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    await expect(login).rejects.not.toThrow('private database message')
    expect(f.auth.signOut).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.countListingsBySeller).not.toHaveBeenCalled()
    expect(f.hasSession()).toBe(false)
  })

  it('[FR-002][INT-ACC-03] 登出交由 Auth 清除同一請求的 Session', async () => {
    const f = sessionFixture()
    await f.auth.signInWithPassword(f.event, f.account.email, f.input.password)
    await expect(f.service.logout(f.event)).resolves.toBeUndefined()
    expect(f.auth.signOut).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.hasSession()).toBe(false)
  })
})
