import type { SignedUrlResult, StorageBucket } from '#shared/types/upload'
import type { DeadlineClock } from './deadline-clock'
import type { SupabaseClientProvider } from './supabase.client'

export type { SignedUrlResult, StorageBucket } from '#shared/types/upload'

interface UploadObject {
  bucket: StorageBucket
  path: string
  buffer: Buffer
  contentType: string
}

export interface StorageGateway {
  uploadObject(params: UploadObject): Promise<{ path: string, publicUrl: string | null }>
  exists(bucket: StorageBucket, path: string): Promise<boolean>
  createSignedUrl(bucket: StorageBucket, path: string, expiresInSec: number): Promise<SignedUrlResult>
  deleteObject(bucket: StorageBucket, path: string): Promise<void>
}

export class SupabaseStorageAdapter implements StorageGateway {
  constructor(
    private readonly clients: Pick<SupabaseClientProvider, 'getServiceRoleClient'>,
    private readonly clock: Pick<DeadlineClock, 'nowUtc'>,
  ) {}

  async uploadObject(_params: UploadObject): Promise<{ path: string, publicUrl: string | null }> {
    throw new Error('Not implemented: uploadObject')
  }

  async exists(_bucket: StorageBucket, _path: string): Promise<boolean> {
    throw new Error('Not implemented: exists')
  }

  async createSignedUrl(_bucket: StorageBucket, _path: string, _expiresInSec: number): Promise<SignedUrlResult> {
    throw new Error('Not implemented: createSignedUrl')
  }

  async deleteObject(_bucket: StorageBucket, _path: string): Promise<void> {
    throw new Error('Not implemented: deleteObject')
  }
}
