/**
 * [FR-001][FR-003][UT-ACC-03] 新會員註冊、驗證信與重複信箱。
 * [FR-001][FR-003][UT-ACC-04] 寫入失敗後只撤銷這次新建的 Auth 身分。
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { AccountService, type RegistrationDependencies } from '#server/modules/account/account.service'

function registration() {
  const now = '2026-12-31T23:30:00.000Z'
  const input = {
    email: ' Reader@Example.Test ',
    nickname: '  讀者  ',
    password: randomBytes(12).toString('hex') + 'a1',
  }
  const profile = {
    id: randomUUID(),
    email: 'reader@example.test',
    nickname: '讀者',
    role: 'MEMBER' as const,
    averageRating: null,
    registeredAt: now,
    isEmailVerified: false,
  }
  const steps: string[] = []
  const createAuthUser = vi.fn<RegistrationDependencies['auth']['createAuthUser']>(async () => {
    steps.push('auth')
    return profile.id
  })
  const deleteAuthUser = vi.fn<RegistrationDependencies['auth']['deleteAuthUser']>().mockResolvedValue(undefined)
  const createUserWithToken = vi.fn<RegistrationDependencies['repo']['createUserWithToken']>(async () => {
    await Promise.resolve()
    steps.push('commit')
    return profile
  })
  const sendVerificationEmail = vi.fn<RegistrationDependencies['emailGateway']['sendVerificationEmail']>(async () => {
    steps.push('mail')
  })
  const service = new AccountService({
    appBaseUrl: 'https://books.example.test/',
    auth: { createAuthUser, deleteAuthUser },
    repo: { createUserWithToken },
    emailGateway: { sendVerificationEmail },
    clock: {
      nowUtc: () => new Date(now),
      addHours: (base, hours) => new Date(base.getTime() + hours * 3600000),
    },
  })
  return { service, input, profile, steps, createAuthUser, deleteAuthUser, createUserWithToken, sendVerificationEmail }
}

describe('[FR-001][FR-003][UT-ACC-03] 註冊與首次寄信', () => {
  it('[FR-001][FR-003][UT-ACC-03] 正規化後建立身分，等資料提交才寄一封信，回傳未驗證檔案', async () => {
    const r = registration()
    const result = await r.service.register(r.input)
    expect(r.steps).toEqual(['auth', 'commit', 'mail'])
    const [email, password] = r.createAuthUser.mock.calls[0]!
    expect(email).toBe(r.profile.email)
    expect(password === r.input.password).toBe(true)
    expect(result).toStrictEqual({ ...r.profile, listingCount: 0 })
    expect(r.deleteAuthUser).not.toHaveBeenCalled()
  })

  it('[FR-001][FR-003][UT-ACC-03] 連結含 32 bytes 的隨機值，資料庫只收 SHA-256 摘要，效期為 24 小時', async () => {
    const r = registration()
    await r.service.register(r.input)
    const [mail] = r.sendVerificationEmail.mock.calls[0]!
    const link = new URL(mail.verificationUrl)
    const raw = link.searchParams.get('token') ?? ''
    expect(link.origin + link.pathname).toBe('https://books.example.test/auth/verify')
    expect([...link.searchParams.keys()]).toEqual(['token'])
    expect(/^[a-f0-9]{64}$/.test(raw)).toBe(true)
    const expiresAtIso = '2027-01-01T23:30:00.000Z'
    expect(mail).toStrictEqual({
      toEmail: r.profile.email,
      nickname: r.profile.nickname,
      verificationUrl: mail.verificationUrl,
      expiresAtIso,
    })
    const [record] = r.createUserWithToken.mock.calls[0]!
    expect(Object.keys(record).sort()).toEqual(['authUserId', 'email', 'expiresAtIso', 'nickname', 'tokenHash'])
    expect(record.authUserId).toBe(r.profile.id)
    expect(record.email).toBe(r.profile.email)
    expect(record.nickname).toBe(r.profile.nickname)
    expect(record.expiresAtIso).toBe(expiresAtIso)
    expect(record.tokenHash === createHash('sha256').update(raw).digest('hex')).toBe(true)
    const other = registration()
    await other.service.register(other.input)
    expect(other.createUserWithToken.mock.calls[0]![0].tokenHash !== record.tokenHash).toBe(true)
  })

  it('[FR-001][UT-ACC-03] 拒絕錯誤輸入，未建立身分或寄信', async () => {
    const r = registration()
    await expect(r.service.register({ ...r.input, nickname: '  ' }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 })
    expect(r.steps).toEqual([])
    expect(r.deleteAuthUser).not.toHaveBeenCalled()
  })

  it('[FR-001][FR-003][UT-ACC-03] 同信箱不同大小寫重送時 Auth 拒絕，保留第一筆且不重寄', async () => {
    const r = registration()
    await r.service.register(r.input)
    r.createAuthUser.mockRejectedValueOnce({ code: 'CONFLICT' })
    await expect(r.service.register({ ...r.input, email: 'READER@example.test' }))
      .rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 })
    expect(r.createAuthUser.mock.calls.map(([email]) => email)).toEqual([r.profile.email, r.profile.email])
    expect(r.createUserWithToken).toHaveBeenCalledTimes(1)
    expect(r.sendVerificationEmail).toHaveBeenCalledTimes(1)
    expect(r.deleteAuthUser).not.toHaveBeenCalled()
  })

  it('[FR-001][FR-003][UT-ACC-03] 寫入時才發生信箱衝突，撤銷新身分，回傳 409 且不寄信', async () => {
    const r = registration()
    r.createUserWithToken.mockRejectedValueOnce({ code: 'CONFLICT' })
    await expect(r.service.register(r.input)).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 })
    expect(r.deleteAuthUser.mock.calls).toEqual([[r.profile.id]])
    expect(r.sendVerificationEmail).not.toHaveBeenCalled()
  })

  it('[FR-001][FR-003][UT-ACC-03] 初次寄信失敗仍保留已提交的未驗證帳號', async () => {
    const r = registration()
    r.sendVerificationEmail.mockRejectedValueOnce(new Error('mail unavailable'))
    await expect(r.service.register(r.input)).resolves.toStrictEqual({ ...r.profile, listingCount: 0 })
    expect(r.sendVerificationEmail).toHaveBeenCalledTimes(1)
    expect(r.deleteAuthUser).not.toHaveBeenCalled()
  })
})

describe('[FR-001][FR-003][UT-ACC-04] 註冊失敗補償', () => {
  it('[FR-001][FR-003][UT-ACC-04] 資料寫入失敗時只刪除一次新身分，不寄信並回傳 500', async () => {
    const r = registration()
    r.createUserWithToken.mockRejectedValueOnce(new Error('database unavailable'))
    await expect(r.service.register(r.input)).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    expect(r.createUserWithToken).toHaveBeenCalledTimes(1)
    expect(r.deleteAuthUser.mock.calls).toEqual([[r.profile.id]])
    expect(r.sendVerificationEmail).not.toHaveBeenCalled()
  })

  it('[FR-001][FR-003][UT-ACC-04] 補償也失敗時維持通用錯誤，不回傳底層例外', async () => {
    const r = registration()
    r.createUserWithToken.mockRejectedValueOnce(new Error('database unavailable'))
    r.deleteAuthUser.mockRejectedValueOnce(new Error('auth unavailable'))
    const result = r.service.register(r.input)
    await expect(result).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    await expect(result).rejects.not.toThrow(/database unavailable|auth unavailable/)
    expect(r.deleteAuthUser.mock.calls).toEqual([[r.profile.id]])
    expect(r.sendVerificationEmail).not.toHaveBeenCalled()
  })
})
