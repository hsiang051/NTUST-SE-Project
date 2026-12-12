import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'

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

export class SupabaseAuthAdminAdapter implements Pick<AuthAdminAdapter, 'signInWithPassword' | 'signOut' | 'verifyCurrentPassword' | 'updatePassword'> {
  constructor(
    private readonly clients: SupabaseClientProvider,
    private readonly config: { url: string, key: string },
  ) {}

  async signInWithPassword(_event: H3Event, _email: string, _password: string): Promise<string> {
    throw new Error('SupabaseAuthAdminAdapter.signInWithPassword pending implementation')
  }

  async signOut(_event: H3Event): Promise<void> {
    throw new Error('SupabaseAuthAdminAdapter.signOut pending implementation')
  }

  async verifyCurrentPassword(_email: string, _password: string): Promise<boolean> {
    throw new Error('SupabaseAuthAdminAdapter.verifyCurrentPassword pending implementation')
  }

  async updatePassword(_userId: string, _newPassword: string): Promise<void> {
    throw new Error('SupabaseAuthAdminAdapter.updatePassword pending implementation')
  }
}
