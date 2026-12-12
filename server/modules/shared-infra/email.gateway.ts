import { createTransport } from 'nodemailer'
import { Resend } from 'resend'
import { AppError } from '#shared/constants/error-codes'
import { formatTaipeiDateTime } from '#shared/utils/date'

export interface VerificationEmailPayload {
  toEmail: string
  nickname: string
  verificationUrl: string
  expiresAtIso: string
}

export interface EmailGateway {
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>
}

export interface EmailConfig {
  emailProvider: string
  emailFrom: string
  resendApiKey: string
  smtpUrl: string
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function verificationMessage(from: string, payload: VerificationEmailPayload) {
  const { nickname, toEmail, verificationUrl, expiresAtIso } = payload
  const url = new URL(verificationUrl)
  if (!['http:', 'https:'].includes(url.protocol)) throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
  const expires = formatTaipeiDateTime(expiresAtIso)
  const instruction = `請在台灣時間 ${expires} 前完成信箱驗證。`
  return {
    from,
    to: toEmail,
    subject: '二手書交易平台｜驗證註冊信箱',
    text: `${nickname}，你好！\n\n${instruction}\n${verificationUrl}`,
    html: `<p>${escapeHtml(nickname)}，你好！</p><p>${instruction}</p><p><a href="${escapeHtml(verificationUrl)}">驗證信箱</a></p>`,
  }
}

// Provider errors can contain credentials or recipient addresses. Only expose delivery status.
async function deliver(send: () => Promise<boolean>): Promise<void> {
  const sent = await send().catch(() => false)
  if (!sent) throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
}

export class ResendEmailAdapter implements EmailGateway {
  private client?: Resend

  constructor(private readonly from: string, private readonly apiKey: string) {}

  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void> {
    return deliver(async () => {
      if (!this.from.trim() || !this.apiKey.trim()) return false
      this.client ??= new Resend(this.apiKey)
      const { data, error } = await this.client.emails.send(verificationMessage(this.from, payload))
      return !error && !!data?.id
    })
  }
}

export class NodemailerEmailAdapter implements EmailGateway {
  private transport?: ReturnType<typeof createTransport>

  constructor(private readonly from: string, private readonly smtpUrl: string) {}

  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void> {
    return deliver(async () => {
      if (!this.from.trim() || !this.smtpUrl.trim()) return false
      this.transport ??= createTransport(this.smtpUrl)
      const result = await this.transport.sendMail(verificationMessage(this.from, payload))
      return !!result.accepted?.length && !result.rejected?.length
    })
  }
}

export function createEmailGateway(config: EmailConfig): EmailGateway {
  switch (config.emailProvider) {
    case 'resend': return new ResendEmailAdapter(config.emailFrom, config.resendApiKey)
    case 'nodemailer': return new NodemailerEmailAdapter(config.emailFrom, config.smtpUrl)
    default:
      // Invalid mail configuration should only affect requests that attempt delivery.
      return {
        async sendVerificationEmail() {
          throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
        },
      }
  }
}
