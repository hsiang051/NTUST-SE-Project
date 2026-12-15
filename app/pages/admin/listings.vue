<script setup lang="ts">
import type { AdminListingDetail, AdminListingSummary, Page } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const requestFetch = useRequestFetch()

const items = ref<AdminListingSummary[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const selected = ref<AdminListingDetail | null>(null)
const actionPending = ref(false)
const feedback = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

let listRequestSeq = 0
let detailRequestSeq = 0

async function loadListings() {
  const seq = ++listRequestSeq
  loading.value = true
  errorMessage.value = null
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
    errorMessage.value = '無法載入刊登列表，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

async function openListing(listingId: string) {
  const seq = ++detailRequestSeq
  errorMessage.value = null
  feedback.value = null
  try {
    const detail = await requestFetch<AdminListingDetail>(`/api/admin/listings/${listingId}`)
    if (seq !== detailRequestSeq) return
    selected.value = detail
  }
  catch {
    if (seq !== detailRequestSeq) return
    errorMessage.value = '無法載入刊登詳情，請稍後重試。'
  }
}

async function forceDelist(listingId: string) {
  actionPending.value = true
  errorMessage.value = null
  feedback.value = null
  try {
    await requestFetch(`/api/admin/listings/${listingId}/force-delist`, { method: 'POST' })
    await Promise.all([loadListings(), openListing(listingId)])
    feedback.value = '刊登已強制下架並留存稽核紀錄。'
  }
  catch {
    errorMessage.value = '強制下架失敗，該刊登可能已非在售狀態。'
  }
  finally {
    actionPending.value = false
  }
}

function changePage(nextPage: number) {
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
      @select="openListing"
      @page="changePage"
    />

    <RecordDetail
      v-if="selected"
      :item="selected"
      current-admin-id=""
      :pending="actionPending"
      @force-delist="forceDelist"
    />
  </div>
</template>
