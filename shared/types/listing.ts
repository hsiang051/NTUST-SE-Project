import type {
  BOOK_CATEGORIES,
  ISBN_NOT_FOUND_MESSAGE,
  LISTING_ACTIONS,
  LISTING_STATUSES,
} from '../constants/listing'

export type BookCategory = (typeof BOOK_CATEGORIES)[number]
export type ListingStatus = (typeof LISTING_STATUSES)[number]
export type ListingAction = (typeof LISTING_ACTIONS)[number]

export interface BookDto {
  id: string
  isbn: string | null
  title: string
  author: string
  publisher: string | null
  edition: string | null
  category: BookCategory
  coverUrl: string | null
}

export interface ListingPhotoDto {
  path: string
  url: string
}

export interface ListingDto {
  id: string
  book: BookDto
  price: number
  conditionDescription: string
  status: ListingStatus
  photoDeclaration: boolean
  photos: ListingPhotoDto[]
  createdAt: string
  updatedAt: string
}

export interface IsbnLookupBookCandidate {
  title: string
  author: string
  publisher: string | null
  coverUrl: string | null
}

export type IsbnLookupDto =
  | { found: true; book: IsbnLookupBookCandidate }
  | { found: false; message: typeof ISBN_NOT_FOUND_MESSAGE }

export interface ListingActor {
  userId: string
  isActive: boolean
  isEmailVerified: boolean
}

export interface ListingAuthContext extends ListingActor {
  email: string
  role: 'MEMBER' | 'ADMIN'
}

export interface ListingPageQuery {
  page: number
  pageSize: number
}

export interface ListingPage<T> {
  items: T[]
  total: number
}

export interface AdminListingSummary {
  id: string
  bookId: string
  title: string
  sellerId: string
  price: number
  status: ListingStatus
  createdAt: string
}

export interface AdminListingDetail extends AdminListingSummary {
  book: BookDto
  conditionDescription: string
  photoDeclaration: boolean
  photoUrls: string[]
  updatedAt: string
}

export interface ListingIdInput {
  id: string
}

export interface IsbnLookupInput {
  isbn: string
}

export interface BookInput {
  isbn: string | null
  title: string
  author: string
  publisher: string | null
  edition: string | null
  category: BookCategory
  coverUrl: string | null
}

export interface CreateListingInput {
  book: BookInput
  conditionDescription: string
  price: number
  photoPaths: string[]
  photoDeclaration: true
}

export interface EditListingInput {
  conditionDescription?: string
  price?: number
  photoPaths?: string[]
  photoDeclaration?: true
}

export interface RelistListingInput {
  inStockConfirmed: true
  conditionDescription: string
  price: number
  photoPaths: string[]
  photoDeclaration: true
}
