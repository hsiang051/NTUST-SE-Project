import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type { SignedUrlResult } from '#shared/types/upload'
import type { ImageUploadService } from './image-upload.service'

export interface EvidenceSignedUrlResolver {
  getEvidenceSignedUrl(actor: AuthContext, disputeId: string, path: string): Promise<SignedUrlResult>
}

export interface InfraContainer {
  imageUpload: ImageUploadService
  evidence?: EvidenceSignedUrlResolver
}

export async function getInfra(_event: H3Event): Promise<InfraContainer> {
  throw new Error('Not implemented: getInfra')
}
