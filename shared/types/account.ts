import type { SystemRole } from './auth'

export interface PublicUserProfileDto {
  id: string
  nickname: string
  averageRating: number | null
}

export interface UserProfileDto extends PublicUserProfileDto {
  email: string
  role: SystemRole
  isEmailVerified: boolean
  listingCount: number
  registeredAt: string
}
