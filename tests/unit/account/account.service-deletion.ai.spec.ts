/**
 * [FR-024][UT-ACC-12] 刪帳先核對目前密碼。
 * [FR-024][UT-ACC-13] 未結交易不觸發 Auth 刪除。
 * [FR-024][NFR-008][UT-ACC-14] 去識別化提交先於 Auth 刪除及登出。
 * [FR-024][NFR-005][UT-ACC-15] 最後一位有效管理員不可刪帳。
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import { AppError } from '#shared/constants/error-codes'
import { AccountService } from '#server/modules/account/account.service'

function fixture() {
  const actor: AuthContext = {
    userId: randomUUID(),
    email: 'deleting-member@example.test',
    role: 'MEMBER',
    isEmailVerified: true,
    isActive: true,
  }
  const event = { context: {} } as H3Event
  const currentPassword = `Aa0${randomBytes(16).toString('hex')}`
  const auth = {
    verifyCurrentPassword: vi.fn<(email: string, password: string) => Promise<boolean>>().mockResolvedValue(true),
    deleteAuthUser: vi.fn<(userId: string) => Promise<void>>().mockResolvedValue(undefined),
    signOut: vi.fn<(event: H3Event) => Promise<void>>().mockResolvedValue(undefined),
  }
  const repo = {
    findById: vi.fn(),
    deleteAccountDataRpc: vi.fn<(userId: string) => Promise<void>>().mockResolvedValue(undefined),
  }
  const service = new AccountService({ auth, repo })

  function requestDeletion() {
    const run = Reflect.get(service, 'requestAccountDeletion') as ((
      event: H3Event, actor: AuthContext, input: { currentPassword: string },
    ) => Promise<{ deleted: true }>) | undefined
    expect(typeof run, 'AccountService 提供主動刪帳').toBe('function')
    return run!.call(service, event, actor, { currentPassword })
  }

  return { actor, event, auth, repo, requestDeletion, currentPassword }
}

describe('[FR-024][NFR-005][NFR-008][UT-ACC-12][UT-ACC-13][UT-ACC-14][UT-ACC-15] AccountService 主動刪帳', () => {
  it('[FR-024][UT-ACC-12] 目前密碼錯誤回 401，未呼叫去識別化、Auth 刪除或登出', async () => {
    const { auth, repo, actor, currentPassword, requestDeletion } = fixture()
    auth.verifyCurrentPassword.mockResolvedValueOnce(false)
    await expect(requestDeletion()).rejects.toMatchObject({ code: 'UNAUTHORIZED', httpStatus: 401 })
    expect(auth.verifyCurrentPassword.mock.calls.length).toBe(1)
    const [email, password] = auth.verifyCurrentPassword.mock.calls[0]!
    expect(email).toBe(actor.email)
    expect(password === currentPassword).toBe(true)
    expect(repo.deleteAccountDataRpc).not.toHaveBeenCalled()
    expect(auth.deleteAuthUser).not.toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it.each(['未結訂單', '未結爭議'])('[FR-024][UT-ACC-13] %s阻止刪帳並保留 Auth Session', async () => {
    const { auth, repo, actor, requestDeletion } = fixture()
    const message = '尚有未結束訂單或爭議，請處理完成後再申請刪除帳號'
    repo.deleteAccountDataRpc.mockRejectedValueOnce(new AppError('CONFLICT', message))
    await expect(requestDeletion()).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409, message })
    expect(repo.deleteAccountDataRpc).toHaveBeenCalledExactlyOnceWith(actor.userId)
    expect(auth.deleteAuthUser).not.toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('[FR-024][NFR-008][UT-ACC-14] 等待去識別化交易提交後才刪除憑證並登出', async () => {
    const { auth, repo, actor, event, requestDeletion } = fixture()
    const entered = Promise.withResolvers<undefined>()
    const committed = Promise.withResolvers<undefined>()
    repo.deleteAccountDataRpc.mockImplementationOnce(() => {
      entered.resolve(undefined)
      return committed.promise
    })
    const deletion = requestDeletion()
    await entered.promise
    try {
      expect(repo.deleteAccountDataRpc).toHaveBeenCalledExactlyOnceWith(actor.userId)
      expect(auth.deleteAuthUser).not.toHaveBeenCalled()
      expect(auth.signOut).not.toHaveBeenCalled()
    }
    finally {
      committed.resolve(undefined)
    }
    await expect(deletion).resolves.toEqual({ deleted: true })
    expect(auth.verifyCurrentPassword).toHaveBeenCalledBefore(repo.deleteAccountDataRpc)
    expect(auth.deleteAuthUser).toHaveBeenCalledExactlyOnceWith(actor.userId)
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith(event)
    expect(auth.deleteAuthUser).toHaveBeenCalledBefore(auth.signOut)
  })

  it('[FR-024][NFR-005][UT-ACC-15] 最後一位有效管理員回 409 且保留憑證', async () => {
    const { auth, repo, actor, requestDeletion } = fixture()
    actor.role = 'ADMIN'
    const message = '請先指定另一位有效管理員，再申請刪除帳號'
    repo.deleteAccountDataRpc.mockRejectedValueOnce(new AppError('CONFLICT', message))
    await expect(requestDeletion()).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409, message })
    expect(repo.deleteAccountDataRpc).toHaveBeenCalledExactlyOnceWith(actor.userId)
    expect(auth.deleteAuthUser).not.toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
  })
})
