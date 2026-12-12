export interface PublicUserProfileDto {
  id: string
  nickname: string
  averageRating: number | null
}

export interface UserProfileDto extends PublicUserProfileDto {
  email: string
  role: 'MEMBER' | 'ADMIN'
  isEmailVerified: boolean
  listingCount: number
  registeredAt: string
}
