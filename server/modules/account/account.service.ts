import type { UserProfileDto } from '#shared/types/account'
import type { z } from 'zod'
import type { AccountRepository } from './account.repository'
import type { AuthAdminAdapter } from './auth-admin.adapter'
import { createHash, randomBytes } from 'node:crypto'
import { ERROR_CODES } from '#shared/constants/error-codes'
import { RegisterSchema } from '#shared/schemas/account.schema'
import { AccountPolicy } from './account.policy'

type RegisterInput = z.input<typeof RegisterSchema>

export interface RegistrationDependencies {
  auth: AuthAdminAdapter
  repo: Pick<AccountRepository, 'createUserWithToken'>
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

function registrationError(error?: unknown) {
  // Both adapters translate a duplicate email to the same domain code.
  if (error && typeof error === 'object' && 'code' in error && error.code === ERROR_CODES.CONFLICT) {
    return Object.assign(new Error('此 Email 已被註冊'), { code: ERROR_CODES.CONFLICT, httpStatus: 409 })
  }
  return Object.assign(new Error('註冊失敗，請稍後再試'), { code: ERROR_CODES.INTERNAL_ERROR, httpStatus: 500 })
}

export class AccountService<Repo extends RegistrationDependencies['repo'] = AccountRepository> {
  constructor(private readonly deps: RegistrationDependencies & { repo: Repo }) {}

  async verifyEmail(this: AccountService, _rawToken: string): Promise<{ verified: true }> {
    throw new Error('AccountService.verifyEmail pending implementation')
  }

  async resendVerification(this: AccountService, _actor: { userId: string }): Promise<{ sent: true }> {
    throw new Error('AccountService.resendVerification pending implementation')
  }

  async register(input: RegisterInput): Promise<UserProfileDto> {
    const result = RegisterSchema.safeParse(input)
    if (!result.success) {
      throw Object.assign(new Error(result.error.issues[0]!.message), {
        code: ERROR_CODES.VALIDATION_ERROR,
        httpStatus: 400,
      })
    }

    const { profile, verificationUrl, expiresAtIso } = await this.createAccount(result.data)

    // The account is committed. A failed first email can be retried via resend.
    try {
      await this.deps.emailGateway.sendVerificationEmail({
        toEmail: profile.email,
        nickname: profile.nickname,
        verificationUrl,
        expiresAtIso,
      })
    }
    catch {
      console.warn('[account] Initial verification email delivery failed')
    }

    return AccountPolicy.toPrivateProfileDto(profile, 0)
  }

  private async createAccount({ email, password, nickname }: z.output<typeof RegisterSchema>) {
    const { auth, repo, clock, appBaseUrl } = this.deps
    let authUserId: string | undefined
    try {
      const link = new URL('/auth/verify', appBaseUrl)
      authUserId = await auth.createAuthUser(email, password)
      const rawToken = randomBytes(32).toString('hex')
      const tokenHash = createHash('sha256').update(rawToken).digest('hex')
      const expiresAtIso = clock.addHours(clock.nowUtc(), 24).toISOString()
      link.searchParams.set('token', rawToken)
      const verificationUrl = link.toString()

      const profile = await repo.createUserWithToken({
        authUserId,
        email,
        nickname,
        tokenHash,
        expiresAtIso,
      })
      return { profile, verificationUrl, expiresAtIso }
    }
    catch (error) {
      // Only compensate an identity created by this attempt, never an existing user.
      if (authUserId !== undefined) {
        try {
          await auth.deleteAuthUser(authUserId)
        }
        catch {
          console.error('[account] Registration rollback failed')
          throw registrationError()
        }
      }
      throw registrationError(error)
    }
  }
}
