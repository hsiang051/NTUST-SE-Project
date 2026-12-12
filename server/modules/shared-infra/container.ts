import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { SignedUrlResult } from '#shared/types/upload'
import type { AuditLogService } from './audit-log.service'
import type { DeadlineClock } from './deadline-clock'
import type { EmailGateway } from './email.gateway'
import type { BookRequest, ExternalBookClient } from './external-book.client'
import type { ImageValidator } from './image-validator.adapter'
import type { StorageGateway } from './storage.adapter'
import type { SupabaseClientProvider } from './supabase.client'
import { SupabaseAuditLogService } from './audit-log.service'
import { SystemDeadlineClock } from './deadline-clock'
import { createEmailGateway } from './email.gateway'
import { FallbackBookClient, GoogleBooksAdapter, OpenLibraryAdapter } from './external-book.client'
import { ImageUploadService } from './image-upload.service'
import { SharpImageValidator } from './image-validator.adapter'
import { SupabaseStorageAdapter } from './storage.adapter'

export interface EvidenceSignedUrlResolver {
  getEvidenceSignedUrl(actor: AuthContext, disputeId: string, path: string): Promise<SignedUrlResult>
}

export interface InfraContainer {
  clients: SupabaseClientProvider
  clock: DeadlineClock
  auditLog: AuditLogService
  emailGateway: EmailGateway
  bookClient: ExternalBookClient
  imageValidator: ImageValidator
  imageUpload: Pick<ImageUploadService, 'uploadImage' | 'verifyOwnedImages'>
  storage: StorageGateway
  evidence?: EvidenceSignedUrlResolver
}

const systemClock = new SystemDeadlineClock()
const sharpValidator = new SharpImageValidator()
let external: Pick<InfraContainer, 'emailGateway' | 'bookClient'> | undefined

// Only these adapters use process-wide configuration and never depend on a user session.
function externalServices() {
  if (external) return external
  const config = useRuntimeConfig()
  const request: BookRequest = (url, options) => $fetch<unknown>(url, options)
  external = {
    emailGateway: createEmailGateway(config),
    bookClient: new FallbackBookClient(
      new GoogleBooksAdapter(request, config.googleBooksApiKey),
      new OpenLibraryAdapter(request),
    ),
  }
  return external
}

type EvidenceFactory = (event: H3Event, storage: StorageGateway) => EvidenceSignedUrlResolver
let createEvidenceResolver: EvidenceFactory | undefined

/** After-Sales registers its factory once at startup. Never retain an actor or event globally. */
export function registerEvidenceSignedUrlResolver(factory: EvidenceFactory) {
  createEvidenceResolver = factory
}

export async function getInfra(event: H3Event, overrides?: Partial<InfraContainer>): Promise<InfraContainer> {
  if (!overrides && event.context.infra) return event.context.infra
  const clients = overrides?.clients ?? event.context.authSource.clients
  const clock = overrides?.clock ?? systemClock
  const storage = overrides?.storage ?? new SupabaseStorageAdapter(clients, clock)
  const imageValidator = overrides?.imageValidator ?? sharpValidator
  const infra: InfraContainer = {
    clients,
    clock,
    auditLog: overrides?.auditLog ?? new SupabaseAuditLogService(clients, clock),
    emailGateway: overrides?.emailGateway ?? externalServices().emailGateway,
    bookClient: overrides?.bookClient ?? externalServices().bookClient,
    imageValidator,
    storage,
    imageUpload: overrides?.imageUpload ?? new ImageUploadService(imageValidator, storage, useRuntimeConfig(event).public.supabase.url),
    evidence: overrides?.evidence ?? createEvidenceResolver?.(event, storage),
  }
  if (!overrides) event.context.infra = infra
  return infra
}
