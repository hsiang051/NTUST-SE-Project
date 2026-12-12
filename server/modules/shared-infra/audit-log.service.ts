import type { DeadlineClock } from './deadline-clock'
import type { SupabaseClientProvider } from './supabase.client'
import { AppError } from '#shared/constants/error-codes'

export type AuditActionType =
  | 'USER_SUSPEND'
  | 'USER_RESTORE'
  | 'USER_ADMIN_GRANT'
  | 'LISTING_FORCE_DELIST'
  | 'DISPUTE_ADJUDICATE'
  | 'DEADLINE_SETTING_UPDATE'
  | 'RECIPIENT_PII_VIEW'

export interface AuditLogInput {
  operatorId: string
  actionType: AuditActionType
  targetEntity: 'USER' | 'LISTING' | 'ORDER' | 'DISPUTE' | 'SYSTEM_SETTING'
  targetId: string
  previousState: Record<string, unknown> | null
  newState: Record<string, unknown> | null
  note?: string | null
}

export interface AuditLogService {
  record(entry: AuditLogInput): Promise<void>
}

export class SupabaseAuditLogService implements AuditLogService {
  constructor(
    private readonly clients: Pick<SupabaseClientProvider, 'getServiceRoleClient'>,
    private readonly clock: Pick<DeadlineClock, 'nowUtc'>,
  ) {}

  async record(entry: AuditLogInput): Promise<void> {
    try {
      // The service role may append to audit_logs but cannot read the inserted row.
      const { error } = await this.clients.getServiceRoleClient().from('audit_logs').insert({
        created_at: this.clock.nowUtc().toISOString(),
        operator_id: entry.operatorId,
        action_type: entry.actionType,
        target_entity: entry.targetEntity,
        target_id: entry.targetId,
        previous_state: entry.previousState,
        new_state: entry.newState,
        note: entry.note ?? null,
      })
      if (error) throw error
    }
    catch {
      throw new AppError('INTERNAL_ERROR')
    }
  }
}
