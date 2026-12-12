import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'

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

export class SupabaseAccountRepository implements Pick<AccountRepository, 'findById' | 'findPublicById' | 'updateNickname'> {
  constructor(private readonly clients: SupabaseClientProvider) {}

  async findById(_event: H3Event, _userId: string): Promise<AccountRow | null> {
    throw new Error('SupabaseAccountRepository.findById pending implementation')
  }

  async findPublicById(_event: H3Event, _userId: string): Promise<PublicUserProfileDto | null> {
    throw new Error('SupabaseAccountRepository.findPublicById pending implementation')
  }

  async updateNickname(_userId: string, _nickname: string): Promise<AccountRow> {
    throw new Error('SupabaseAccountRepository.updateNickname pending implementation')
  }
}
