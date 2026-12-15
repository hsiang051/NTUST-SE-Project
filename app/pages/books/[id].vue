<script setup lang="ts">
import type { UserProfileDto } from '#shared/types/account'
import type { BookDetailDto } from '#shared/types/browse'
import { BOOK_CATEGORY_LABELS } from '#shared/constants/listing'

const route = useRoute()
const bookId = computed(() => String(route.params.id ?? ''))
const [{ data, status, error, refresh }, { data: viewer, error: viewerError, refresh: refreshViewer }] = await Promise.all([
  useFetch<BookDetailDto>(() => `/api/books/${encodeURIComponent(bookId.value)}`),
  useFetch<UserProfileDto>('/api/auth/me', {
    key: 'browse-viewer',
    pick: ['id', 'isEmailVerified'],
    retry: 0,
  }),
])

function retryDetail() {
  const viewerRequest = viewerError.value?.statusCode === 500 ? refreshViewer() : undefined
  return Promise.all([refresh(), viewerRequest])
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-6">
    <UButton to="/" variant="link" color="neutral" class="-ml-2.5">
      返回書籍搜尋
    </UButton>

    <p v-if="status === 'pending'" role="status" class="rounded-xl border border-default p-5 text-muted">
      正在載入書籍…
    </p>
    <div v-else-if="error" role="alert" class="space-y-3 rounded-xl border border-default p-5">
      <h1 class="text-xl font-semibold">
        {{ error.statusCode === 404 ? '找不到可瀏覽的書籍' : '無法載入書籍' }}
      </h1>
      <UButton v-if="error.statusCode === 500" type="button" color="neutral" variant="outline" @click="retryDetail()">
        重新載入
      </UButton>
    </div>
    <template v-else-if="data">
      <header class="grid gap-5 rounded-xl border border-default bg-elevated/45 p-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:p-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <BrowseBookCover
          :title="data.book.title"
          :cover-url="data.book.coverUrl"
          class="w-full max-w-52 overflow-hidden rounded-lg"
        />
        <div class="min-w-0 space-y-2 self-center">
          <p class="text-sm font-medium text-primary">
            {{ BOOK_CATEGORY_LABELS[data.book.category] }}
          </p>
          <h1 class="font-serif text-3xl font-semibold wrap-anywhere sm:text-4xl">
            {{ data.book.title }}
          </h1>
          <p class="wrap-anywhere text-muted">
            {{ data.book.author }}
          </p>
          <dl
            v-if="data.book.isbn || data.book.publisher || data.book.edition"
            class="mt-4 grid gap-2 border-t border-default pt-3 text-sm"
          >
            <div v-if="data.book.isbn" class="flex flex-wrap gap-x-3">
              <dt class="text-muted">
                ISBN
              </dt>
              <dd>{{ data.book.isbn }}</dd>
            </div>
            <div v-if="data.book.publisher" class="flex flex-wrap gap-x-3">
              <dt class="text-muted">
                出版社
              </dt>
              <dd class="wrap-anywhere">
                {{ data.book.publisher }}
              </dd>
            </div>
            <div v-if="data.book.edition" class="flex flex-wrap gap-x-3">
              <dt class="text-muted">
                版次
              </dt>
              <dd class="wrap-anywhere">
                {{ data.book.edition }}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <section aria-labelledby="active-listings" class="space-y-4">
        <h2 id="active-listings" class="text-xl font-semibold">
          在售刊登
        </h2>
        <ul class="grid items-start gap-4 lg:grid-cols-2">
          <li v-for="listing in data.listings" :key="listing.id" class="min-w-0">
            <BrowseListingCard
              :listing="listing"
              :book-title="data.book.title"
              :viewer="viewer ?? null"
              :is-guest="viewerError?.statusCode === 401"
            />
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
