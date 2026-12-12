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

export class ResendEmailAdapter implements EmailGateway {
  constructor(private readonly from: string, private readonly apiKey: string) {}

  async sendVerificationEmail(_payload: VerificationEmailPayload): Promise<void> {
    throw new Error('Not implemented: ResendEmailAdapter.sendVerificationEmail')
  }
}

export class NodemailerEmailAdapter implements EmailGateway {
  constructor(private readonly from: string, private readonly smtpUrl: string) {}

  async sendVerificationEmail(_payload: VerificationEmailPayload): Promise<void> {
    throw new Error('Not implemented: NodemailerEmailAdapter.sendVerificationEmail')
  }
}

export function createEmailGateway(_config: EmailConfig): EmailGateway {
  throw new Error('Not implemented: createEmailGateway')
}
