export interface AuthAdminAdapter {
  /** Creates a confirmed Auth identity. The application separately verifies email ownership. */
  createAuthUser(email: string, password: string): Promise<string>
  deleteAuthUser(userId: string): Promise<void>
}
