import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'
import type { Database, Tables } from '#shared/types/database.types'
import { AppError } from '#shared/constants/error-codes'

export interface AccountRow extends Omit<UserProfileDto, 'listingCount'> {
  isActive: boolean
  deletedAt: string | null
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

export class SupabaseAccountRepository implements Pick<AccountRepository, 'findById' | 'findPublicById' | 'updateNickname'> {
  constructor(private readonly clients: SupabaseClientProvider) {}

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
    const client = this.clients.getServiceRoleClient() as SupabaseClient<Database>
    const { data, error } = await client.from('users')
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
}
