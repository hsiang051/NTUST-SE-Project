import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { SignedUrlResult } from '#shared/types/upload'
import type { StorageGateway } from './storage.adapter'
import { SystemDeadlineClock } from './deadline-clock'
import { ImageUploadService } from './image-upload.service'
import { SharpImageValidator } from './image-validator.adapter'
import { SupabaseStorageAdapter } from './storage.adapter'

export interface EvidenceSignedUrlResolver {
  getEvidenceSignedUrl(actor: AuthContext, disputeId: string, path: string): Promise<SignedUrlResult>
}

export interface InfraContainer {
  imageUpload: ImageUploadService
  storage: StorageGateway
  evidence?: EvidenceSignedUrlResolver
}

const clock = new SystemDeadlineClock()
const validator = new SharpImageValidator()

type EvidenceFactory = (event: H3Event, storage: StorageGateway) => EvidenceSignedUrlResolver
let createEvidenceResolver: EvidenceFactory | undefined

/** After-Sales registers its factory once at startup. Never retain an actor or event globally. */
export function registerEvidenceSignedUrlResolver(factory: EvidenceFactory) {
  createEvidenceResolver = factory
}

export async function getInfra(event: H3Event): Promise<InfraContainer> {
  const { clients } = event.context.authSource
  const storage = new SupabaseStorageAdapter(clients, clock)
  const { url } = useRuntimeConfig(event).public.supabase
  return {
    storage,
    imageUpload: new ImageUploadService(validator, storage, url),
    evidence: createEvidenceResolver?.(event, storage),
  }
}
