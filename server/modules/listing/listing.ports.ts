import type {
  AdminListingSummary,
  BookDto,
  CreateListingInput,
  EditListingInput,
  ListingPage,
  ListingPageQuery,
  ListingStatus,
  RelistListingInput,
} from '#shared/types/listing'

export interface ExternalBookMetadata {
  isbn: string
  title: string
  author: string
  publisher: string | null
  coverUrl: string | null
  source: 'GOOGLE_BOOKS' | 'OPEN_LIBRARY'
}

export interface ListingExternalBookClient {
  lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null>
}

export type ListingUploadPurpose = 'listing_photo' | 'dispute_evidence'

export interface VerifiedImageRef {
  bucket: 'listing-photos' | 'dispute-evidence'
  path: string
  publicUrl: string | null
}

export interface ListingImageUploadPort {
  verifyOwnedImages(params: {
    actorId: string
    purpose: ListingUploadPurpose
    paths: string[]
  }): Promise<VerifiedImageRef[]>
}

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
  listListingsForAdmin(page: ListingPageQuery): Promise<ListingPage<AdminListingSummary>>
  findListingForAdmin(listingId: string): Promise<AdminListingRecord | null>
  forceDelistForAdmin(actorId: string, listingId: string): Promise<void>
}

export interface ListingServiceDependencies {
  repository: ListingRepository
  externalBookClient: ListingExternalBookClient
  imageUploadService: ListingImageUploadPort
  buildPublicPhotoUrl: (storagePath: string) => string
}
