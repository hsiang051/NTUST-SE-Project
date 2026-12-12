/**
 * [FR-004][NFR-005][UT-ACC-09] 公開與私人的查詢及欄位隔離。
 * [FR-004][NFR-005][UT-ACC-10] 只允許登入者更新自己的暱稱。
 * [FR-004][NFR-004][UT-ACC-11] 重新驗證目前密碼後才能更新。
 * [FR-002][UT-ACC-07] 已刪除帳號沿用統一的登入失敗回應。
 */
import type { H3Event } from 'h3'
import type { AccountRepository, AccountRow } from '#server/modules/account/account.repository'
import type { AuthAdminAdapter } from '#server/modules/account/auth-admin.adapter'
import type { ListingService } from '#server/modules/listing/listing.service'
import type { AuthContext } from '#shared/types/auth'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { AccountService } from '#server/modules/account/account.service'

function fixture() {
  const actor: AuthContext = {
    userId: randomUUID(),
    email: 'reader@example.test',
    role: 'MEMBER',
    isEmailVerified: true,
    isActive: true,
  }
  const account: AccountRow = {
    id: actor.userId,
    email: actor.email,
    nickname: '讀者',
    role: actor.role,
    isEmailVerified: actor.isEmailVerified,
    isActive: actor.isActive,
    deletedAt: null,
    averageRating: null,
    registeredAt: '2026-12-12T00:00:00.000Z',
  }
  const event = { context: {} } as H3Event
  const auth = {
    createAuthUser: vi.fn(),
    deleteAuthUser: vi.fn(),
    signInWithPassword: vi.fn<AuthAdminAdapter['signInWithPassword']>().mockResolvedValue(actor.userId),
    signOut: vi.fn<AuthAdminAdapter['signOut']>().mockResolvedValue(undefined),
    verifyCurrentPassword: vi.fn<AuthAdminAdapter['verifyCurrentPassword']>().mockResolvedValue(true),
    updatePassword: vi.fn<AuthAdminAdapter['updatePassword']>().mockResolvedValue(undefined),
  }
  const repo = {
    createUserWithToken: vi.fn(),
    findById: vi.fn<AccountRepository['findById']>().mockResolvedValue(account),
    // A wider object exercises the public projection even if private fields are present.
    findPublicById: vi.fn<AccountRepository['findPublicById']>().mockResolvedValue(account),
    updateNickname: vi.fn<AccountRepository['updateNickname']>(async (_, nickname) => ({ ...account, nickname })),
  }
  const countListingsBySeller = vi.fn<ListingService['countListingsBySeller']>().mockResolvedValue(3)
  const listingService = { countListingsBySeller }
  const service = new AccountService({
    auth,
    repo,
    listingService,
    appBaseUrl: 'https://books.example.test',
    clock: { nowUtc: vi.fn(), addHours: vi.fn() },
    emailGateway: { sendVerificationEmail: vi.fn() },
  })
  const profile = {
    id: actor.userId,
    nickname: account.nickname,
    averageRating: account.averageRating,
    email: actor.email,
    role: actor.role,
    isEmailVerified: actor.isEmailVerified,
    registeredAt: account.registeredAt,
    listingCount: 3,
  }
  return { event, actor, account, profile, auth, repo, service, countListingsBySeller }
}

describe('[FR-004][NFR-005][UT-ACC-09] 個人檔案查詢', () => {
  it('[FR-004][NFR-005][UT-ACC-09] 公開查詢只回三個欄位，保留去識別化的歷史顯示', async () => {
    const f = fixture()
    const nickname = '已刪除使用者'
    f.repo.findPublicById.mockResolvedValueOnce({ ...f.account, nickname, averageRating: 4.8 })
    await expect(f.service.getPublicProfile(f.event, f.actor.userId))
      .resolves.toStrictEqual({ id: f.actor.userId, nickname, averageRating: 4.8 })
    expect(f.repo.findPublicById).toHaveBeenCalledExactlyOnceWith(f.event, f.actor.userId)
    expect(f.repo.findById).not.toHaveBeenCalled()
    expect(f.countListingsBySeller).not.toHaveBeenCalled()
  })

  it('[FR-004][UT-ACC-09] 公開資料不存在時回 404', async () => {
    const f = fixture()
    f.repo.findPublicById.mockResolvedValueOnce(null)
    await expect(f.service.getPublicProfile(f.event, f.actor.userId))
      .rejects.toMatchObject({ code: 'NOT_FOUND', httpStatus: 404 })
  })

  it('[FR-004][NFR-005][UT-ACC-09] 私人查詢只用登入者 ID，並回傳實際刊登數與空評價', async () => {
    const f = fixture()
    await expect(f.service.getMyProfile(f.event, f.actor)).resolves.toStrictEqual(f.profile)
    expect(f.repo.findById).toHaveBeenCalledExactlyOnceWith(f.event, f.actor.userId)
    expect(f.countListingsBySeller).toHaveBeenCalledExactlyOnceWith(f.actor, f.actor.userId)
  })
})

describe('[FR-004][NFR-005][UT-ACC-10] 修改暱稱', () => {
  it('[FR-004][UT-ACC-10] 只更新登入者的暱稱並回傳新檔案', async () => {
    const f = fixture()
    await expect(f.service.updateNickname(f.actor, { nickname: '  新暱稱  ' }))
      .resolves.toStrictEqual({ ...f.profile, nickname: '新暱稱' })
    expect(f.repo.updateNickname).toHaveBeenCalledExactlyOnceWith(f.actor.userId, '新暱稱')
    expect(f.countListingsBySeller).toHaveBeenCalledExactlyOnceWith(f.actor, f.actor.userId)
  })

  it.each(['email', 'role', 'userId'])('[FR-004][NFR-005][UT-ACC-10] 多帶 %s 時回 400，未更新資料', async (key) => {
    const f = fixture()
    const body = { nickname: '新暱稱', [key]: 'unexpected' }
    await expect(f.service.updateNickname(f.actor, body))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 })
    expect(f.repo.updateNickname).not.toHaveBeenCalled()
    expect(f.countListingsBySeller).not.toHaveBeenCalled()
  })
})

describe('[FR-004][NFR-004][UT-ACC-11] 修改密碼', () => {
  it('[FR-004][NFR-004][UT-ACC-11] 舊密碼不符時回 401，未更新', async () => {
    const f = fixture()
    f.auth.verifyCurrentPassword.mockResolvedValueOnce(false)
    const currentPassword = randomUUID()
    await expect(f.service.changePassword(f.actor, { currentPassword, newPassword: randomUUID() + 'a1' }))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED', httpStatus: 401 })
    const [email, checked] = f.auth.verifyCurrentPassword.mock.calls[0]!
    expect(email).toBe(f.actor.email)
    expect(checked === currentPassword).toBe(true)
    expect(f.auth.updatePassword).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-004][UT-ACC-11] 取得舊密碼驗證結果後，只為本人更新一次', async () => {
    const f = fixture()
    const steps: string[] = []
    f.auth.verifyCurrentPassword.mockImplementationOnce(async () => {
      await Promise.resolve()
      steps.push('verified')
      return true
    })
    f.auth.updatePassword.mockImplementationOnce(async () => { steps.push('updated') })
    const newPassword = randomUUID() + 'a1'
    await expect(f.service.changePassword(f.actor, { currentPassword: randomUUID(), newPassword }))
      .resolves.toStrictEqual({ updated: true })
    expect(steps).toEqual(['verified', 'updated'])
    expect(f.auth.updatePassword).toHaveBeenCalledOnce()
    const [userId, saved] = f.auth.updatePassword.mock.calls[0]!
    expect(userId).toBe(f.actor.userId)
    expect(saved === newPassword).toBe(true)
    expect(f.auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-004][UT-ACC-11] 新密碼不合規時回 400，未呼叫 Auth', async () => {
    const f = fixture()
    await expect(f.service.changePassword(f.actor, { currentPassword: randomUUID(), newPassword: 'xxxx' }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 })
    expect(f.auth.verifyCurrentPassword).not.toHaveBeenCalled()
    expect(f.auth.updatePassword).not.toHaveBeenCalled()
  })
})

it('[FR-002][UT-ACC-07] 已刪帳但 Auth 尚未清除時，登出並回統一 401', async () => {
  const f = fixture()
  f.repo.findById.mockResolvedValueOnce({ ...f.account, isActive: false, deletedAt: '2026-12-12T01:00:00.000Z' })
  await expect(f.service.login(f.event, { email: f.actor.email, password: randomUUID() }))
    .rejects.toMatchObject({ code: 'UNAUTHORIZED', httpStatus: 401, message: 'Email 或密碼不正確' })
  expect(f.auth.signOut).toHaveBeenCalledExactlyOnceWith(f.event)
  expect(f.countListingsBySeller).not.toHaveBeenCalled()
})
