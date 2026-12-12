export type SystemRole = 'MEMBER' | 'ADMIN'

export interface AuthContext {
  userId: string
  email: string
  role: SystemRole
  isEmailVerified: boolean
  isActive: boolean
}
