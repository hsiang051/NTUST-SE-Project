import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'
import {
  NICKNAME_MAX_LENGTH,
  PASSWORD_DIGIT,
  PASSWORD_LETTER,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '#shared/constants/account'
import { ERROR_CODES } from '#shared/constants/error-codes'

type Profile = Omit<UserProfileDto, 'listingCount'>

// Keep the public allowlist explicit even when the caller passes a full account row.
function toPublicProfileDto(user: PublicUserProfileDto): PublicUserProfileDto {
  return {
    id: user.id,
    nickname: user.nickname,
    averageRating: user.averageRating,
  }
}

export const AccountPolicy = {
  normalizeEmail(rawEmail: string): string {
    return rawEmail.trim().toLowerCase()
  },

  validateNickname(rawNickname: string): string {
    const nickname = rawNickname.trim()
    if (!nickname || Array.from(nickname).length > NICKNAME_MAX_LENGTH) {
      const message = nickname ? `暱稱不可超過 ${NICKNAME_MAX_LENGTH} 字` : '暱稱不可為空'
      throw Object.assign(new Error(message), { code: ERROR_CODES.VALIDATION_ERROR })
    }
    return nickname
  },

  validatePasswordStrength(password: string): boolean {
    const length = Array.from(password).length
    return length >= PASSWORD_MIN_LENGTH
      && length <= PASSWORD_MAX_LENGTH
      && PASSWORD_LETTER.test(password)
      && PASSWORD_DIGIT.test(password)
  },

  toPublicProfileDto,

  toPrivateProfileDto(user: Profile, listingCount: number): UserProfileDto {
    return {
      ...toPublicProfileDto(user),
      email: user.email,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      registeredAt: user.registeredAt,
      listingCount,
    }
  },
}
