/** [FR-004][NFR-005][UT-ACC-10] Only the nickname may be updated. */
import { describe, expect, it } from 'vitest'
import { UpdateProfileSchema } from '#shared/schemas/account.schema'

describe('[FR-004][NFR-005][UT-ACC-10] 個人檔案更新白名單', () => {
  it('[FR-004][UT-ACC-10] 接受僅含暱稱的表單並修剪空白', () => {
    expect(UpdateProfileSchema.parse({ nickname: '  讀者乙  ' }))
      .toStrictEqual({ nickname: '讀者乙' })
  })

  it.each([
    ['email', 'other@example.com'],
    ['role', 'ADMIN'],
  ])('[FR-004][NFR-005][UT-ACC-10] 夾帶 %s 時拒絕整份更新', (key, value) => {
    const result = UpdateProfileSchema.safeParse({ nickname: '讀者乙', [key]: value })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        code: 'unrecognized_keys',
        keys: [key],
      }))
    }
  })
})
