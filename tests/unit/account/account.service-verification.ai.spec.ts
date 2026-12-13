/**
 * [FR-003][UT-ACC-05] 驗證連結只能消費一次。
 * [FR-003][UT-ACC-06] 重寄必須等待換發提交，郵件失敗不撤銷換發。
 */
import type { AccountRepository } from '#server/modules/account/account.repository'
import type { RegistrationDependencies } from '#server/modules/account/account.service'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { AccountService } from '#server/modules/account/account.service'

function digest(raw: string) {
  return createHash('sha256').update(raw).digest('hex')
}

// The repository maps RPC rejections to domain errors (SDS §6.3).
const invalid = { code: 'CONFLICT', httpStatus: 409, message: '驗證連結無效或已過期，請重新寄送驗證信' }
const cooldown = { code: 'CONFLICT', httpStatus: 409, message: '請於 60 秒後再重新寄送驗證信' }
const verified = { code: 'CONFLICT', httpStatus: 409, message: '此帳號已完成 Email 驗證' }
const suspended = { code: 'ACCOUNT_SUSPENDED', httpStatus: 403 }

function setup() {
  const actor = { userId: randomUUID(), email: 'stale@example.test' }
  const target = {
    toEmail: 'current@example.test',
    nickname: '新暱稱',
    expiresAtIso: '2027-01-02T00:00:17.000Z',
  }
  const consume = vi.fn<AccountRepository['consumeVerificationTokenRpc']>()
  const rotate = vi.fn<AccountRepository['rotateVerificationTokenRpc']>()
  const send = vi.fn<RegistrationDependencies['emailGateway']['sendVerificationEmail']>()
    .mockResolvedValue(undefined)
  const service = new AccountService({
    appBaseUrl: 'https://books.example.test/',
    auth: { createAuthUser: vi.fn(), deleteAuthUser: vi.fn() },
    repo: { createUserWithToken: vi.fn(), consumeVerificationTokenRpc: consume, rotateVerificationTokenRpc: rotate },
    emailGateway: { sendVerificationEmail: send },
    clock: { nowUtc: vi.fn(), addHours: vi.fn() },
  })
  return { actor, target, consume, rotate, send, service }
}

describe('[FR-003][UT-ACC-05] 單次驗證', () => {
  it('[FR-003][UT-ACC-05] 僅傳 SHA-256 摘要，首次成功，重用同一連結回 409', async () => {
    const { actor, consume, service } = setup()
    const raw = randomBytes(32).toString('hex')
    consume.mockResolvedValueOnce(actor.userId).mockRejectedValueOnce(invalid)
    await expect(service.verifyEmail(raw)).resolves.toStrictEqual({ verified: true })
    await expect(service.verifyEmail(raw)).rejects.toMatchObject(invalid)
    expect(consume).toHaveBeenCalledTimes(2)
    expect(consume.mock.calls.every(args => args.length === 1 && args[0] === digest(raw))).toBe(true)
  })

  it('[FR-003][UT-ACC-05] 未知和過期的連結回傳相同 409，不洩漏驗證狀態', async () => {
    const { consume, service } = setup()
    const unknown = randomBytes(32).toString('hex')
    const expired = randomBytes(32).toString('hex')
    consume.mockRejectedValue(invalid)
    await expect(service.verifyEmail(unknown)).rejects.toMatchObject(invalid)
    await expect(service.verifyEmail(expired)).rejects.toMatchObject(invalid)
    expect(consume.mock.calls[0]?.[0] === digest(unknown)).toBe(true)
    expect(consume.mock.calls[1]?.[0] === digest(expired)).toBe(true)
  })

  it.each([
    ['長度不足', () => randomBytes(31).toString('hex')],
    ['非十六進位', () => 'z'.repeat(64)],
  ] as const)('[FR-003][UT-ACC-05] %s 回 400，不呼叫消費 RPC', async (_, generate) => {
    const { consume, service } = setup()
    await expect(service.verifyEmail(generate())).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 })
    expect(consume).not.toHaveBeenCalled()
  })

  it('[FR-003][UT-ACC-05] 消費失敗時不把底層錯誤當成驗證成功或連結失效', async () => {
    const { consume, service } = setup()
    consume.mockRejectedValueOnce(new Error('database unavailable'))
    const result = service.verifyEmail(randomBytes(32).toString('hex'))
    await expect(result).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    await expect(result).rejects.not.toThrow('database unavailable')
  })
})

describe('[FR-003][UT-ACC-06] 重寄驗證信', () => {
  it('[FR-003][UT-ACC-06] 並行重寄只有一次提交，按 RPC 回傳的收件人及期限寄一封新信', async () => {
    const { actor, target, rotate, send, service } = setup()
    const steps: string[] = []
    rotate.mockImplementationOnce(async () => {
      await Promise.resolve()
      steps.push('commit')
      return target
    }).mockRejectedValueOnce(cooldown)
    send.mockImplementation(async () => { steps.push('send') })

    const results = await Promise.allSettled([service.resendVerification(actor), service.resendVerification(actor)])
    expect(results).toMatchObject([
      { status: 'fulfilled', value: { sent: true } },
      { status: 'rejected', reason: cooldown },
    ])
    expect(steps).toEqual(['commit', 'send'])
    expect(rotate).toHaveBeenCalledTimes(2)
    expect(rotate.mock.calls.every(args => args.length === 2 && args[0] === actor.userId)).toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
    const [mail] = send.mock.calls[0]!
    const link = new URL(mail.verificationUrl)
    const raw = link.searchParams.get('token') ?? ''
    expect(link.origin + link.pathname).toBe('https://books.example.test/auth/verify')
    expect([...link.searchParams.keys()]).toEqual(['token'])
    expect(/^[a-f0-9]{64}$/.test(raw)).toBe(true)
    expect(rotate.mock.calls[0]![1] === digest(raw)).toBe(true)
    expect(rotate.mock.calls[1]![1] !== digest(raw)).toBe(true)
    expect(mail).toStrictEqual({ ...target, verificationUrl: mail.verificationUrl })
  })

  it.each([
    ['已驗證', verified],
    ['已停用', suspended],
  ] as const)('[FR-003][UT-ACC-06] %s 的帳號被拒後不寄信', async (_, reason) => {
    const { actor, rotate, send, service } = setup()
    rotate.mockRejectedValueOnce(reason)
    await expect(service.resendVerification(actor)).rejects.toMatchObject(reason)
    expect(rotate).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
  })

  it('[FR-003][UT-ACC-06] 寄信失敗回 503，不再換發或消費，立即重試受原冷卻限制', async () => {
    const { actor, target, rotate, consume, send, service } = setup()
    rotate.mockResolvedValueOnce(target).mockRejectedValueOnce(cooldown)
    send.mockRejectedValueOnce(new Error('mail unavailable'))
    await expect(service.resendVerification(actor)).rejects.toMatchObject({
      code: 'EXTERNAL_SERVICE_UNAVAILABLE',
      httpStatus: 503,
      message: '寄信服務暫時無法使用，請稍後再試',
    })
    expect(rotate).toHaveBeenCalledTimes(1)
    await expect(service.resendVerification(actor)).rejects.toMatchObject(cooldown)
    expect(rotate).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenCalledTimes(1)
    expect(consume).not.toHaveBeenCalled()
  })

  it('[FR-003][UT-ACC-06] 換發失敗維持 500，不寄信也不誤報為郵件服務異常', async () => {
    const { actor, rotate, send, service } = setup()
    rotate.mockRejectedValueOnce(new Error('database unavailable'))
    await expect(service.resendVerification(actor)).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    expect(send).not.toHaveBeenCalled()
  })
})
