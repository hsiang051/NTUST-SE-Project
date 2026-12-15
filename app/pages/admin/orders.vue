<script setup lang="ts">
import type { AdminOrderSummary, MaskedOrderDetail, Page, RecipientPiiContext, RecipientPiiDto } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import RecipientPanel from '~/components/admin/RecipientPanel.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const requestFetch = useRequestFetch()

const items = ref<AdminOrderSummary[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const detailLoading = ref(false)
const selected = ref<MaskedOrderDetail | null>(null)
const errorMessage = ref<string | null>(null)

let listRequestSeq = 0
let detailRequestSeq = 0

async function loadOrders() {
  const seq = ++listRequestSeq
  loading.value = true
  errorMessage.value = null
  try {
    const result = await requestFetch<Page<AdminOrderSummary>>('/api/admin/orders', {
      query: { page: page.value, pageSize: PAGE_SIZE },
    })
    if (seq !== listRequestSeq) return
    items.value = result.items
    total.value = result.total
  }
  catch {
    if (seq !== listRequestSeq) return
    errorMessage.value = '無法載入訂單列表，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

async function openOrder(orderId: string) {
  const seq = ++detailRequestSeq
  selected.value = null
  detailLoading.value = true
  errorMessage.value = null
  try {
    const detail = await requestFetch<MaskedOrderDetail>(`/api/admin/orders/${orderId}`)
    if (seq !== detailRequestSeq) return
    selected.value = detail
  }
  catch {
    if (seq !== detailRequestSeq) return
    errorMessage.value = '無法載入訂單詳情，請稍後重試。'
  }
  finally {
    if (seq === detailRequestSeq) detailLoading.value = false
  }
}

function loadOrderRecipientPii(orderId: string, context: RecipientPiiContext) {
  return $fetch<RecipientPiiDto>(`/api/admin/orders/${orderId}/recipient-pii`, {
    method: 'POST',
    body: context,
  })
}

function changePage(nextPage: number) {
  if (loading.value) return
  detailRequestSeq++
  selected.value = null
  detailLoading.value = false
  page.value = nextPage
  void loadOrders()
}

await loadOrders()
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <header>
      <h1 class="text-2xl font-bold text-highlighted">訂單查閱</h1>
      <p class="mt-1 text-sm text-muted">後台訂單詳情為唯讀且預設遮罩收件個資，僅於顯式查閱時記錄稽核並顯示。</p>
    </header>

    <p v-if="errorMessage" role="alert" class="rounded-md border border-error/40 bg-error/10 p-3 text-sm text-error">
      {{ errorMessage }}
    </p>

    <RecordTable
      :items="items"
      :page="page"
      :page-size="PAGE_SIZE"
      :total="total"
      :pending="loading"
      @select="openOrder"
      @page="changePage"
    />

    <p v-if="detailLoading" class="py-6 text-center text-sm text-muted">
      詳情載入中…
    </p>

    <div v-if="selected" class="space-y-4">
      <RecordDetail :item="selected" current-admin-id="" />
      <RecipientPanel :order-id="selected.id" :load="loadOrderRecipientPii" />
    </div>
  </div>
</template>
