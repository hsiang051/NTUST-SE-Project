/**
 * [FR-001][UT-ACC-01] 暱稱以 Unicode 碼點計算修剪後的長度。
 * [FR-001][UT-ACC-02] 密碼的長度上下限在 Schema 與 Policy 應一致。
 */
import { describe, expect, it } from 'vitest'
import { AccountPolicy } from '#server/modules/account/account.policy'
import { NicknameSchema, PasswordSchema } from '#shared/schemas/account.schema'

describe('[FR-001][UT-ACC-01] 含非 BMP 字元的暱稱', () => {
  it('[FR-001][UT-ACC-01] 去除空白後，49 個中文字和📚 共 50 字', () => {
    const nickname = '甲'.repeat(49) + '📚'
    const input = `  ${nickname}  `
    expect(NicknameSchema.parse(input)).toBe(nickname)
    expect(AccountPolicy.validateNickname(input)).toBe(nickname)
  })

  it('[FR-001][UT-ACC-01] 50 個中文字再加 📚 超過上限', () => {
    const input = '甲'.repeat(50) + '📚'
    expect(NicknameSchema.safeParse(input).success).toBe(false)
    expect(() => AccountPolicy.validateNickname(input))
      .toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
  })
})

describe('[FR-001][UT-ACC-02] 含非 BMP 字元的密碼', () => {
  it.each([
    [7, false],
    [8, true],
    [128, true],
    [129, false],
  ] as const)('[FR-001][UT-ACC-02] 含 📚 且有英數的 %i 字密碼，預期通過為 %s', (length, valid) => {
    const input = 'a'.repeat(length - 2) + '1📚'
    expect(PasswordSchema.safeParse(input).success).toBe(valid)
    expect(AccountPolicy.validatePasswordStrength(input)).toBe(valid)
  })
})
