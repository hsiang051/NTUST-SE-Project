import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { SupabaseClientProvider } from '../modules/shared-infra/supabase.client'

export interface GuardDependencies {
  verifySession(event: H3Event): Promise<{ sub: string, email?: string } | null>
  clients: Pick<SupabaseClientProvider, 'getUserClient'>
}

export async function resolveAuthContext(_event: H3Event, _deps?: GuardDependencies): Promise<AuthContext | null> {
  throw new Error('Not implemented: resolveAuthContext')
}

export async function requireAuth(_event: H3Event, _deps?: GuardDependencies): Promise<AuthContext> {
  throw new Error('Not implemented: requireAuth')
}

export async function requireVerifiedUser(_event: H3Event, _deps?: GuardDependencies): Promise<AuthContext> {
  throw new Error('Not implemented: requireVerifiedUser')
}

export async function requireAdmin(_event: H3Event, _deps?: GuardDependencies): Promise<AuthContext> {
  throw new Error('Not implemented: requireAdmin')
}
