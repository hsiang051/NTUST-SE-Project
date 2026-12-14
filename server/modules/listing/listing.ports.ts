import type { AdminListingSummary, Page, PageQuery } from '#shared/types/admin'
import type {
  BookDto,
  CreateListingInput,
  EditListingInput,
  ListingStatus,
  RelistListingInput,
} from '#shared/types/listing'
import type { UploadPurpose, VerifiedImageRef } from '#shared/types/upload'
import type { ExternalBookClient, ExternalBookMetadata } from '../shared-infra/external-book.client'
import type { ImageUploadService } from '../shared-infra/image-upload.service'

export type { ExternalBookMetadata, VerifiedImageRef }
export type ListingExternalBookClient = ExternalBookClient
export type ListingUploadPurpose = UploadPurpose
export type ListingImageUploadPort = Pick<ImageUploadService, 'verifyOwnedImages'>

export interface ListingRecord {
  id: string
  book: BookDto
  sellerId: string
  price: number
  conditionDescription: string
  status: ListingStatus
  photoDeclaration: boolean
  photoPaths: string[]
  createdAt: string
  updatedAt: string
}

export type AdminListingRecord = ListingRecord

export interface ListingRepository {
  findOwnedListings(actorId: string): Promise<ListingRecord[]>
  findOwnedListing(actorId: string, listingId: string): Promise<ListingRecord | null>
  createListing(actorId: string, input: CreateListingInput): Promise<ListingRecord>
  editListing(actorId: string, listingId: string, input: EditListingInput): Promise<ListingRecord>
  delistListing(actorId: string, listingId: string): Promise<ListingRecord>
  relistListing(actorId: string, listingId: string, input: RelistListingInput): Promise<ListingRecord>
  countListingsBySeller(sellerId: string): Promise<number>
  listListingsForAdmin(page: PageQuery): Promise<Page<AdminListingSummary>>
  findListingForAdmin(listingId: string): Promise<AdminListingRecord | null>
  forceDelistForAdmin(actorId: string, listingId: string): Promise<void>
}

export interface ListingServiceDependencies {
  repository: ListingRepository
  externalBookClient: ListingExternalBookClient
  imageUploadService: ListingImageUploadPort
  buildPublicPhotoUrl: (storagePath: string) => string
}
