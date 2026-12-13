/**
 * [FR-001][NFR-008][UT-ACC-01] Registration fields and normalization.
 * [FR-001][UT-ACC-02] Password length and character classes.
 * [FR-004][NFR-005][UT-ACC-09] Public and private profile projections.
 */
import { describe, expect, it } from 'vitest'
import { AccountPolicy } from '#server/modules/account/account.policy'
import { PasswordSchema, RegisterSchema } from '#shared/schemas/account.schema'

function mixedPassword(length: number) {
  return 'a'.repeat(length - 1) + '1'
}

function registration() {
  return {
    email: '  User@Example.COM ',
    nickname: '  讀者甲  ',
    password: mixedPassword(8),
  }
}

describe('[FR-001][NFR-008][UT-ACC-01] 註冊信箱與暱稱', () => {
  it('[FR-001][UT-ACC-01] 正規化信箱並修剪暱稱', () => {
    const input = registration()
    expect(AccountPolicy.normalizeEmail(input.email)).toBe('user@example.com')
    expect(AccountPolicy.validateNickname(input.nickname)).toBe('讀者甲')
  })

  it('[FR-001][UT-ACC-01] 拒絕純空白暱稱', () => {
    expect(() => AccountPolicy.validateNickname('  \t '))
      .toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
  })

  it('[FR-001][NFR-008][UT-ACC-01] 僅用三個必要欄位即可註冊，輸出正規化資料', () => {
    const input = registration()
    const parsed = RegisterSchema.parse(input)
    expect(parsed.email).toBe('user@example.com')
    expect(parsed.nickname).toBe('讀者甲')
    expect(parsed.password === input.password).toBe(true)
    expect(Object.keys(parsed).sort()).toEqual(['email', 'nickname', 'password'])
  })

  it('[FR-001][UT-ACC-01] 去除前後空白後允許 50 字暱稱', () => {
    const nickname = '甲'.repeat(50)
    const input = { ...registration(), nickname: ' ' + nickname + ' ' }
    expect(RegisterSchema.parse(input).nickname).toBe(nickname)
    expect(AccountPolicy.validateNickname(input.nickname)).toBe(nickname)
  })

  it.each([
    ['email', 'invalid'],
    ['nickname', '   '],
    ['nickname', '甲'.repeat(51)],
  ])('[FR-001][UT-ACC-01] 非法 %s 回報對應欄位（%#）', (field, value) => {
    const result = RegisterSchema.safeParse({ ...registration(), [field]: value })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.map(issue => issue.path)).toEqual([[field]])
    }
  })

  it.each(['email', 'nickname', 'password'] as const)(
    '[FR-001][NFR-008][UT-ACC-01] 省略 %s 時標出缺少的欄位',
    (field) => {
      const input = Object.fromEntries(Object.entries(registration()).filter(([key]) => key !== field))
      const result = RegisterSchema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues.map(issue => issue.path)).toEqual([[field]])
      }
    },
  )
})

describe('[FR-001][UT-ACC-02] 密碼強度', () => {
  it.each([8, 72])('[FR-001][UT-ACC-02] 接受 %i 字的英數組合', (length) => {
    const password = mixedPassword(length)
    expect(PasswordSchema.safeParse(password).success).toBe(true)
    expect(RegisterSchema.safeParse({ ...registration(), password }).success).toBe(true)
    expect(AccountPolicy.validatePasswordStrength(password)).toBe(true)
  })

  it.each([
    ['過短', () => mixedPassword(7), '密碼長度至少須為 8 個字元'],
    ['過長', () => mixedPassword(73), '密碼長度不可超過 72 個 UTF-8 位元組'],
    ['純英文字母', () => 'A'.repeat(8), '密碼須包含至少一個數字'],
    ['純數字', () => '1'.repeat(8), '密碼須包含至少一個英文字母'],
  ] as const)('[FR-001][UT-ACC-02] 拒絕%s並指出密碼欄的原因', (_, generate, message) => {
    const password = generate()
    expect(PasswordSchema.safeParse(password).success).toBe(false)
    const result = RegisterSchema.safeParse({ ...registration(), password })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ['password'],
        message,
      }))
    }
    expect(AccountPolicy.validatePasswordStrength(password)).toBe(false)
  })
})

describe('[FR-004][NFR-005][UT-ACC-09] 個人檔案欄位隔離', () => {
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    nickname: '讀者甲',
    email: 'reader@example.com',
    role: 'MEMBER' as const,
    isEmailVerified: true,
    registeredAt: '2026-12-01T00:00:00.000Z',
    isActive: true,
    deletedAt: null,
  }

  it.each([4.8, null])('[FR-004][NFR-005][UT-ACC-09] 公開資料只含三個欄位，評價為 %s', (averageRating) => {
    const row = { ...user, averageRating }
    expect(AccountPolicy.toPublicProfileDto(row)).toStrictEqual({
      id: user.id,
      nickname: user.nickname,
      averageRating,
    })
  })

  it.each([4.8, null])('[FR-004][NFR-005][UT-ACC-09] 本人資料含刊登數及私人欄位，評價為 %s', (averageRating) => {
    const row = { ...user, averageRating }
    expect(AccountPolicy.toPrivateProfileDto(row, 3)).toStrictEqual({
      id: user.id,
      nickname: user.nickname,
      averageRating,
      email: user.email,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      registeredAt: user.registeredAt,
      listingCount: 3,
    })
  })
})
