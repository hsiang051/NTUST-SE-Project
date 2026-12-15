<script setup lang="ts">
import type { AdminListingDetail, AdminListingSummary, Page } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const RELOAD_ERROR_MESSAGE = '強制下架已完成，但重新載入最新資料失敗，請重新整理頁面確認，請勿重複提交。'
const requestFetch = useRequestFetch()

const items = ref<AdminListingSummary[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const detailLoading = ref(false)
const activeTargetId = ref<string | null>(null)
const selected = ref<AdminListingDetail | null>(null)
const actionPending = ref(false)
const feedback = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

let listRequestSeq = 0
let detailRequestSeq = 0

async function loadListings(options?: { preserveFeedback?: boolean }) {
  const seq = ++listRequestSeq
  loading.value = true
  if (!options?.preserveFeedback) errorMessage.value = null
  try {
    const result = await requestFetch<Page<AdminListingSummary>>('/api/admin/listings', {
      query: { page: page.value, pageSize: PAGE_SIZE },
    })
    if (seq !== listRequestSeq) return
    items.value = result.items
    total.value = result.total
  }
  catch {
    if (seq !== listRequestSeq) return
    errorMessage.value = options?.preserveFeedback
      ? RELOAD_ERROR_MESSAGE
      : '無法載入刊登列表，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

async function fetchListingDetail(listingId: string, options?: { preserveFeedback?: boolean }) {
  const seq = ++detailRequestSeq
  activeTargetId.value = listingId
  selected.value = null
  detailLoading.value = true
  if (!options?.preserveFeedback) {
    errorMessage.value = null
    feedback.value = null
  }
  try {
    const detail = await requestFetch<AdminListingDetail>(`/api/admin/listings/${listingId}`)
    if (seq !== detailRequestSeq) return
    selected.value = detail
  }
  catch {
    if (seq !== detailRequestSeq) return
    errorMessage.value = options?.preserveFeedback
      ? RELOAD_ERROR_MESSAGE
      : '無法載入刊登詳情，請稍後重試。'
  }
  finally {
    if (seq === detailRequestSeq) detailLoading.value = false
  }
}

async function openListing(listingId: string) {
  if (actionPending.value) return
  await fetchListingDetail(listingId)
}

async function forceDelist(listingId: string) {
  if (actionPending.value || detailLoading.value || selected.value?.id !== listingId) return
  actionPending.value = true
  errorMessage.value = null
  feedback.value = null
  try {
    await requestFetch(`/api/admin/listings/${listingId}/force-delist`, { method: 'POST' })
  }
  catch {
    errorMessage.value = '強制下架失敗，該刊登可能已非在售狀態。'
    actionPending.value = false
    return
  }

  feedback.value = '刊登已強制下架並留存稽核紀錄。'
  const shouldReloadDetail = activeTargetId.value === listingId
  actionPending.value = false

  await Promise.all([
    loadListings({ preserveFeedback: true }),
    shouldReloadDetail ? fetchListingDetail(listingId, { preserveFeedback: true }) : Promise.resolve(),
  ])
}

function changePage(nextPage: number) {
  if (actionPending.value || loading.value) return
  detailRequestSeq++
  activeTargetId.value = null
  selected.value = null
  detailLoading.value = false
  feedback.value = null
  page.value = nextPage
  void loadListings()
}

await loadListings()
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <header>
      <h1 class="text-2xl font-bold text-highlighted">刊登管理</h1>
      <p class="mt-1 text-sm text-muted">檢視全部狀態刊登與實拍照片，僅在售刊登可執行強制下架。</p>
    </header>

    <p v-if="feedback" role="status" class="rounded-md border border-success/40 bg-success/10 p-3 text-sm text-success">
      {{ feedback }}
    </p>
    <p v-if="errorMessage" role="alert" class="rounded-md border border-error/40 bg-error/10 p-3 text-sm text-error">
      {{ errorMessage }}
    </p>

    <RecordTable
      :items="items"
      :page="page"
      :page-size="PAGE_SIZE"
      :total="total"
      :pending="loading"
      :disabled="actionPending"
      @select="openListing"
      @page="changePage"
    />

    <p v-if="detailLoading" class="py-6 text-center text-sm text-muted">
      詳情載入中…
    </p>

    <RecordDetail
      v-if="selected"
      :item="selected"
      current-admin-id=""
      :pending="actionPending"
      @force-delist="forceDelist"
    />
  </div>
</template>
