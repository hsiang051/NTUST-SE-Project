<script setup lang="ts">
import { LISTING_STATUSES } from '#shared/constants/listing'
import type { ListingDto, ListingStatus } from '#shared/types/listing'
import ListingStatusBadge from '~/components/listing/ListingStatusBadge.vue'
import {
  extractListingApiError,
  listingPrice,
  listingStatusLabel,
  listingTimestamp,
} from '~/utils/listing-display'

definePageMeta({
  middleware: ['auth'],
})

const requestFetch = useRequestFetch()

const listings = ref<ListingDto[]>([])
const statusFilter = ref<ListingStatus | ''>('')
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const actionError = ref<string | null>(null)
const confirmingDelistId = ref<string | null>(null)
const delistingId = ref<string | null>(null)

const filteredListings = computed(() =>
  statusFilter.value
    ? listings.value.filter(item => item.status === statusFilter.value)
    : listings.value,
)

let latestLoadId = 0

watch(statusFilter, () => {
  confirmingDelistId.value = null
})

onBeforeUnmount(() => {
  latestLoadId += 1
})

async function loadListings() {
  const loadId = ++latestLoadId
  loading.value = true
  errorMessage.value = null
  try {
    const result = await requestFetch<ListingDto[]>('/api/listings', { retry: 0 })
    if (loadId !== latestLoadId) {
      return
    }
    listings.value = result
  }
  catch (err) {
    if (loadId !== latestLoadId) {
      return
    }
    errorMessage.value = extractListingApiError(err, '無法載入刊登列表，請稍後再試')
  }
  finally {
    if (loadId === latestLoadId) {
      loading.value = false
    }
  }
}

async function handleDelist(listingId: string) {
  if (delistingId.value) {
    return
  }

  delistingId.value = listingId
  actionError.value = null
  try {
    const updated = await $fetch<ListingDto>(`/api/listings/${listingId}/delist`, {
      method: 'POST',
    })
    listings.value = listings.value.map(item => (item.id === updated.id ? updated : item))
    confirmingDelistId.value = null
  }
  catch (err) {
    actionError.value = extractListingApiError(err, '下架刊登失敗，請稍後再試')
  }
  finally {
    delistingId.value = null
  }
}

await loadListings()
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-6">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div class="space-y-1">
        <h1 class="text-2xl font-bold text-highlighted">
          我的二手書刊登
        </h1>
        <p class="text-sm text-muted">
          管理您的上架書籍、編輯價格書況或調整上下架狀態。
        </p>
      </div>

      <NuxtLink
        to="/listings/new"
        class="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted hover:opacity-90"
      >
        新增刊登
      </NuxtLink>
    </header>

    <div class="flex flex-wrap items-center gap-3">
      <label for="listing-status-filter" class="text-sm font-medium text-highlighted">
        狀態篩選
      </label>
      <select
        id="listing-status-filter"
        v-model="statusFilter"
        name="status"
        class="rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
      >
        <option value="">
          全部狀態
        </option>
        <option v-for="option in LISTING_STATUSES" :key="option" :value="option">
          {{ listingStatusLabel(option) }}
        </option>
      </select>
    </div>

    <p v-if="errorMessage" role="alert" class="rounded-md border border-error/40 bg-error/5 p-3 text-sm text-error">
      {{ errorMessage }}
    </p>
    <p v-else-if="actionError" role="alert" class="rounded-md border border-error/40 bg-error/5 p-3 text-sm text-error">
      {{ actionError }}
    </p>

    <p v-if="loading" class="text-sm text-muted">
      正在載入刊登列表…
    </p>

    <p v-else-if="filteredListings.length === 0" class="rounded-lg border border-default p-6 text-center text-sm text-muted">
      目前沒有符合條件的刊登。
    </p>

    <ul v-else class="space-y-3">
      <li
        v-for="item in filteredListings"
        :key="item.id"
        class="rounded-lg border border-default bg-default p-4"
      >
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2.5">
              <NuxtLink
                :to="`/listings/${item.id}`"
                class="text-base font-semibold text-highlighted hover:text-primary hover:underline"
              >
                {{ item.book.title }}
              </NuxtLink>
              <ListingStatusBadge :status="item.status" />
            </div>

            <p class="text-sm text-muted">
              {{ item.book.author }}
              <span v-if="item.book.edition"> · {{ item.book.edition }}</span>
            </p>

            <p class="text-sm font-medium text-highlighted">
              {{ listingPrice(item.price) }}
            </p>

            <p class="text-xs text-muted">
              建立於 {{ listingTimestamp(item.createdAt) }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <NuxtLink
              :to="`/listings/${item.id}`"
              class="rounded-md border border-default px-3 py-1.5 text-xs font-medium text-highlighted hover:bg-muted/50"
            >
              查看與管理
            </NuxtLink>

            <template v-if="item.status === 'ACTIVE'">
              <button
                v-if="confirmingDelistId !== item.id"
                type="button"
                class="rounded-md border border-warning/50 px-3 py-1.5 text-xs font-medium text-warning hover:bg-warning/10"
                @click="confirmingDelistId = item.id"
              >
                下架
              </button>

              <template v-else>
                <button
                  type="button"
                  :disabled="delistingId === item.id"
                  class="rounded-md bg-warning px-3 py-1.5 text-xs font-medium text-inverted disabled:opacity-50"
                  @click="handleDelist(item.id)"
                >
                  確認下架
                </button>
                <button
                  type="button"
                  :disabled="delistingId === item.id"
                  class="rounded-md border border-default px-3 py-1.5 text-xs text-muted"
                  @click="confirmingDelistId = null"
                >
                  取消
                </button>
              </template>
            </template>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>
