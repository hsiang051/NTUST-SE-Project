import type { H3Event } from 'h3'

export interface AuthAdminAdapter {
  /** Creates a confirmed Auth identity. The application separately verifies email ownership. */
  createAuthUser(email: string, password: string): Promise<string>
  deleteAuthUser(userId: string): Promise<void>

  /** Establish the SSR session and return the authenticated user's ID. */
  signInWithPassword(event: H3Event, email: string, password: string): Promise<string>
  signOut(event: H3Event): Promise<void>

  /** Verify credentials without replacing the request's current session. */
  verifyCurrentPassword(email: string, password: string): Promise<boolean>
  updatePassword(userId: string, newPassword: string): Promise<void>
}
