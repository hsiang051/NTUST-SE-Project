import type { DeadlineClock } from './deadline-clock'
import type { SupabaseClientProvider } from './supabase.client'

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

  async record(_entry: AuditLogInput): Promise<void> {
    throw new Error('Not implemented: record')
  }
}
