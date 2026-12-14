<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import type { LocationQuery } from 'vue-router'
import type { BrowseSearchDto, BrowseSearchQuery } from '#shared/types/browse'
import { BROWSE_MAX_PAGE } from '#shared/constants/browse'
import { BOOK_CATEGORIES, BOOK_CATEGORY_LABELS } from '#shared/constants/listing'
import { BrowseSearchQuerySchema } from '#shared/schemas/browse.schema'

const route = useRoute()
const form = useTemplateRef('searchForm')
const state = reactive({ q: '', category: '', minPrice: '', maxPrice: '' })

function queryText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function syncForm(query: LocationQuery) {
  state.q = queryText(query.q)
  state.category = queryText(query.category)
  state.minPrice = queryText(query.minPrice)
  state.maxPrice = queryText(query.maxPrice)
}

watch(() => route.query, syncForm, { immediate: true })

const { data, status, error, refresh } = await useFetch<BrowseSearchDto>('/api/books', {
  query: computed(() => route.query),
})

const page = computed(() => data.value?.page ?? 1)
const canGoBack = computed(() => page.value > 1)
const canGoForward = computed(() => data.value?.hasNext && page.value < BROWSE_MAX_PAGE)
const canClear = computed(() => Object.keys(route.query).length > 0 || Object.values(state).some(Boolean))

function submit({ data: { q, category, minPrice, maxPrice } }: FormSubmitEvent<BrowseSearchQuery>) {
  return navigateTo({ path: '/', query: { q, category, minPrice, maxPrice } })
}

function clearFilters() {
  syncForm({})
  form.value?.clear()
  return navigateTo('/')
}

function pageLink(nextPage: number) {
  return { path: '/', query: { ...route.query, page: nextPage === 1 ? undefined : nextPage } }
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-9">
    <header class="space-y-2 border-b border-default pb-5">
      <h1 class="font-serif text-3xl font-semibold tracking-tight sm:text-5xl">
        二手書交易平台
      </h1>
      <p class="text-sm text-muted">
        依書名、作者或 ISBN 尋找在售書籍。
      </p>
    </header>

    <UForm
      ref="searchForm"
      :state="state"
      :schema="BrowseSearchQuerySchema"
      aria-label="搜尋與篩選"
      class="grid gap-4 rounded-xl border border-default bg-elevated/45 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-6"
      @submit="submit"
    >
      <UFormField
        name="q"
        label="搜尋關鍵字"
        help="ISBN 正規化支援含連字號的 ISBN-10 與 ISBN-13。"
        class="min-w-0 sm:col-span-2 lg:col-span-3"
      >
        <UInput v-model="state.q" name="q" size="lg" placeholder="書名、作者或 ISBN" class="w-full" />
      </UFormField>

      <UFormField v-slot="{ error: categoryError }" name="category" class="min-w-0">
        <label for="browse-category" class="mb-1.5 block text-sm font-medium">分類</label>
        <select
          id="browse-category"
          v-model="state.category"
          name="category"
          :aria-invalid="Boolean(categoryError)"
          class="min-h-10 w-full rounded-md border border-accented bg-default px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-primary"
        >
          <option value="">
            全部分類
          </option>
          <option v-for="category in BOOK_CATEGORIES" :key="category" :value="category">
            {{ BOOK_CATEGORY_LABELS[category] }}
          </option>
        </select>
      </UFormField>

      <UFormField name="minPrice" label="最低價格" class="min-w-0">
        <UInput v-model="state.minPrice" name="minPrice" inputmode="numeric" size="lg" placeholder="不限" class="w-full" />
      </UFormField>
      <UFormField name="maxPrice" label="最高價格" class="min-w-0">
        <UInput v-model="state.maxPrice" name="maxPrice" inputmode="numeric" size="lg" placeholder="不限" class="w-full" />
      </UFormField>

      <div class="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6">
        <UButton type="submit" size="lg">
          搜尋
        </UButton>
        <UButton
          v-if="canClear"
          type="button"
          size="lg"
          color="neutral"
          variant="ghost"
          @click="clearFilters"
        >
          清除條件
        </UButton>
      </div>
    </UForm>

    <section aria-labelledby="browse-results" :aria-busy="status === 'pending'" class="space-y-4">
      <h2 id="browse-results" class="text-xl font-semibold">
        在售書籍
      </h2>

      <p v-if="status === 'pending'" role="status" class="rounded-xl border border-default p-5 text-muted">
        正在載入書籍…
      </p>
      <div v-else-if="error" role="alert" class="space-y-3 rounded-xl border border-default p-5">
        <p>{{ error.statusCode === 400 ? '請檢查搜尋條件。' : '暫時無法載入書籍資料，請稍後再試。' }}</p>
        <UButton v-if="error.statusCode !== 400" type="button" color="neutral" variant="outline" @click="refresh()">
          重新載入
        </UButton>
      </div>
      <template v-else-if="data">
        <p v-if="data.books.length === 0" role="status" class="rounded-xl border border-default p-5 text-muted">
          沒有符合條件的書籍
        </p>
        <ul v-else class="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <li v-for="book in data.books" :key="book.id" class="min-w-0">
            <NuxtLink
              :to="`/books/${book.id}`"
              class="group block h-full overflow-hidden rounded-xl border border-default bg-default transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
              <BrowseBookCover :title="book.title" :cover-url="book.coverUrl" class="mx-auto w-full max-w-60" />
              <div class="space-y-1 border-t border-default px-4 py-3">
                <p class="text-xs font-medium text-primary">
                  {{ BOOK_CATEGORY_LABELS[book.category] }}
                </p>
                <h3 class="font-semibold wrap-anywhere group-hover:underline">
                  {{ book.title }}
                </h3>
                <p class="text-sm wrap-anywhere text-muted">
                  {{ book.author }}
                </p>
              </div>
            </NuxtLink>
          </li>
        </ul>

        <nav
          v-if="canGoBack || canGoForward"
          aria-label="書籍分頁"
          class="flex flex-wrap items-center gap-2 border-t border-default pt-4"
        >
          <UButton v-if="canGoBack" :to="pageLink(page - 1)" color="neutral" variant="outline">
            上一頁
          </UButton>
          <span class="px-2 text-sm text-muted" aria-current="page">第 {{ page }} 頁</span>
          <UButton v-if="canGoForward" :to="pageLink(page + 1)" color="neutral" variant="outline">
            下一頁
          </UButton>
        </nav>
      </template>
    </section>
  </div>
</template>
