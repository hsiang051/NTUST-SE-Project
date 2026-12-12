import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { SupabaseClientProvider } from '../modules/shared-infra/supabase.client'
import { AppError } from '#shared/constants/error-codes'
import { NuxtSupabaseClientProvider } from '../modules/shared-infra/supabase.client'

export interface GuardDependencies {
  verifySession(event: H3Event): Promise<{ sub: string, email?: string } | null>
  clients: Pick<SupabaseClientProvider, 'getUserClient'>
}

async function readAccount(event: H3Event, deps?: GuardDependencies): Promise<AuthContext | null> {
  const verifySession = deps?.verifySession ?? (await import('#supabase/server')).serverSupabaseUser
  const claims = await verifySession(event).catch(() => null)
  if (!claims?.sub || !claims.email) return null

  // JWT claims identify the caller. Role and application email verification can change independently.
  const clients = deps?.clients ?? await NuxtSupabaseClientProvider.create(event)
  const userClient = await clients.getUserClient(event)
  const { data, error } = await userClient.from('users')
    .select('role, is_email_verified, is_active, deleted_at')
    .eq('id', claims.sub)
    .maybeSingle()
  if (error) throw new AppError('INTERNAL_ERROR')
  if (!data) return null
  if (data.role !== 'MEMBER' && data.role !== 'ADMIN') throw new AppError('INTERNAL_ERROR')

  return {
    userId: claims.sub,
    email: claims.email,
    role: data.role,
    isEmailVerified: data.is_email_verified === true,
    isActive: data.is_active === true && data.deleted_at === null,
  }
}

export async function resolveAuthContext(event: H3Event, deps?: GuardDependencies): Promise<AuthContext | null> {
  const context = event.context
  if (context.auth !== undefined) return context.auth
  // Concurrent guards must share the in-flight query as well as its result, including null.
  context.authPromise ??= readAccount(event, deps)
  context.auth = await context.authPromise
  return context.auth
}

export async function requireAuth(event: H3Event, deps?: GuardDependencies): Promise<AuthContext> {
  const actor = await resolveAuthContext(event, deps)
  if (!actor) throw new AppError('UNAUTHORIZED')
  if (!actor.isActive) throw new AppError('ACCOUNT_SUSPENDED')
  return actor
}

export async function requireVerifiedUser(event: H3Event, deps?: GuardDependencies): Promise<AuthContext> {
  const actor = await requireAuth(event, deps)
  if (!actor.isEmailVerified) throw new AppError('EMAIL_NOT_VERIFIED')
  return actor
}

export async function requireAdmin(event: H3Event, deps?: GuardDependencies): Promise<AuthContext> {
  const actor = await requireAuth(event, deps)
  if (actor.role !== 'ADMIN') throw new AppError('FORBIDDEN')
  return actor
}
