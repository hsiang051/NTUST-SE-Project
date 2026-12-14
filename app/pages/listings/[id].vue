<script setup lang="ts">
import { ListingIdSchema } from '#shared/schemas/listing.schema'
import type { EditListingInput, ListingDto, RelistListingInput } from '#shared/types/listing'
import ListingPublishForm from '~/components/listing/ListingPublishForm.vue'
import ListingStatusBadge from '~/components/listing/ListingStatusBadge.vue'
import {
  extractListingApiError,
  listingCategoryLabel,
  listingPrice,
  listingTimestamp,
} from '~/utils/listing-display'

definePageMeta({
  middleware: ['auth'],
})

const route = useRoute()
const requestFetch = useRequestFetch()

const validListingId = computed(() => {
  const rawListingId = Array.isArray(route.params.id) ? route.params.id[0] : route.params.id
  const parsedId = ListingIdSchema.safeParse({ id: rawListingId })
  return parsedId.success ? parsedId.data.id : null
})

const listing = ref<ListingDto | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(validListingId.value ? null : '刊登編號格式不正確')
const actionError = ref<string | null>(null)
const pendingAction = ref<'EDIT' | 'DELIST' | 'RELIST' | null>(null)
const confirmingDelist = ref(false)
const inactiveFormMode = ref<'edit' | 'relist'>('edit')
let latestLoadId = 0

onBeforeUnmount(() => {
  latestLoadId += 1
})

async function loadDetail() {
  const loadId = ++latestLoadId
  const id = validListingId.value
  confirmingDelist.value = false
  inactiveFormMode.value = 'edit'
  actionError.value = null

  if (!id) {
    listing.value = null
    loadError.value = '刊登編號格式不正確'
    loading.value = false
    return
  }

  loading.value = true
  loadError.value = null
  try {
    const result = await requestFetch<ListingDto>(`/api/listings/${id}`, { retry: 0 })
    if (loadId !== latestLoadId) {
      return
    }
    listing.value = result
  }
  catch (err) {
    if (loadId !== latestLoadId) {
      return
    }
    listing.value = null
    loadError.value = extractListingApiError(err, '無法載入刊登詳情')
  }
  finally {
    if (loadId === latestLoadId) {
      loading.value = false
    }
  }
}

watch(validListingId, (next, prev) => {
  if (next !== prev) {
    void loadDetail()
  }
})

watch(inactiveFormMode, () => {
  actionError.value = null
})

async function handleEdit(payload: EditListingInput) {
  const id = validListingId.value
  if (!id || pendingAction.value) {
    return
  }

  pendingAction.value = 'EDIT'
  actionError.value = null
  try {
    listing.value = await $fetch<ListingDto>(`/api/listings/${id}`, {
      method: 'PATCH',
      body: payload,
    })
  }
  catch (err) {
    actionError.value = extractListingApiError(err, '更新刊登失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

async function handleDelist() {
  const id = validListingId.value
  if (!id || pendingAction.value) {
    return
  }

  pendingAction.value = 'DELIST'
  actionError.value = null
  try {
    listing.value = await $fetch<ListingDto>(`/api/listings/${id}/delist`, {
      method: 'POST',
    })
    confirmingDelist.value = false
    inactiveFormMode.value = 'edit'
  }
  catch (err) {
    actionError.value = extractListingApiError(err, '下架刊登失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

async function handleRelist(payload: RelistListingInput) {
  const id = validListingId.value
  if (!id || pendingAction.value) {
    return
  }

  pendingAction.value = 'RELIST'
  actionError.value = null
  try {
    listing.value = await $fetch<ListingDto>(`/api/listings/${id}/relist`, {
      method: 'POST',
      body: payload,
    })
    inactiveFormMode.value = 'edit'
  }
  catch (err) {
    actionError.value = extractListingApiError(err, '重新上架失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

await loadDetail()
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="space-y-1">
        <h1 class="text-2xl font-bold text-highlighted">
          刊登管理詳情
        </h1>
        <p class="text-sm text-muted">
          檢視刊登狀態、編輯價格與書況或執行上下架操作。
        </p>
      </div>

      <NuxtLink to="/listings" class="text-sm font-medium text-primary hover:underline">
        返回我的刊登
      </NuxtLink>
    </header>

    <p v-if="loadError" role="alert" class="rounded-md border border-error/40 bg-error/5 p-3 text-sm text-error">
      {{ loadError }}
    </p>

    <p v-else-if="loading || !listing" class="text-sm text-muted">
      正在載入刊登詳情…
    </p>

    <template v-else>
      <UCard>
        <div class="space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2.5">
                <h2 class="text-xl font-semibold text-highlighted">
                  {{ listing.book.title }}
                </h2>
                <ListingStatusBadge :status="listing.status" />
              </div>
              <p class="text-sm text-muted">
                作者：{{ listing.book.author }}
              </p>
            </div>

            <p class="text-lg font-bold text-highlighted">
              {{ listingPrice(listing.price) }}
            </p>
          </div>

          <dl class="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt class="text-xs text-muted">
                ISBN
              </dt>
              <dd>{{ listing.book.isbn || '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted">
                分類
              </dt>
              <dd>{{ listingCategoryLabel(listing.book.category) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted">
                出版社
              </dt>
              <dd>{{ listing.book.publisher || '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted">
                版次
              </dt>
              <dd>{{ listing.book.edition || '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted">
                建立時間
              </dt>
              <dd>{{ listingTimestamp(listing.createdAt) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted">
                最後更新
              </dt>
              <dd>{{ listingTimestamp(listing.updatedAt) }}</dd>
            </div>
          </dl>

          <div class="space-y-1">
            <p class="text-xs text-muted">
              書況說明
            </p>
            <p class="whitespace-pre-line text-sm text-highlighted">
              {{ listing.conditionDescription }}
            </p>
          </div>

          <div v-if="listing.photos.length > 0" class="flex flex-wrap gap-2">
            <img
              v-for="(photo, idx) in listing.photos"
              :key="photo.path"
              :src="photo.url"
              :alt="`刊登照片 ${idx + 1}`"
              class="h-20 w-20 rounded border border-default object-cover"
            >
          </div>
        </div>
      </UCard>

      <template v-if="listing.status === 'ACTIVE'">
        <UCard>
          <div class="space-y-4">
            <h3 class="text-base font-semibold text-highlighted">
              編輯刊登內容
            </h3>
            <ListingPublishForm
              mode="edit"
              :initial-listing="listing"
              :pending="pendingAction !== null"
              :error-message="actionError"
              @submit-edit="handleEdit"
            />
          </div>
        </UCard>

        <UCard>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-1">
              <h3 class="text-base font-semibold text-highlighted">
                下架刊登
              </h3>
              <p class="text-xs text-muted">
                下架後買家將無法瀏覽或下單，您可隨時重新上架。
              </p>
            </div>

            <div class="flex items-center gap-2">
              <button
                v-if="!confirmingDelist"
                type="button"
                :disabled="pendingAction !== null"
                class="rounded-md border border-warning/50 px-3 py-1.5 text-sm font-medium text-warning hover:bg-warning/10"
                @click="confirmingDelist = true"
              >
                下架刊登
              </button>

              <template v-else>
                <button
                  type="button"
                  :disabled="pendingAction !== null"
                  class="rounded-md bg-warning px-3 py-1.5 text-sm font-medium text-inverted disabled:opacity-50"
                  @click="handleDelist"
                >
                  確認下架
                </button>
                <button
                  type="button"
                  :disabled="pendingAction !== null"
                  class="rounded-md border border-default px-3 py-1.5 text-sm text-muted"
                  @click="confirmingDelist = false"
                >
                  取消
                </button>
              </template>
            </div>
          </div>
        </UCard>
      </template>

      <template v-else-if="listing.status === 'INACTIVE'">
        <UCard>
          <div class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <h3 class="text-base font-semibold text-highlighted">
                {{ inactiveFormMode === 'relist' ? '重新上架刊登' : '編輯已下架刊登' }}
              </h3>

              <button
                v-if="inactiveFormMode === 'edit'"
                type="button"
                :disabled="pendingAction !== null"
                class="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-inverted disabled:opacity-50"
                @click="inactiveFormMode = 'relist'"
              >
                重新上架
              </button>

              <button
                v-else
                type="button"
                :disabled="pendingAction !== null"
                class="rounded-md border border-default px-3 py-1.5 text-sm text-muted disabled:opacity-50"
                @click="inactiveFormMode = 'edit'"
              >
                返回編輯
              </button>
            </div>

            <ListingPublishForm
              :mode="inactiveFormMode"
              :initial-listing="listing"
              :pending="pendingAction !== null"
              :error-message="actionError"
              @submit-edit="handleEdit"
              @submit-relist="handleRelist"
            />
          </div>
        </UCard>
      </template>

      <UCard v-else>
        <p class="text-sm text-muted">
          目前刊登狀態為「{{ listing.status === 'LOCKED' ? '交易進行中' : '已售出' }}」，此狀態僅供唯讀檢視，無法編輯、下架或重新上架。
        </p>
      </UCard>
    </template>
  </div>
</template>
