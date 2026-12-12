import type { SupabaseClient } from '@supabase/supabase-js'
import type { SignedUrlResult, StorageBucket } from '#shared/types/upload'
import type { DeadlineClock } from './deadline-clock'
import type { SupabaseClientProvider } from './supabase.client'
import { AppError } from '#shared/constants/error-codes'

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

  private async withBucket<T>(
    bucket: StorageBucket,
    operation: (objects: ReturnType<SupabaseClient['storage']['from']>) => Promise<T>,
  ): Promise<T> {
    try {
      const objects = this.clients.getServiceRoleClient().storage.from(bucket)
      return await operation(objects)
    }
    catch {
      throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
    }
  }

  uploadObject({ bucket, path, buffer, contentType }: UploadObject) {
    return this.withBucket(bucket, async (objects) => {
      const { error } = await objects.upload(path, buffer, { contentType, upsert: false })
      if (error) throw error
      const publicUrl = bucket === 'listing-photos' ? objects.getPublicUrl(path).data.publicUrl : null
      return { path, publicUrl }
    })
  }

  exists(bucket: StorageBucket, path: string): Promise<boolean> {
    return this.withBucket(bucket, async (objects) => {
      const { data, error } = await objects.exists(path)
      // The SDK returns both false and the Storage error for a missing object.
      if (error) {
        const code = 'code' in error ? error.code : undefined
        if (code === 'NoSuchKey' || (!code && error.status === 404)) return false
        throw error
      }
      return data
    })
  }

  createSignedUrl(bucket: StorageBucket, path: string, expiresInSec: number): Promise<SignedUrlResult> {
    return this.withBucket(bucket, async (objects) => {
      const start = this.clock.nowUtc().getTime()
      const { data, error } = await objects.createSignedUrl(path, expiresInSec)
      if (error || !data?.signedUrl) throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
      return { signedUrl: data.signedUrl, expiresAt: new Date(start + expiresInSec * 1000).toISOString() }
    })
  }

  deleteObject(bucket: StorageBucket, path: string): Promise<void> {
    return this.withBucket(bucket, async (objects) => {
      const { error } = await objects.remove([path])
      if (error) throw error
    })
  }
}
