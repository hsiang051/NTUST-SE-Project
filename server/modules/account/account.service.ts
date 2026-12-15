import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'
import type { AdminUserDetail, AdminUserSummary, Page, PageQuery } from '#shared/types/admin'
import type { z } from 'zod'
import type { AdminDependencies } from '../admin/admin.contracts'
import type { AccountAdminRepository, AccountRepository, AccountRow, VerificationMailTarget } from './account.repository'
import type { ListingService } from '../listing/listing.service'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { EmailGateway } from '../shared-infra/email.gateway'
import type { AuthAdminAdapter } from './auth-admin.adapter'
import { createHash, randomBytes } from 'node:crypto'
import { ACCOUNT_VERIFICATION_MESSAGES } from '#shared/constants/account'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import { ChangePasswordSchema, DeleteAccountSchema, LoginSchema, RegisterSchema, UpdateProfileSchema, VerifyEmailSchema } from '#shared/schemas/account.schema'
import { retryDeletedAccountAuth } from './account-auth-cleanup'
import { AccountPolicy } from './account.policy'
import { SupabaseAccountRepository } from './account.repository'
import { createListingCountService } from '../listing/listing.repository'
import { getInfra } from '../shared-infra/container'

function assertActiveAdmin(actor: AuthContext) {
  if (!actor.isActive) throw new AppError('ACCOUNT_SUSPENDED')
  if (actor.role !== 'ADMIN') throw new AppError('FORBIDDEN')
}

type LoginInput = z.input<typeof LoginSchema>
type RegistrationAuth = Pick<AuthAdminAdapter, 'createAuthUser' | 'deleteAuthUser'>
type RegisterInput = z.input<typeof RegisterSchema>

export interface RegistrationDependencies {
  auth: RegistrationAuth
  repo: Pick<AccountRepository, 'createUserWithToken'>
  appBaseUrl: string
  clock: Pick<DeadlineClock, 'nowUtc' | 'addHours'>
  emailGateway: EmailGateway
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
  return new AppError('VALIDATION_ERROR', message)
}

// Only forward the public conflict messages defined by Account SDS §4.3.
const verificationConflicts = new Set<string>([
  ACCOUNT_VERIFICATION_MESSAGES.invalidLink,
  ACCOUNT_VERIFICATION_MESSAGES.alreadyVerified,
  ACCOUNT_VERIFICATION_MESSAGES.resendCooldown,
])

function verificationError(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && 'httpStatus' in error) {
    if (error.code === ERROR_CODES.CONFLICT && error.httpStatus === 409
      && 'message' in error && typeof error.message === 'string' && verificationConflicts.has(error.message)) {
      return new AppError(error.code, error.message)
    }
    if (error.code === ERROR_CODES.ACCOUNT_SUSPENDED && error.httpStatus === 403) {
      return new AppError(error.code, '此帳號已被停用')
    }
  }
  return new AppError('INTERNAL_ERROR', '驗證服務暫時無法使用')
}

function registrationError(error?: unknown) {
  // Both adapters translate a duplicate email to the same domain code.
  if (error && typeof error === 'object' && 'code' in error && error.code === ERROR_CODES.CONFLICT) {
    return new AppError('CONFLICT', '此 Email 已被註冊')
  }
  return new AppError('INTERNAL_ERROR', '註冊失敗，請稍後再試')
}

type AccountDependencies = {
  repo?: Partial<AccountRepository & AccountAdminRepository>
  auth?: Partial<AuthAdminAdapter>
  listingService?: Pick<ListingService, 'countListingsBySeller'>
  event?: H3Event
  appBaseUrl?: string
  clock?: RegistrationDependencies['clock']
  emailGateway?: EmailGateway
}

type LoginDependencies = {
  repo: Pick<AccountRepository, 'findById'>
  auth: Pick<AuthAdminAdapter, 'signInWithPassword' | 'signOut'>
  listingService?: AccountDependencies['listingService']
}

type AccountDeletionDependencies = {
  repo: Pick<AccountRepository, 'deleteAccountDataRpc'>
  auth: Pick<AuthAdminAdapter, 'verifyCurrentPassword' | 'deleteAuthUser' | 'signOut'>
}

type AuthCleanupDependencies = {
  repo: Pick<AccountRepository, 'isAccountDataDeleted'>
  auth: Pick<AuthAdminAdapter, 'deleteAuthUser'>
}

export class AccountService<Deps extends AccountDependencies> {
  constructor(private readonly deps: Deps) {}

  async login(this: AccountService<LoginDependencies>, event: H3Event, input: LoginInput): Promise<UserProfileDto> {
    const parsed = LoginSchema.safeParse(input)
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]!.message)

    const { auth, repo } = this.deps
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

    // The request-scoped Auth session authorizes profile queries. Revoke it if those checks fail.
    try {
      const account = await repo.findById(event, userId)
      if (!account || account.deletedAt !== null) throw invalidCredentials()
      if (!account.isActive) throw new AppError('ACCOUNT_SUSPENDED', '此帳號已被停用，無法登入')

      const actor: AuthContext = {
        userId,
        email: account.email,
        role: account.role,
        isEmailVerified: account.isEmailVerified,
        isActive: account.isActive,
      }
      return await this.privateProfile(account, actor)
    }
    catch (error) {
      await this.logout(event)
      if (error instanceof AppError && (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_SUSPENDED')) throw error
      throw new AppError('INTERNAL_ERROR')
    }
  }

  async logout(this: AccountService<{ auth: Pick<AuthAdminAdapter, 'signOut'> }>, event: H3Event): Promise<void> {
    try {
      await this.deps.auth.signOut(event)
    }
    catch {
      throw new AppError('INTERNAL_ERROR')
    }
  }

  async getPublicProfile(
    this: AccountService<{ repo: Pick<AccountRepository, 'findPublicById'> }>,
    event: H3Event,
    userId: string,
  ): Promise<PublicUserProfileDto> {
    const profile = await this.deps.repo.findPublicById(event, userId)
    if (!profile) throw new AppError('NOT_FOUND', '查無此使用者')
    return AccountPolicy.toPublicProfileDto(profile)
  }

  async getMyProfile(this: AccountService<{ repo: Pick<AccountRepository, 'findById'>, listingService?: AccountDependencies['listingService'] }>, event: H3Event, actor: AuthContext): Promise<UserProfileDto> {
    const account = await this.deps.repo.findById(event, actor.userId)
    if (!account || account.deletedAt !== null) throw new AppError('UNAUTHORIZED')
    if (!account.isActive) throw new AppError('ACCOUNT_SUSPENDED')
    return this.privateProfile(account, actor)
  }

  async updateNickname(
    this: AccountService<{ repo: Pick<AccountRepository, 'updateNickname'>, listingService?: AccountDependencies['listingService'] }>,
    actor: AuthContext,
    input: z.input<typeof UpdateProfileSchema>,
  ): Promise<UserProfileDto> {
    const parsed = UpdateProfileSchema.safeParse(input)
    if (!parsed.success) throw validationError(parsed.error.issues[0]!.message)
    const listingCount = await this.listingCount(actor)
    const profile = await this.deps.repo.updateNickname(actor.userId, parsed.data.nickname)
    return AccountPolicy.toPrivateProfileDto(profile, listingCount)
  }

  async changePassword(
    this: AccountService<{ auth: Pick<AuthAdminAdapter, 'verifyCurrentPassword' | 'updatePassword'> }>,
    actor: AuthContext,
    input: z.input<typeof ChangePasswordSchema>,
  ): Promise<{ updated: true }> {
    const parsed = ChangePasswordSchema.safeParse(input)
    if (!parsed.success) throw validationError(parsed.error.issues[0]!.message)
    const { currentPassword, newPassword } = parsed.data
    if (!await this.deps.auth.verifyCurrentPassword(actor.email, currentPassword)) {
      throw new AppError('UNAUTHORIZED', 'Email 或密碼不正確')
    }
    await this.deps.auth.updatePassword(actor.userId, newPassword)
    return { updated: true }
  }

  async requestAccountDeletion(
    this: AccountService<AccountDeletionDependencies>,
    event: H3Event,
    actor: AuthContext,
    input: unknown,
  ): Promise<{ deleted: true }> {
    const result = DeleteAccountSchema.safeParse(input)
    if (!result.success) throw validationError(result.error.issues[0]!.message)

    const { auth, repo } = this.deps
    if (!await auth.verifyCurrentPassword(actor.email, result.data.currentPassword)) {
      throw new AppError('UNAUTHORIZED', 'Email 或密碼不正確')
    }

    await repo.deleteAccountDataRpc(actor.userId)

    try {
      await auth.deleteAuthUser(actor.userId)
    }
    catch {
      console.error('[account] Auth cleanup required', { requestId: event.context.requestId, userId: actor.userId })
      throw new AppError('INTERNAL_ERROR')
    }

    await this.logout(event)
    return { deleted: true }
  }

  async retryAuthCleanup(this: AccountService<AuthCleanupDependencies>, userId: string): Promise<void> {
    const { repo, auth } = this.deps
    await retryDeletedAccountAuth(userId, repo, auth)
  }

  async listUsersForAdmin(
    this: AccountService<{ repo: Pick<AccountAdminRepository, 'listUsersForAdmin'>, event: H3Event }>,
    actor: AuthContext,
    page: PageQuery,
  ): Promise<Page<AdminUserSummary>> {
    assertActiveAdmin(actor)
    return this.deps.repo.listUsersForAdmin(this.deps.event, page)
  }

  async getUserForAdmin(
    this: AccountService<{ repo: Pick<AccountAdminRepository, 'findUserForAdmin'>, listingService: Pick<ListingService, 'countListingsBySeller'>, event: H3Event }>,
    actor: AuthContext,
    userId: string,
  ): Promise<AdminUserDetail> {
    assertActiveAdmin(actor)
    const row = await this.deps.repo.findUserForAdmin(this.deps.event, userId)
    if (!row) throw new AppError('NOT_FOUND', '查無此使用者')
    const listingCount = await this.deps.listingService.countListingsBySeller(actor, userId)
    return {
      id: row.id,
      nickname: row.nickname,
      role: row.role,
      isActive: row.isActive,
      registeredAt: row.registeredAt,
      deletedAt: row.deletedAt,
      email: row.deletedAt === null ? row.email : null,
      isEmailVerified: row.isEmailVerified,
      averageRating: row.averageRating,
      listingCount,
    }
  }

  async setUserActiveStatus(
    this: AccountService<{ repo: Pick<AccountAdminRepository, 'setUserActiveStatusRpc'>, listingService?: Pick<ListingService, 'countListingsBySeller'> }>,
    operatorId: string,
    targetUserId: string,
    isActive: boolean,
  ): Promise<UserProfileDto> {
    const row = await this.deps.repo.setUserActiveStatusRpc(operatorId, targetUserId, isActive)
    if (!row.email) throw new AppError('INTERNAL_ERROR')
    const listingCount = this.deps.listingService
      ? await this.deps.listingService.countListingsBySeller(
          { userId: operatorId, email: '', role: 'ADMIN', isEmailVerified: true, isActive: true },
          targetUserId,
        )
      : 0
    return AccountPolicy.toPrivateProfileDto({ ...row, email: row.email }, listingCount)
  }

  async grantAdmin(
    this: AccountService<{ repo: Pick<AccountAdminRepository, 'grantAdminRpc'> }>,
    actor: AuthContext,
    userId: string,
  ): Promise<void> {
    assertActiveAdmin(actor)
    await this.deps.repo.grantAdminRpc(actor.userId, userId)
  }

  private async privateProfile(account: AccountRow, actor: AuthContext): Promise<UserProfileDto> {
    return AccountPolicy.toPrivateProfileDto(account, await this.listingCount(actor))
  }

  private async listingCount(actor: AuthContext): Promise<number> {
    const { listingService } = this.deps
    if (!listingService) throw new AppError('INTERNAL_ERROR')
    return listingService.countListingsBySeller(actor, actor.userId)
  }

  async verifyEmail(this: AccountService<{ repo: Pick<AccountRepository, 'consumeVerificationTokenRpc'> }>, rawToken: string): Promise<{ verified: true }> {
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

  async resendVerification(this: AccountService<{ repo: Pick<AccountRepository, 'rotateVerificationTokenRpc'>, appBaseUrl: string, emailGateway: EmailGateway }>, actor: Pick<AuthContext, 'userId'>): Promise<{ sent: true }> {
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
      throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE', ACCOUNT_VERIFICATION_MESSAGES.deliveryUnavailable)
    }
  }

  async register(this: AccountService<RegistrationDependencies>, input: RegisterInput): Promise<UserProfileDto> {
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

  private async createAccount(this: AccountService<RegistrationDependencies>, { email, password, nickname }: z.output<typeof RegisterSchema>) {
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

export async function createAccountAdminServiceForEvent(event: H3Event): Promise<AdminDependencies['account']> {
  const { clients } = await getInfra(event)
  const repo = new SupabaseAccountRepository(clients)
  const listingService = createListingCountService(event, clients)
  const service = new AccountService({ repo, listingService, event })
  return {
    listUsersForAdmin: (actor, page) => service.listUsersForAdmin(actor, page),
    getUserForAdmin: (actor, id) => service.getUserForAdmin(actor, id),
    setUserActiveStatus: (operatorId, targetUserId, isActive) => service.setUserActiveStatus(operatorId, targetUserId, isActive),
    grantAdmin: (actor, id) => service.grantAdmin(actor, id),
  }
}
