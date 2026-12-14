import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '#shared/types/database.types'
import type { AccountRepository } from './account.repository'
import type { AuthAdminAdapter } from './auth-admin.adapter'
import { z } from 'zod'
import { AppError } from '../../../shared/constants/error-codes.ts'

const userIdSchema = z.uuid()

export async function isAccountDataDeleted(client: SupabaseClient<Database>, userId: string): Promise<boolean> {
  const { data, error } = await client.from('users')
    .select('id')
    .eq('id', userId)
    .eq('is_active', false)
    .is('email', null)
    .not('deleted_at', 'is', null)
    .maybeSingle()
  if (error) throw new AppError('INTERNAL_ERROR')
  return data !== null
}

export async function deleteAuthIdentity(client: SupabaseClient, userId: string): Promise<void> {
  const { error } = await client.auth.admin.deleteUser(userId)
  if (error && error.code !== 'user_not_found') throw new AppError('INTERNAL_ERROR')
}

export async function retryDeletedAccountAuth(
  userId: string,
  repo: Pick<AccountRepository, 'isAccountDataDeleted'>,
  auth: Pick<AuthAdminAdapter, 'deleteAuthUser'>,
): Promise<void> {
  if (!userIdSchema.safeParse(userId).success) throw new AppError('VALIDATION_ERROR', '請提供有效的使用者 UUID')
  if (!await repo.isAccountDataDeleted(userId)) {
    throw new AppError('CONFLICT', '只有已完成去識別化的帳號可重試 Auth 清理')
  }
  // Account lifecycle RPCs prevent reactivation after deleted_at is set.
  await auth.deleteAuthUser(userId)
}
