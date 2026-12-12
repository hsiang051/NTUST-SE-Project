import type {
  AdminListingDetail,
  AdminListingSummary,
  CreateListingInput,
  EditListingInput,
  IsbnLookupDto,
  ListingActor,
  ListingAuthContext,
  ListingDto,
  ListingPage,
  ListingPageQuery,
  RelistListingInput,
} from '#shared/types/listing'
import type { ListingServiceDependencies } from './listing.ports'

export class ListingService {
  constructor(private readonly _deps: ListingServiceDependencies) {}

  lookupBookByIsbn(_actor: ListingActor, _isbn13: string): Promise<IsbnLookupDto> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  listMyListings(_actor: ListingActor): Promise<ListingDto[]> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  getMyListing(_actor: ListingActor, _listingId: string): Promise<ListingDto> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  createListing(_actor: ListingActor, _input: CreateListingInput): Promise<ListingDto> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  editListing(
    _actor: ListingActor,
    _listingId: string,
    _input: EditListingInput,
  ): Promise<ListingDto> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  delistListing(_actor: ListingActor, _listingId: string): Promise<ListingDto> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  relistListing(
    _actor: ListingActor,
    _listingId: string,
    _input: RelistListingInput,
  ): Promise<ListingDto> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  countListingsBySeller(_actor: ListingAuthContext, _sellerId: string): Promise<number> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  listListingsForAdmin(
    _actor: ListingAuthContext,
    _page: ListingPageQuery,
  ): Promise<ListingPage<AdminListingSummary>> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  getListingForAdmin(_actor: ListingAuthContext, _listingId: string): Promise<AdminListingDetail> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }

  forceDelistForAdmin(_actor: ListingAuthContext, _listingId: string): Promise<void> {
    return Promise.reject(new Error('NOT_IMPLEMENTED'))
  }
}

export function createListingService(deps: ListingServiceDependencies): ListingService {
  return new ListingService(deps)
}
