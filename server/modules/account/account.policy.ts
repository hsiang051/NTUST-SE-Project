import type { PublicUserProfileDto, UserProfileDto } from '#shared/types/account'

type Profile = Omit<UserProfileDto, 'listingCount'>

export const AccountPolicy = {
  normalizeEmail(_rawEmail: string): string {
    throw new Error('normalizeEmail not implemented')
  },

  validateNickname(_rawNickname: string): string {
    throw new Error('validateNickname not implemented')
  },

  validatePasswordStrength(_password: string): boolean {
    throw new Error('validatePasswordStrength not implemented')
  },

  toPublicProfileDto(_user: PublicUserProfileDto): PublicUserProfileDto {
    throw new Error('toPublicProfileDto not implemented')
  },

  toPrivateProfileDto(_user: Profile, _listingCount: number): UserProfileDto {
    throw new Error('toPrivateProfileDto not implemented')
  },
}
