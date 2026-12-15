import type { H3Event } from 'h3'
import type { AuditLogDto, DeadlineKind, DeadlineSettings, Page, PageQuery } from '#shared/types/admin'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import type { AdminRepository } from './admin.contracts'

export const SYSTEM_SETTINGS_SINGLETON_ID = '00000000-0000-4000-8000-000000000001'

export class SupabaseAdminRepository implements AdminRepository {
  constructor(
    private readonly event: H3Event,
    private readonly clients: SupabaseClientProvider,
  ) {}

  async readDeadlineSettings(): Promise<DeadlineSettings> {
    void this.event
    void this.clients
    throw new Error('Not implemented: SupabaseAdminRepository.readDeadlineSettings')
  }

  async updateDeadlineHours(_actorId: string, _kind: DeadlineKind, _hours: number): Promise<DeadlineSettings> {
    throw new Error('Not implemented: SupabaseAdminRepository.updateDeadlineHours')
  }

  async listAuditLogs(_actorId: string, _page: PageQuery): Promise<Page<AuditLogDto>> {
    throw new Error('Not implemented: SupabaseAdminRepository.listAuditLogs')
  }
}

export function createAdminRepository(event: H3Event, clients: SupabaseClientProvider): AdminRepository {
  return new SupabaseAdminRepository(event, clients)
}
