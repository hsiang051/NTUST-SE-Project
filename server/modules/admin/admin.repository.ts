import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { AuditLogDto, DeadlineKind, DeadlineSettings, Page, PageQuery } from '#shared/types/admin'
import type { Database, Tables } from '#shared/types/database.types'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { AdminRepository } from './admin.contracts'
import { AppError } from '#shared/constants/error-codes'

export const SYSTEM_SETTINGS_SINGLETON_ID = '00000000-0000-4000-8000-000000000001'

type SystemSettingsRow = Pick<
  Tables<'system_settings'>,
  'ship_deadline_hours' | 'confirm_deadline_hours' | 'review_deadline_hours'
>

interface RawAuditLogPage {
  total: number
  items: AuditLogDto[]
}

function toDeadlineSettings(row: SystemSettingsRow): DeadlineSettings {
  if (
    typeof row.ship_deadline_hours !== 'number'
    || typeof row.confirm_deadline_hours !== 'number'
    || typeof row.review_deadline_hours !== 'number'
  ) {
    throw new AppError('INTERNAL_ERROR')
  }
  return {
    shipDeadlineHours: row.ship_deadline_hours,
    confirmDeadlineHours: row.confirm_deadline_hours,
    reviewDeadlineHours: row.review_deadline_hours,
  }
}

function mapAdminRpcError(error: { message?: unknown }): never {
  const message = typeof error.message === 'string' ? error.message : ''
  if (message.startsWith('FORBIDDEN:')) throw new AppError('FORBIDDEN')
  if (message.startsWith('VALIDATION_ERROR:')) throw new AppError('VALIDATION_ERROR')
  throw new AppError('INTERNAL_ERROR')
}

export class SupabaseAdminRepository implements AdminRepository {
  constructor(
    private readonly event: H3Event,
    private readonly clients: SupabaseClientProvider,
  ) {}

  async readDeadlineSettings(): Promise<DeadlineSettings> {
    const client = await this.clients.getUserClient(this.event) as SupabaseClient<Database>
    const { data, error } = await client
      .from('system_settings')
      .select('ship_deadline_hours, confirm_deadline_hours, review_deadline_hours')
      .eq('id', SYSTEM_SETTINGS_SINGLETON_ID)
      .maybeSingle()

    if (error || !data) throw new AppError('INTERNAL_ERROR')
    return toDeadlineSettings(data)
  }

  async updateDeadlineHours(actorId: string, kind: DeadlineKind, hours: number): Promise<DeadlineSettings> {
    const client = this.clients.getServiceRoleClient() as SupabaseClient<Database>
    const { data, error } = await client.rpc('update_deadline_hours', {
      p_actor_id: actorId,
      p_kind: kind,
      p_hours: hours,
    })

    if (error) mapAdminRpcError(error)
    const row = Array.isArray(data) ? data[0] : data
    if (!row) throw new AppError('INTERNAL_ERROR')
    return toDeadlineSettings(row)
  }

  async listAuditLogs(actorId: string, page: PageQuery): Promise<Page<AuditLogDto>> {
    const client = this.clients.getServiceRoleClient() as SupabaseClient<Database>
    const { data, error } = await client.rpc('list_audit_logs_for_admin', {
      p_actor_id: actorId,
      p_page: page.page,
      p_page_size: page.pageSize,
    })

    if (error) mapAdminRpcError(error)
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new AppError('INTERNAL_ERROR')
    }
    const raw = data as unknown as RawAuditLogPage
    if (typeof raw.total !== 'number' || !Array.isArray(raw.items)) {
      throw new AppError('INTERNAL_ERROR')
    }

    return {
      total: raw.total,
      items: raw.items.map(item => ({
        id: item.id,
        createdAt: new Date(item.createdAt).toISOString(),
        operatorId: item.operatorId,
        actionType: item.actionType,
        targetEntity: item.targetEntity,
        targetId: item.targetId,
        previousState: item.previousState ?? null,
        newState: item.newState ?? null,
        note: item.note ?? null,
      })),
    }
  }
}

export function createAdminRepository(event: H3Event, clients: SupabaseClientProvider): AdminRepository {
  return new SupabaseAdminRepository(event, clients)
}
