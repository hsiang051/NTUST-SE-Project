import type { UserProfileDto } from '#shared/types/account'
import type { RegisterSchema } from '#shared/schemas/account.schema'
import type { z } from 'zod'
import type { AccountRepository } from './account.repository'
import type { AuthAdminAdapter } from './auth-admin.adapter'

type RegisterInput = z.input<typeof RegisterSchema>

export interface RegistrationDependencies {
  auth: AuthAdminAdapter
  repo: AccountRepository
  appBaseUrl: string
  // Account only needs this subset of the Shared Infra SDS §4.2 contracts.
  clock: {
    nowUtc(): Date
    addHours(base: Date, hours: number): Date
  }
  emailGateway: {
    sendVerificationEmail(payload: {
      toEmail: string
      nickname: string
      verificationUrl: string
      expiresAtIso: string
    }): Promise<void>
  }
}

export class AccountService {
  constructor(private readonly deps: RegistrationDependencies) {}

  async register(_input: RegisterInput): Promise<UserProfileDto> {
    throw new Error('AccountService.register pending implementation')
  }
}
