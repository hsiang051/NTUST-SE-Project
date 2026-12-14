/**
 * [FR-001][UT-ACC-02] New credentials are bounded by their UTF-8 byte length.
 * [FR-004][NFR-004][UT-ACC-11] The new-password limit does not change credential verification.
 */
import type { AuthContext } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { AccountPolicy } from '#server/modules/account/account.policy'
import { AccountService } from '#server/modules/account/account.service'
import { ChangePasswordSchema, LoginSchema, RegisterSchema } from '#shared/schemas/account.schema'

const actor: AuthContext = {
  userId: '00000000-0000-4000-8000-000000000047',
  email: 'reader@example.test',
  role: 'MEMBER',
  isEmailVerified: true,
  isActive: true,
}

const ascii72 = () => 'a'.repeat(71) + '1'
const unicode72 = () => 'a1' + '書'.repeat(22) + '📚'

describe('[FR-001][UT-ACC-02] 新密碼的 UTF-8 上限', () => {
  it.each([
    ['ASCII', ascii72],
    ['多位元組', unicode72],
  ] as const)('[FR-001][UT-ACC-02] %s 的 72 bytes 密碼可註冊', (_, generate) => {
    const password = generate()
    expect(Buffer.byteLength(password, 'utf8')).toBe(72)
    expect(RegisterSchema.safeParse({ email: actor.email, nickname: '讀者', password }).success).toBe(true)
    expect(AccountPolicy.validatePasswordStrength(password)).toBe(true)
  })

  it.each([
    ['ASCII', ascii72],
    ['多位元組', unicode72],
  ] as const)('[FR-001][UT-ACC-02] %s 的 73 bytes 密碼在註冊和 Policy 都被拒絕', (_, generate) => {
    const password = generate() + 'b'
    expect(Buffer.byteLength(password, 'utf8')).toBe(73)
    const result = RegisterSchema.safeParse({ email: actor.email, nickname: '讀者', password })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ['password'],
        message: '密碼長度不可超過 72 個 UTF-8 位元組',
      }))
    }
    expect(AccountPolicy.validatePasswordStrength(password)).toBe(false)
  })
})

describe('[FR-004][NFR-004][UT-ACC-11] 新舊密碼分別驗證', () => {
  it('[FR-004][NFR-004][UT-ACC-11] 新密碼超過 72 bytes 回 400，不呼叫 Auth', async () => {
    const verifyCurrentPassword = vi.fn().mockResolvedValue(true)
    const updatePassword = vi.fn()
    const account = new AccountService({ auth: { verifyCurrentPassword, updatePassword } })
    const currentPassword = ascii72()
    const newPassword = unicode72() + 'b'
    await expect(account.changePassword(actor, { currentPassword, newPassword })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      httpStatus: 400,
      message: '密碼長度不可超過 72 個 UTF-8 位元組',
    })
    expect(verifyCurrentPassword).not.toHaveBeenCalled()
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('[FR-004][NFR-004][UT-ACC-11] 72 bytes 的新密碼可送出，舊密碼交由 Auth 判定', () => {
    const currentPassword = ascii72() + 'b'
    expect(ChangePasswordSchema.safeParse({ currentPassword, newPassword: unicode72() }).success).toBe(true)
  })

  it('[FR-002][UT-ACC-07] 登入密碼維持交由 Auth 驗證', () => {
    expect(LoginSchema.safeParse({ email: actor.email, password: ascii72() + 'b' }).success).toBe(true)
  })
})
