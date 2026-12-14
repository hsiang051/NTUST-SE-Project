import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { ERROR_CODES, ERROR_MESSAGES } from '#shared/constants/error-codes'
import type { AdminListingSummary, Page, PageQuery } from '#shared/types/admin'
import type {
  BookCategory,
  BookDto,
  CreateListingInput,
  EditListingInput,
  ListingStatus,
  RelistListingInput,
} from '#shared/types/listing'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import { createListingError } from './listing.errors'
import type { AdminListingRecord, ListingRecord, ListingRepository } from './listing.ports'
import { createListingService, type ListingService } from './listing.service'

const LISTING_WITH_RELATIONS_SELECT = [
  'id',
  'book_id',
  'seller_id',
  'price',
  'condition_description',
  'status',
  'photo_declaration',
  'created_at',
  'updated_at',
  'books!inner ( id, isbn, title, author, publisher, edition, category, cover_url )',
  'listing_photos ( position, storage_path )',
].join(', ')

const ADMIN_LISTING_SUMMARY_SELECT = [
  'id',
  'book_id',
  'seller_id',
  'price',
  'status',
  'created_at',
  'books!inner ( title )',
].join(', ')

interface DbBookRow {
  id: string
  isbn: string | null
  title: string
  author: string
  publisher: string | null
  edition: string | null
  category: BookCategory
  cover_url: string | null
}

interface DbListingPhotoRow {
  position: number
  storage_path: string
}

interface DbListingRow {
  id: string
  book_id: string
  seller_id: string
  price: number
  condition_description: string
  status: ListingStatus
  photo_declaration: boolean
  created_at: string
  updated_at: string
}

interface DbListingJoinedRow extends DbListingRow {
  books?: DbBookRow | DbBookRow[] | null
  listing_photos?: DbListingPhotoRow[] | null
}

interface DbAdminListingSummaryRow {
  id: string
  book_id: string
  seller_id: string
  price: number
  status: ListingStatus
  created_at: string
  books?: { title: string } | Array<{ title: string }> | null
}

interface DbListingWriteRpcPayload {
  book?: DbBookRow | null
  listing?: DbListingRow | null
  photos?: DbListingPhotoRow[] | null
}

const RPC_ERROR_RULES: ReadonlyArray<{
  prefix: string
  statusCode: number
  code: keyof typeof ERROR_CODES
  message: string
}> = [
  {
    prefix: 'ACCOUNT_SUSPENDED',
    statusCode: 403,
    code: 'ACCOUNT_SUSPENDED',
    message: '帳號已停用',
  },
  {
    prefix: 'EMAIL_NOT_VERIFIED',
    statusCode: 403,
    code: 'EMAIL_NOT_VERIFIED',
    message: '請先完成 Email 驗證',
  },
  {
    prefix: 'NOT_FOUND',
    statusCode: 404,
    code: 'NOT_FOUND',
    message: '找不到刊登',
  },
  {
    prefix: 'CONFLICT',
    statusCode: 409,
    code: 'CONFLICT',
    message: '請確認 ISBN 與版次',
  },
  {
    prefix: 'INVALID_STATE_TRANSITION',
    statusCode: 409,
    code: 'INVALID_STATE_TRANSITION',
    message: '刊登狀態已變更或無法執行此操作',
  },
  {
    prefix: 'FORBIDDEN:PHOTO_OWNER_MISMATCH',
    statusCode: 403,
    code: 'FORBIDDEN',
    message: '請使用本人上傳的刊登照片',
  },
  {
    prefix: 'FORBIDDEN:ADMIN_REQUIRED',
    statusCode: 403,
    code: 'FORBIDDEN',
    message: '僅限管理員存取',
  },
  {
    prefix: 'FORBIDDEN',
    statusCode: 403,
    code: 'FORBIDDEN',
    message: ERROR_MESSAGES.FORBIDDEN,
  },
  {
    prefix: 'VALIDATION_ERROR',
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: ERROR_MESSAGES.VALIDATION_ERROR,
  },
]

function internalListingError(): never {
  throw createListingError(500, ERROR_CODES.INTERNAL_ERROR, '暫時無法處理刊登')
}

function unsupportedListingOperation(): never {
  internalListingError()
}

function unwrapSingleRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null
  }
  return value ?? null
}

function toBookDto(row: DbBookRow): BookDto {
  return {
    id: row.id,
    isbn: row.isbn,
    title: row.title,
    author: row.author,
    publisher: row.publisher,
    edition: row.edition,
    category: row.category,
    coverUrl: row.cover_url,
  }
}

function toSortedPhotoPaths(photos: DbListingPhotoRow[] | null | undefined): string[] {
  if (!photos?.length) {
    return []
  }
  return [...photos]
    .sort((a, b) => a.position - b.position)
    .map(photo => photo.storage_path)
}

function toListingRecord(
  listing: DbListingRow,
  book: DbBookRow,
  photos: DbListingPhotoRow[] | null | undefined,
): ListingRecord {
  return {
    id: listing.id,
    book: toBookDto(book),
    sellerId: listing.seller_id,
    price: listing.price,
    conditionDescription: listing.condition_description,
    status: listing.status,
    photoDeclaration: listing.photo_declaration,
    photoPaths: toSortedPhotoPaths(photos),
    createdAt: listing.created_at,
    updatedAt: listing.updated_at,
  }
}

function mapJoinedListingRow(row: DbListingJoinedRow): ListingRecord {
  const book = unwrapSingleRelation(row.books)
  if (!book) {
    internalListingError()
  }
  return toListingRecord(row, book, row.listing_photos)
}

function mapRpcWriteResult(payload: unknown): ListingRecord {
  if (!payload || typeof payload !== 'object') {
    internalListingError()
  }
  const parsed = payload as DbListingWriteRpcPayload
  if (!parsed.listing || !parsed.book) {
    internalListingError()
  }
  return toListingRecord(parsed.listing, parsed.book, parsed.photos)
}

function mapListingRpcError(error: { message?: string } | null | undefined): never {
  const rawMessage = error?.message?.trim() ?? ''
  for (const rule of RPC_ERROR_RULES) {
    if (rawMessage === rule.prefix || rawMessage.startsWith(`${rule.prefix}:`)) {
      throw createListingError(rule.statusCode, ERROR_CODES[rule.code], rule.message)
    }
  }
  internalListingError()
}

async function countSellerListings(
  event: H3Event,
  clients: SupabaseClientProvider,
  sellerId: string,
): Promise<number> {
  const client = await clients.getUserClient(event)
  const { count, error } = await (client as SupabaseClient)
    .from('listings')
    .select('id', { count: 'exact', head: true })
    .eq('seller_id', sellerId)

  if (error || count === null) {
    internalListingError()
  }
  return count
}

export class SupabaseListingCountRepository implements Pick<ListingRepository, 'countListingsBySeller'> {
  constructor(
    private readonly event: H3Event,
    private readonly clients: SupabaseClientProvider,
  ) {}

  countListingsBySeller(sellerId: string): Promise<number> {
    return countSellerListings(this.event, this.clients, sellerId)
  }
}

export function createListingCountService(
  event: H3Event,
  clients: SupabaseClientProvider,
): Pick<ListingService, 'countListingsBySeller'> {
  const countRepository = new SupabaseListingCountRepository(event, clients)
  const repository: ListingRepository = {
    findOwnedListings: unsupportedListingOperation,
    findOwnedListing: unsupportedListingOperation,
    createListing: unsupportedListingOperation,
    editListing: unsupportedListingOperation,
    delistListing: unsupportedListingOperation,
    relistListing: unsupportedListingOperation,
    countListingsBySeller: sellerId => countRepository.countListingsBySeller(sellerId),
    listListingsForAdmin: unsupportedListingOperation,
    findListingForAdmin: unsupportedListingOperation,
    forceDelistForAdmin: unsupportedListingOperation,
  }
  const service = createListingService({
    repository,
    externalBookClient: { lookupByIsbn: unsupportedListingOperation },
    imageUploadService: { verifyOwnedImages: unsupportedListingOperation },
    buildPublicPhotoUrl: unsupportedListingOperation,
  })
  return {
    countListingsBySeller: (actor, sellerId) => service.countListingsBySeller(actor, sellerId),
  }
}

export class SupabaseListingRepository implements ListingRepository {
  constructor(
    private readonly event: H3Event,
    private readonly clients: SupabaseClientProvider,
  ) {}

  async findOwnedListings(actorId: string): Promise<ListingRecord[]> {
    const client = await this.clients.getUserClient(this.event)
    const { data, error } = await (client as SupabaseClient)
      .from('listings')
      .select(LISTING_WITH_RELATIONS_SELECT)
      .eq('seller_id', actorId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (error || !data) {
      internalListingError()
    }
    return (data as unknown as DbListingJoinedRow[]).map(mapJoinedListingRow)
  }

  async findOwnedListing(actorId: string, listingId: string): Promise<ListingRecord | null> {
    const client = await this.clients.getUserClient(this.event)
    const { data, error } = await (client as SupabaseClient)
      .from('listings')
      .select(LISTING_WITH_RELATIONS_SELECT)
      .eq('id', listingId)
      .eq('seller_id', actorId)
      .maybeSingle()

    if (error) {
      internalListingError()
    }
    if (!data) {
      return null
    }
    return mapJoinedListingRow(data as unknown as DbListingJoinedRow)
  }

  async createListing(actorId: string, input: CreateListingInput): Promise<ListingRecord> {
    return await this.callWriteRpc('listing_create', {
      p_actor_id: actorId,
      p_input: input,
    })
  }

  async editListing(
    actorId: string,
    listingId: string,
    input: EditListingInput,
  ): Promise<ListingRecord> {
    const pInput: Record<string, unknown> = {}
    if (input.price !== undefined) {
      pInput.price = input.price
    }
    if (input.conditionDescription !== undefined) {
      pInput.conditionDescription = input.conditionDescription
    }
    if (input.photoPaths !== undefined) {
      pInput.photoPaths = input.photoPaths
    }
    if (input.photoDeclaration !== undefined) {
      pInput.photoDeclaration = input.photoDeclaration
    }

    return await this.callWriteRpc('listing_edit', {
      p_actor_id: actorId,
      p_listing_id: listingId,
      p_input: pInput,
    })
  }

  async delistListing(actorId: string, listingId: string): Promise<ListingRecord> {
    return await this.callWriteRpc('listing_delist', {
      p_actor_id: actorId,
      p_listing_id: listingId,
    })
  }

  async relistListing(
    actorId: string,
    listingId: string,
    input: RelistListingInput,
  ): Promise<ListingRecord> {
    return await this.callWriteRpc('listing_relist', {
      p_actor_id: actorId,
      p_listing_id: listingId,
      p_input: input,
    })
  }

  countListingsBySeller(sellerId: string): Promise<number> {
    return countSellerListings(this.event, this.clients, sellerId)
  }

  async listListingsForAdmin(page: PageQuery): Promise<Page<AdminListingSummary>> {
    const client = await this.clients.getUserClient(this.event)
    const from = (page.page - 1) * page.pageSize
    const to = from + page.pageSize - 1

    const { data, count, error } = await (client as SupabaseClient)
      .from('listings')
      .select(ADMIN_LISTING_SUMMARY_SELECT, { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) {
      if ((error as { code?: unknown }).code === 'PGRST103') {
        const { count: fallbackCount, error: countError } = await (client as SupabaseClient)
          .from('listings')
          .select('id', { count: 'exact', head: true })
        if (countError || fallbackCount === null) {
          internalListingError()
        }
        return { items: [], total: fallbackCount }
      }
      internalListingError()
    }

    if (!data || count === null) {
      internalListingError()
    }

    const items = (data as unknown as DbAdminListingSummaryRow[]).map((row) => {
      const book = unwrapSingleRelation(row.books)
      if (!book) {
        internalListingError()
      }
      return {
        id: row.id,
        bookId: row.book_id,
        title: book.title,
        sellerId: row.seller_id,
        price: row.price,
        status: row.status,
        createdAt: row.created_at,
      }
    })

    return { items, total: count }
  }

  async findListingForAdmin(listingId: string): Promise<AdminListingRecord | null> {
    const client = await this.clients.getUserClient(this.event)
    const { data, error } = await (client as SupabaseClient)
      .from('listings')
      .select(LISTING_WITH_RELATIONS_SELECT)
      .eq('id', listingId)
      .maybeSingle()

    if (error) {
      internalListingError()
    }
    if (!data) {
      return null
    }
    return mapJoinedListingRow(data as unknown as DbListingJoinedRow)
  }

  async forceDelistForAdmin(actorId: string, listingId: string): Promise<void> {
    await this.callWriteRpc('listing_force_delist', {
      p_actor_id: actorId,
      p_listing_id: listingId,
    })
  }

  private async callWriteRpc(fn: string, params: Record<string, unknown>): Promise<ListingRecord> {
    const client = this.clients.getServiceRoleClient()
    const { data, error } = await (client as SupabaseClient).rpc(fn, params)
    if (error) {
      mapListingRpcError(error)
    }
    return mapRpcWriteResult(data)
  }
}

export function createListingRepository(
  event: H3Event,
  clients: SupabaseClientProvider,
): ListingRepository {
  return new SupabaseListingRepository(event, clients)
}
