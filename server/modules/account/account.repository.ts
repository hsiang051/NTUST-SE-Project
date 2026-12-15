import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'
import type { AdminUserSummary, Page, PageQuery } from '#shared/types/admin'
import type { Database, Tables } from '#shared/types/database.types'
import { ACCOUNT_VERIFICATION_MESSAGES } from '#shared/constants/account'
import { AppError } from '#shared/constants/error-codes'
import { isAccountDataDeleted } from './account-auth-cleanup'

export interface AccountRow extends Omit<UserProfileDto, 'listingCount'> {
  isActive: boolean
  deletedAt: string | null
}

export interface AdminAccountRow {
  id: string
  email: string | null
  nickname: string
  role: 'MEMBER' | 'ADMIN'
  registeredAt: string
  averageRating: number | null
  isEmailVerified: boolean
  isActive: boolean
  deletedAt: string | null
}

export interface AccountAdminRepository {
  listUsersForAdmin(event: H3Event, page: PageQuery): Promise<Page<AdminUserSummary>>
  findUserForAdmin(event: H3Event, userId: string): Promise<AdminAccountRow | null>
  setUserActiveStatusRpc(operatorId: string, targetUserId: string, isActive: boolean): Promise<AdminAccountRow>
  grantAdminRpc(operatorId: string, targetUserId: string): Promise<void>
}

export interface VerificationMailTarget {
  toEmail: string
  nickname: string
  expiresAtIso: string
}

export interface AccountRepository {
  /** Resolve after both records commit. Only the digest belongs in storage. */
  createUserWithToken(params: {
    authUserId: string
    email: string
    nickname: string
    tokenHash: string
    expiresAtIso: string
  }): Promise<Omit<UserProfileDto, 'listingCount'>>

  /** Read the requested profile under the request's user session. */
  findById(event: H3Event, userId: string): Promise<AccountRow | null>

  findPublicById(event: H3Event, userId: string): Promise<PublicUserProfileDto | null>
  updateNickname(userId: string, nickname: string): Promise<AccountRow>
  deleteAccountDataRpc(userId: string): Promise<void>
  isAccountDataDeleted(userId: string): Promise<boolean>

  /** Invalid, expired and previously consumed tokens all reject with CONFLICT. */
  consumeVerificationTokenRpc(tokenHash: string): Promise<string>

  /** Resolve only after committing the replacement and its cooldown. */
  rotateVerificationTokenRpc(userId: string, tokenHash: string): Promise<VerificationMailTarget>
}

const profileColumns = 'id, email, role, nickname, registered_at, average_rating, is_email_verified, is_active, deleted_at'

function toAccountRow(row: Omit<Tables<'users'>, 'updated_at'>): AccountRow {
  if (!row.email || (row.role !== 'MEMBER' && row.role !== 'ADMIN')) throw new AppError('INTERNAL_ERROR')
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    nickname: row.nickname,
    registeredAt: row.registered_at,
    averageRating: row.average_rating,
    isEmailVerified: row.is_email_verified,
    isActive: row.is_active,
    deletedAt: row.deleted_at,
  }
}

function toAdminAccountRow(row: Omit<Tables<'users'>, 'updated_at'>): AdminAccountRow {
  if (row.role !== 'MEMBER' && row.role !== 'ADMIN') throw new AppError('INTERNAL_ERROR')
  return {
    id: row.id,
    email: row.deleted_at === null ? row.email : null,
    role: row.role,
    nickname: row.nickname,
    registeredAt: row.registered_at,
    averageRating: row.average_rating === null ? null : Number(row.average_rating),
    isEmailVerified: row.is_email_verified,
    isActive: row.is_active,
    deletedAt: row.deleted_at,
  }
}

function mapAccountAdminRpcError(error: { message?: unknown }): never {
  const message = typeof error.message === 'string' ? error.message : ''
  if (message.startsWith('FORBIDDEN:')) throw new AppError('FORBIDDEN')
  if (message.startsWith('NOT_FOUND:')) throw new AppError('NOT_FOUND', '查無此使用者')
  if (message.startsWith('CONFLICT:')) throw new AppError('CONFLICT')
  if (message.startsWith('VALIDATION_ERROR:')) throw new AppError('VALIDATION_ERROR')
  throw new AppError('INTERNAL_ERROR')
}

export class SupabaseAccountRepository implements AccountRepository, AccountAdminRepository {
  constructor(private readonly clients: SupabaseClientProvider) {}

  async createUserWithToken(params: Parameters<AccountRepository['createUserWithToken']>[0]): Promise<Omit<UserProfileDto, 'listingCount'>> {
    const { data, error } = await this.serviceClient().rpc('register_user_with_verification_token', {
      p_user_id: params.authUserId,
      p_email: params.email,
      p_nickname: params.nickname,
      p_token_hash: params.tokenHash,
      p_expires_at: params.expiresAtIso,
    }).single()
    if (error?.code === 'P0001' && error.message === 'EMAIL_ALREADY_REGISTERED') {
      throw new AppError('CONFLICT')
    }
    if (error || !data) throw new AppError('INTERNAL_ERROR')
    return toAccountRow(data)
  }

  async consumeVerificationTokenRpc(tokenHash: string): Promise<string> {
    const { data, error } = await this.serviceClient().rpc('consume_email_verification_token', {
      p_token_hash: tokenHash,
    })
    if (error?.code === 'P0001' && error.message === 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN') {
      throw new AppError('CONFLICT', ACCOUNT_VERIFICATION_MESSAGES.invalidLink)
    }
    if (error || !data) throw new AppError('INTERNAL_ERROR')
    return data
  }

  async rotateVerificationTokenRpc(userId: string, tokenHash: string): Promise<VerificationMailTarget> {
    const { data, error } = await this.serviceClient().rpc('rotate_email_verification_token', {
      p_user_id: userId,
      p_token_hash: tokenHash,
    }).single()
    if (error?.code === 'P0001') {
      if (error.message === 'ACCOUNT_SUSPENDED') throw new AppError('ACCOUNT_SUSPENDED')
      if (error.message === 'EMAIL_ALREADY_VERIFIED') {
        throw new AppError('CONFLICT', ACCOUNT_VERIFICATION_MESSAGES.alreadyVerified)
      }
      if (error.message === 'VERIFICATION_RESEND_COOLDOWN') {
        throw new AppError('CONFLICT', ACCOUNT_VERIFICATION_MESSAGES.resendCooldown)
      }
    }
    if (error || !data) throw new AppError('INTERNAL_ERROR')
    return { toEmail: data.email, nickname: data.nickname, expiresAtIso: data.expires_at }
  }

  async findById(event: H3Event, userId: string): Promise<AccountRow | null> {
    const client = await this.clients.getUserClient(event) as SupabaseClient<Database>
    const { data, error } = await client.from('users')
      .select(profileColumns)
      .eq('id', userId)
      .maybeSingle()
    if (error) throw new AppError('INTERNAL_ERROR')
    // Historical profiles with an erased email have no private Account DTO.
    if (!data || (data.deleted_at !== null && data.email === null)) return null
    return toAccountRow(data)
  }

  async findPublicById(event: H3Event, userId: string): Promise<PublicUserProfileDto | null> {
    const client = await this.clients.getUserClient(event) as SupabaseClient<Database>
    const { data, error } = await client.from('public_user_profiles')
      .select('id, nickname, average_rating')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw new AppError('INTERNAL_ERROR')
    if (!data) return null
    return { id: data.id, nickname: data.nickname, averageRating: data.average_rating }
  }

  async updateNickname(userId: string, nickname: string): Promise<AccountRow> {
    const { data, error } = await this.serviceClient().from('users')
      .update({ nickname, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .select(profileColumns)
      .maybeSingle()
    if (error) throw new AppError('INTERNAL_ERROR')
    if (!data) throw new AppError('ACCOUNT_SUSPENDED')
    return toAccountRow(data)
  }

  async deleteAccountDataRpc(userId: string): Promise<void> {
    const { error } = await this.serviceClient().rpc('delete_user_account_data', { p_user_id: userId })
    if (error?.code === 'P0001') {
      if (error.message === 'USER_NOT_FOUND') throw new AppError('ACCOUNT_SUSPENDED')
      if (error.message === 'ACCOUNT_HAS_ACTIVE_TRANSACTIONS') {
        throw new AppError('CONFLICT', '尚有未結束訂單或爭議，請處理完成後再申請刪除帳號')
      }
      if (error.message === 'LAST_ACTIVE_ADMIN') {
        throw new AppError('CONFLICT', '請先指定另一位有效管理員，再申請刪除帳號')
      }
    }
    if (error) throw new AppError('INTERNAL_ERROR')
  }

  async isAccountDataDeleted(userId: string): Promise<boolean> {
    return isAccountDataDeleted(this.serviceClient(), userId)
  }

  async listUsersForAdmin(event: H3Event, page: PageQuery): Promise<Page<AdminUserSummary>> {
    const client = await this.clients.getUserClient(event) as SupabaseClient<Database>
    const from = (page.page - 1) * page.pageSize
    const to = from + page.pageSize - 1
    const { data, count, error } = await client
      .from('users')
      .select('id, nickname, role, is_active, registered_at, deleted_at', { count: 'exact' })
      .order('registered_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error?.code === 'PGRST103') {
      const fallback = await client.from('users').select('id', { head: true, count: 'exact' })
      if (fallback.error || fallback.count === null) throw new AppError('INTERNAL_ERROR')
      return { items: [], total: fallback.count }
    }
    if (error || !data || count === null) throw new AppError('INTERNAL_ERROR')

    return {
      items: data.map((row) => {
        if (row.role !== 'MEMBER' && row.role !== 'ADMIN') throw new AppError('INTERNAL_ERROR')
        return {
          id: row.id,
          nickname: row.nickname,
          role: row.role,
          isActive: row.is_active,
          registeredAt: row.registered_at,
          deletedAt: row.deleted_at,
        }
      }),
      total: count,
    }
  }

  async findUserForAdmin(event: H3Event, userId: string): Promise<AdminAccountRow | null> {
    const client = await this.clients.getUserClient(event) as SupabaseClient<Database>
    const { data, error } = await client
      .from('users')
      .select(profileColumns)
      .eq('id', userId)
      .maybeSingle()

    if (error) throw new AppError('INTERNAL_ERROR')
    if (!data) return null
    return toAdminAccountRow(data)
  }

  async setUserActiveStatusRpc(operatorId: string, targetUserId: string, isActive: boolean): Promise<AdminAccountRow> {
    const { data, error } = await this.serviceClient().rpc('set_user_active_status', {
      p_actor_id: operatorId,
      p_target_user_id: targetUserId,
      p_is_active: isActive,
    })

    if (error) mapAccountAdminRpcError(error)
    const row = Array.isArray(data) ? data[0] : data
    if (!row) throw new AppError('INTERNAL_ERROR')
    return toAdminAccountRow(row)
  }

  async grantAdminRpc(operatorId: string, targetUserId: string): Promise<void> {
    const { error } = await this.serviceClient().rpc('grant_user_admin', {
      p_actor_id: operatorId,
      p_target_user_id: targetUserId,
    })

    if (error) mapAccountAdminRpcError(error)
  }

  private serviceClient() {
    return this.clients.getServiceRoleClient() as SupabaseClient<Database>
  }
}
