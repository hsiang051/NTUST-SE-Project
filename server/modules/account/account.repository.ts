import type { UserProfileDto } from '#shared/types/account'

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

  /** Invalid, expired and previously consumed tokens all reject with CONFLICT. */
  consumeVerificationTokenRpc(tokenHash: string): Promise<string>

  /** Resolve only after committing the replacement and its cooldown. */
  rotateVerificationTokenRpc(userId: string, tokenHash: string): Promise<VerificationMailTarget>
}
