import type { AuthError } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import { createClient } from '@supabase/supabase-js'
import { AppError } from '#shared/constants/error-codes'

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

function deniedCredentials(error: AuthError | null) {
  return error?.code === 'invalid_credentials'
    || error?.code === 'user_not_found'
    || error?.code === 'email_not_confirmed'
}

export class SupabaseAuthAdminAdapter implements AuthAdminAdapter {
  constructor(
    private readonly clients: SupabaseClientProvider,
    private readonly config: { url: string, key: string },
  ) {}

  async createAuthUser(email: string, password: string): Promise<string> {
    const { auth } = this.clients.getServiceRoleClient()
    const { data, error } = await auth.admin.createUser({ email, password, email_confirm: true })
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
      throw new AppError('CONFLICT')
    }
    if (error || !data.user?.id) throw new AppError('INTERNAL_ERROR')
    return data.user.id
  }

  async deleteAuthUser(userId: string): Promise<void> {
    const { auth } = this.clients.getServiceRoleClient()
    const { error } = await auth.admin.deleteUser(userId)
    if (error && error.code !== 'user_not_found') throw new AppError('INTERNAL_ERROR')
  }

  async signInWithPassword(event: H3Event, email: string, password: string): Promise<string> {
    const { auth } = await this.clients.getUserClient(event)
    const { data, error } = await auth.signInWithPassword({ email, password })
    if (deniedCredentials(error)) throw new AppError('UNAUTHORIZED', 'Email 或密碼不正確')
    if (error || !data.user?.id || !data.session) throw new AppError('INTERNAL_ERROR')
    return data.user.id
  }

  async signOut(event: H3Event): Promise<void> {
    const { auth } = await this.clients.getUserClient(event)
    const { error } = await auth.signOut({ scope: 'local' })
    if (error) throw new AppError('INTERNAL_ERROR')
  }

  async verifyCurrentPassword(email: string, password: string): Promise<boolean> {
    // Password verification creates a temporary Auth session. Keep it off the request and its cookies.
    const { auth } = createClient(this.config.url, this.config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { data, error } = await auth.signInWithPassword({ email, password })
    if (deniedCredentials(error)) return false
    if (error || !data.user?.id || !data.session) throw new AppError('INTERNAL_ERROR')
    const { error: cleanupError } = await auth.signOut({ scope: 'local' })
    if (cleanupError) throw new AppError('INTERNAL_ERROR')
    return true
  }

  async updatePassword(userId: string, newPassword: string): Promise<void> {
    const { auth } = this.clients.getServiceRoleClient()
    const { error } = await auth.admin.updateUserById(userId, { password: newPassword })
    if (error) throw new AppError('INTERNAL_ERROR')
  }
}
