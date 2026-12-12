import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'
import type { z } from 'zod'
import type { AccountRepository, VerificationMailTarget } from './account.repository'
import type { ListingService } from '../listing/listing.service'
import type { AuthAdminAdapter } from './auth-admin.adapter'
import { createHash, randomBytes } from 'node:crypto'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import { LoginSchema, RegisterSchema, VerifyEmailSchema } from '#shared/schemas/account.schema'
import { AccountPolicy } from './account.policy'

type LoginInput = z.input<typeof LoginSchema>
type RegistrationAuth = Pick<AuthAdminAdapter, 'createAuthUser' | 'deleteAuthUser'>
type SessionAuth = RegistrationAuth & Pick<AuthAdminAdapter, 'signInWithPassword' | 'signOut'>
type PasswordAuth = RegistrationAuth & Pick<AuthAdminAdapter, 'verifyCurrentPassword' | 'updatePassword'>
type SessionRepository = Pick<AccountRepository, 'createUserWithToken' | 'findById'>

type RegisterInput = z.input<typeof RegisterSchema>

export interface RegistrationDependencies {
  auth: RegistrationAuth
  repo: Pick<AccountRepository, 'createUserWithToken'>
  appBaseUrl: string
  // Account only needs this subset of the Shared Infra SDS §4.2 contracts.
  clock: {
    nowUtc(): Date
    addHours(base: Date, hours: number): Date
  }
  emailGateway: {
    sendVerificationEmail(payload: VerificationMailTarget & { verificationUrl: string }): Promise<void>
  }
}

function verificationDigest(rawToken: string) {
  return createHash('sha256').update(rawToken).digest('hex')
}

function newVerificationLink(appBaseUrl: string) {
  const link = new URL('/auth/verify', appBaseUrl)
  const rawToken = randomBytes(32).toString('hex')
  link.searchParams.set('token', rawToken)
  return { verificationUrl: link.toString(), tokenHash: verificationDigest(rawToken) }
}

function validationError(message: string) {
  return Object.assign(new Error(message), { code: ERROR_CODES.VALIDATION_ERROR, httpStatus: 400 })
}

// Only forward the public conflict messages defined by Account SDS §4.3.
const verificationConflicts = new Set([
  '驗證連結無效或已過期，請重新寄送驗證信',
  '此帳號已完成 Email 驗證',
  '請於 60 秒後再重新寄送驗證信',
])

function verificationError(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && 'httpStatus' in error) {
    if (error.code === ERROR_CODES.CONFLICT && error.httpStatus === 409
      && 'message' in error && typeof error.message === 'string' && verificationConflicts.has(error.message)) {
      return Object.assign(new Error(error.message), { code: error.code, httpStatus: 409 })
    }
    if (error.code === ERROR_CODES.ACCOUNT_SUSPENDED && error.httpStatus === 403) {
      return Object.assign(new Error('此帳號已被停用'), { code: error.code, httpStatus: 403 })
    }
  }
  return Object.assign(new Error('驗證服務暫時無法使用'), { code: ERROR_CODES.INTERNAL_ERROR, httpStatus: 500 })
}

function registrationError(error?: unknown) {
  // Both adapters translate a duplicate email to the same domain code.
  if (error && typeof error === 'object' && 'code' in error && error.code === ERROR_CODES.CONFLICT) {
    return Object.assign(new Error('此 Email 已被註冊'), { code: ERROR_CODES.CONFLICT, httpStatus: 409 })
  }
  return Object.assign(new Error('註冊失敗，請稍後再試'), { code: ERROR_CODES.INTERNAL_ERROR, httpStatus: 500 })
}

// Require the corresponding repository and Auth methods only on the flows that use them.
export class AccountService<
  Repo extends RegistrationDependencies['repo'] = AccountRepository,
  Auth extends RegistrationAuth = RegistrationAuth,
> {
  constructor(private readonly deps: RegistrationDependencies & {
    repo: Repo
    auth: Auth
    listingService?: Pick<ListingService, 'countListingsBySeller'>
  }) {}

  async login(this: AccountService<SessionRepository, SessionAuth>, event: H3Event, input: LoginInput): Promise<UserProfileDto> {
    const parsed = LoginSchema.safeParse(input)
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]!.message)

    const { auth, repo, listingService } = this.deps
    const invalidCredentials = () => new AppError('UNAUTHORIZED', 'Email 或密碼不正確')
    const { email, password } = parsed.data

    let userId: string
    try {
      userId = await auth.signInWithPassword(event, email, password)
    }
    catch (error) {
      if (error instanceof AppError && error.code === 'UNAUTHORIZED') throw invalidCredentials()
      throw new AppError('INTERNAL_ERROR')
    }

    // Auth has set the session. Fail closed if the account or its private profile cannot be loaded.
    try {
      const account = await repo.findById(event, userId)
      if (!account || account.deletedAt !== null) throw invalidCredentials()
      if (!account.isActive) throw new AppError('ACCOUNT_SUSPENDED', '此帳號已被停用，無法登入')
      if (!listingService) throw new AppError('INTERNAL_ERROR')

      const actor: AuthContext = {
        userId,
        email: account.email,
        role: account.role,
        isEmailVerified: account.isEmailVerified,
        isActive: account.isActive,
      }
      const listingCount = await listingService.countListingsBySeller(actor, userId)
      return AccountPolicy.toPrivateProfileDto(account, listingCount)
    }
    catch (error) {
      await this.logout(event)
      if (error instanceof AppError && (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_SUSPENDED')) throw error
      throw new AppError('INTERNAL_ERROR')
    }
  }

  async logout(this: AccountService<RegistrationDependencies['repo'], SessionAuth>, event: H3Event): Promise<void> {
    try {
      await this.deps.auth.signOut(event)
    }
    catch {
      throw new AppError('INTERNAL_ERROR')
    }
  }

  async getPublicProfile(
    this: AccountService<Pick<AccountRepository, 'createUserWithToken' | 'findPublicById'>>,
    _event: H3Event,
    _userId: string,
  ): Promise<PublicUserProfileDto> {
    throw new Error('AccountService.getPublicProfile pending implementation')
  }

  async getMyProfile(this: AccountService<SessionRepository>, _event: H3Event, _actor: AuthContext): Promise<UserProfileDto> {
    throw new Error('AccountService.getMyProfile pending implementation')
  }

  async updateNickname(
    this: AccountService<Pick<AccountRepository, 'createUserWithToken' | 'updateNickname'>>,
    _actor: AuthContext,
    _input: { nickname: string },
  ): Promise<UserProfileDto> {
    throw new Error('AccountService.updateNickname pending implementation')
  }

  async changePassword(
    this: AccountService<RegistrationDependencies['repo'], PasswordAuth>,
    _actor: AuthContext,
    _input: { currentPassword: string, newPassword: string },
  ): Promise<{ updated: true }> {
    throw new Error('AccountService.changePassword pending implementation')
  }

  async verifyEmail(this: AccountService<Pick<AccountRepository, 'createUserWithToken' | 'consumeVerificationTokenRpc'>>, rawToken: string): Promise<{ verified: true }> {
    const result = VerifyEmailSchema.safeParse({ token: rawToken })
    if (!result.success) {
      throw validationError(result.error.issues[0]!.message)
    }

    try {
      await this.deps.repo.consumeVerificationTokenRpc(verificationDigest(result.data.token))
      return { verified: true }
    }
    catch (error) {
      throw verificationError(error)
    }
  }

  async resendVerification(this: AccountService<Pick<AccountRepository, 'createUserWithToken' | 'rotateVerificationTokenRpc'>>, actor: { userId: string }): Promise<{ sent: true }> {
    const { repo, emailGateway, appBaseUrl } = this.deps
    let target: VerificationMailTarget
    let verificationUrl: string
    try {
      const link = newVerificationLink(appBaseUrl)
      verificationUrl = link.verificationUrl
      target = await repo.rotateVerificationTokenRpc(actor.userId, link.tokenHash)
    }
    catch (error) {
      throw verificationError(error)
    }

    // The RPC owns the cooldown and expiry. Delivery failure must not undo the rotation.
    try {
      await emailGateway.sendVerificationEmail({
        toEmail: target.toEmail,
        nickname: target.nickname,
        expiresAtIso: target.expiresAtIso,
        verificationUrl,
      })
      return { sent: true }
    }
    catch {
      throw Object.assign(new Error('寄信服務暫時無法使用，請稍後再試'), {
        code: ERROR_CODES.EXTERNAL_SERVICE_UNAVAILABLE,
        httpStatus: 503,
      })
    }
  }

  async register(input: RegisterInput): Promise<UserProfileDto> {
    const result = RegisterSchema.safeParse(input)
    if (!result.success) {
      throw validationError(result.error.issues[0]!.message)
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
      const { verificationUrl, tokenHash } = newVerificationLink(appBaseUrl)
      authUserId = await auth.createAuthUser(email, password)
      const expiresAtIso = clock.addHours(clock.nowUtc(), 24).toISOString()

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
