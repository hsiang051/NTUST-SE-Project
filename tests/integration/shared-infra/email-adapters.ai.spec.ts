/**
 * [FR-003][INT-INF-05] Offline verification email contract for Resend and SMTP.
 * The account transaction, real inbox, token rotation and resend cooldown require the later full integration.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createEmailGateway,
  NodemailerEmailAdapter,
  ResendEmailAdapter,
} from '~~/server/modules/shared-infra/email.gateway'

const { resend, smtp, createTransport } = vi.hoisted(() => {
  const smtp = vi.fn()
  return { resend: vi.fn(), smtp, createTransport: vi.fn(() => ({ sendMail: smtp })) }
})

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: resend }
  },
}))
vi.mock('nodemailer', () => ({ createTransport }))

const config = {
  emailProvider: 'resend',
  emailFrom: 'sender@example.test',
  resendApiKey: 'offline-marker',
  smtpUrl: 'smtp://mail.example.test:2525',
}
const payload = {
  toEmail: 'reader@example.test',
  nickname: '<b>讀者</b> & "書友"',
  verificationUrl: 'https://books.example.test/auth/verify?token=fixture&source=test',
  expiresAtIso: '2026-12-07T16:00:00.000Z',
}
const unavailable = {
  httpStatus: 503,
  code: 'EXTERNAL_SERVICE_UNAVAILABLE',
  message: expect.not.stringContaining('PRIVATE_MARKER'),
}

beforeEach(() => {
  vi.clearAllMocks()
  resend.mockResolvedValue({ data: { id: 'synthetic-delivery' }, error: null })
  smtp.mockResolvedValue({ accepted: [payload.toEmail], rejected: [] })
})

describe('[FR-003][INT-INF-05] Verification email delivery (offline subset)', () => {
  it.each(['resend', 'nodemailer'])('[FR-003][INT-INF-05] uses only %s and sends an escaped link with the Taipei expiry', async (emailProvider) => {
    const gateway = createEmailGateway({ ...config, emailProvider })
    await gateway.sendVerificationEmail(payload)
    const delivery = emailProvider === 'resend' ? resend : smtp
    expect(delivery).toHaveBeenCalledOnce()
    expect(emailProvider === 'resend' ? smtp : resend).not.toHaveBeenCalled()
    if (emailProvider === 'nodemailer') expect(createTransport).toHaveBeenCalledWith(config.smtpUrl)
    const message = delivery.mock.calls[0]![0]
    expect(message).toMatchObject({ from: config.emailFrom, to: payload.toEmail, subject: expect.stringContaining('驗證') })
    expect(message.html).toContain('&lt;b&gt;讀者&lt;/b&gt; &amp; &quot;書友&quot;')
    expect(message.html).not.toContain(payload.nickname)
    expect(message.html).toContain('href="https://books.example.test/auth/verify?token=fixture&amp;source=test"')
    expect(message.html).toContain('2026/12/08 00:00:00')
    expect(message.text).toContain(payload.verificationUrl)
    expect(message.text).toContain('2026/12/08 00:00:00')
  })

  it('[FR-003][INT-INF-05] converts an explicit Resend failure to 503 without retrying via SMTP', async () => {
    resend.mockResolvedValue({ data: null, error: { message: 'PRIVATE_MARKER' } })
    const gateway = new ResendEmailAdapter(config.emailFrom, config.resendApiKey)
    await expect(gateway.sendVerificationEmail(payload)).rejects.toMatchObject(unavailable)
    expect(resend).toHaveBeenCalledOnce()
    expect(smtp).not.toHaveBeenCalled()
  })

  it('[FR-003][INT-INF-05] treats an SMTP recipient rejection as a failed verification delivery', async () => {
    smtp.mockResolvedValue({ accepted: [], rejected: [payload.toEmail] })
    const gateway = new NodemailerEmailAdapter(config.emailFrom, config.smtpUrl)
    await expect(gateway.sendVerificationEmail(payload)).rejects.toMatchObject(unavailable)
    expect(smtp).toHaveBeenCalledOnce()
  })

  it.each(['resend', 'nodemailer'])('[FR-003][INT-INF-05] masks a thrown %s provider error', async (emailProvider) => {
    const delivery = emailProvider === 'resend' ? resend : smtp
    delivery.mockRejectedValue(new Error('PRIVATE_MARKER'))
    const gateway = createEmailGateway({ ...config, emailProvider })
    await expect(gateway.sendVerificationEmail(payload)).rejects.toMatchObject(unavailable)
    expect(delivery).toHaveBeenCalledOnce()
  })

  it.each([
    { kind: 'sender', change: { emailFrom: '' } },
    { kind: 'Resend configuration', change: { resendApiKey: '' } },
    { kind: 'SMTP configuration', change: { emailProvider: 'nodemailer', smtpUrl: '' } },
    { kind: 'recognized provider', change: { emailProvider: 'unknown' } },
  ])('[FR-003][INT-INF-05] missing $kind fails at send time without blocking other services', async ({ change }) => {
    const gateway = createEmailGateway({ ...config, ...change })
    await expect(gateway.sendVerificationEmail(payload)).rejects.toMatchObject(unavailable)
    expect(resend).not.toHaveBeenCalled()
    expect(smtp).not.toHaveBeenCalled()
  })
})
