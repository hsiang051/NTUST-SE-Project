export interface ExternalBookMetadata {
  isbn: string
  title: string
  author: string
  publisher: string | null
  coverUrl: string | null
  source: 'GOOGLE_BOOKS' | 'OPEN_LIBRARY'
}

export interface ExternalBookClient {
  lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null>
}

export type BookRequest = (
  url: string,
  options: { query: Record<string, string>, timeout: number, retry: number },
) => Promise<unknown>

export class GoogleBooksAdapter implements ExternalBookClient {
  constructor(private readonly request: BookRequest, private readonly apiKey?: string) {}

  async lookupByIsbn(_isbn13: string): Promise<ExternalBookMetadata | null> {
    throw new Error('Not implemented: GoogleBooksAdapter.lookupByIsbn')
  }
}

export class OpenLibraryAdapter implements ExternalBookClient {
  constructor(private readonly request: BookRequest) {}

  async lookupByIsbn(_isbn13: string): Promise<ExternalBookMetadata | null> {
    throw new Error('Not implemented: OpenLibraryAdapter.lookupByIsbn')
  }
}

export class FallbackBookClient implements ExternalBookClient {
  constructor(
    private readonly primary: ExternalBookClient,
    private readonly fallback: ExternalBookClient,
  ) {}

  async lookupByIsbn(_isbn13: string): Promise<ExternalBookMetadata | null> {
    throw new Error('Not implemented: FallbackBookClient.lookupByIsbn')
  }
}
