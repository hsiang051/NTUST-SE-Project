import { createServer } from 'node:http'

const baseUrl = new URL(process.env.SMOKE_SUPABASE_URL)
const book = {
  id: process.env.SMOKE_BOOK_ID,
  title: process.env.SMOKE_BOOK_TITLE,
  author: 'Smoke Test Author',
  category: 'COMPUTER_IT',
  cover_url: null,
}

// Unfiltered first page from SupabaseBrowseRepository.searchBooks. The empty
// embed filters by an active offer without adding an offer field to the row.
const expectedQuery = new URLSearchParams({
  select: 'id,title,author,category,cover_url,offer:browse_active_listings()',
  offer: 'not.is.null',
  order: 'title.asc,id.asc',
  offset: '0',
  limit: '25',
})

const server = createServer((request, response) => {
  const { pathname, search, searchParams } = new URL(request.url, baseUrl)
  if (request.method === 'GET' && pathname === '/health') {
    response.writeHead(204).end()
    return
  }

  const matchesQuery = searchParams.size === expectedQuery.size
    && Array.from(expectedQuery).every(([key, value]) => searchParams.get(key) === value)
  if (request.method !== 'GET' || pathname !== '/rest/v1/books' || !matchesQuery) {
    console.error(`Unexpected mock request: ${request.method} ${pathname}${search}`)
    response.writeHead(400, { 'content-type': 'application/json' })
      .end(JSON.stringify({ message: 'Unexpected smoke test PostgREST request' }))
    return
  }

  response.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'content-range': '0-0/*',
  }).end(JSON.stringify([book]))
})

server.listen(Number(baseUrl.port), baseUrl.hostname, () => {
  console.log(`Mock Supabase listening on ${baseUrl.origin}`)
})
