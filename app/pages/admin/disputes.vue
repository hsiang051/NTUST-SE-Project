<script setup lang="ts">
import type { AdminDisputeDetail, AdminDisputeSummary, Page, RecipientPiiContext, RecipientPiiDto, Ruling } from '#shared/types/admin'
import type { SignedUrlResult } from '#shared/types/upload'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import EvidenceViewer from '~/components/admin/EvidenceViewer.vue'
import RecipientPanel from '~/components/admin/RecipientPanel.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const RELOAD_ERROR_MESSAGE = '爭議裁決已完成，但重新載入最新資料失敗，請重新整理頁面確認，請勿重複提交。'
const requestFetch = useRequestFetch()

const items = ref<AdminDisputeSummary[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const detailLoading = ref(false)
const activeTargetId = ref<string | null>(null)
const selected = ref<AdminDisputeDetail | null>(null)
const actionPending = ref(false)
const feedback = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

let listRequestSeq = 0
let detailRequestSeq = 0

async function loadDisputes(options?: { preserveFeedback?: boolean }) {
  const seq = ++listRequestSeq
  loading.value = true
  if (!options?.preserveFeedback) errorMessage.value = null
  try {
    const result = await requestFetch<Page<AdminDisputeSummary>>('/api/admin/disputes', {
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
      : '無法載入爭議列表，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

async function fetchDisputeDetail(disputeId: string, options?: { preserveFeedback?: boolean }) {
  const seq = ++detailRequestSeq
  activeTargetId.value = disputeId
  selected.value = null
  detailLoading.value = true
  if (!options?.preserveFeedback) {
    errorMessage.value = null
    feedback.value = null
  }
  try {
    const detail = await requestFetch<AdminDisputeDetail>(`/api/admin/disputes/${disputeId}`)
    if (seq !== detailRequestSeq) return
    selected.value = detail
  }
  catch {
    if (seq !== detailRequestSeq) return
    errorMessage.value = options?.preserveFeedback
      ? RELOAD_ERROR_MESSAGE
      : '無法載入爭議詳情，請稍後重試。'
  }
  finally {
    if (seq === detailRequestSeq) detailLoading.value = false
  }
}

async function openDispute(disputeId: string) {
  if (actionPending.value) return
  await fetchDisputeDetail(disputeId)
}

async function adjudicate(disputeId: string, ruling: Ruling) {
  if (actionPending.value || detailLoading.value || selected.value?.id !== disputeId) return
  actionPending.value = true
  errorMessage.value = null
  feedback.value = null
  try {
    await requestFetch(`/api/admin/disputes/${disputeId}/adjudicate`, {
      method: 'POST',
      body: { ruling },
    })
  }
  catch {
    errorMessage.value = '裁決提交失敗，此爭議可能已被裁決或狀態已變更。'
    actionPending.value = false
    return
  }

  feedback.value = '爭議裁決已提交並留存稽核紀錄。'
  const shouldReloadDetail = activeTargetId.value === disputeId
  actionPending.value = false

  await Promise.all([
    loadDisputes({ preserveFeedback: true }),
    shouldReloadDetail ? fetchDisputeDetail(disputeId, { preserveFeedback: true }) : Promise.resolve(),
  ])
}

function loadEvidence(disputeId: string, path: string) {
  return $fetch<SignedUrlResult>('/api/uploads/signed-url', {
    query: { disputeId, path },
  })
}

function loadDisputeRecipientPii(orderId: string, context: RecipientPiiContext) {
  return $fetch<RecipientPiiDto>(`/api/admin/orders/${orderId}/recipient-pii`, {
    method: 'POST',
    body: context,
  })
}

function changePage(nextPage: number) {
  if (actionPending.value || loading.value) return
  detailRequestSeq++
  activeTargetId.value = null
  selected.value = null
  detailLoading.value = false
  feedback.value = null
  page.value = nextPage
  void loadDisputes()
}

await loadDisputes()
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <header>
      <h1 class="text-2xl font-bold text-highlighted">爭議審閱與裁決</h1>
      <p class="mt-1 text-sm text-muted">檢視買賣雙方證據與收件資訊，待裁決案件可提交買家有理或賣家有理裁決。</p>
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
      @select="openDispute"
      @page="changePage"
    />

    <p v-if="detailLoading" class="py-6 text-center text-sm text-muted">
      詳情載入中…
    </p>

    <div v-if="selected" class="space-y-6">
      <RecordDetail
        :item="selected"
        current-admin-id=""
        :pending="actionPending"
        @adjudicate="adjudicate"
      />

      <section class="grid gap-6 border-t border-default pt-5 md:grid-cols-2" aria-label="爭議證據">
        <div class="space-y-2">
          <h3 class="font-semibold">買家證據</h3>
          <EvidenceViewer
            :dispute-id="selected.id"
            :paths="selected.buyerEvidence.map(item => item.path)"
            :load="loadEvidence"
          />
        </div>
        <div class="space-y-2">
          <h3 class="font-semibold">賣家證據</h3>
          <EvidenceViewer
            :dispute-id="selected.id"
            :paths="selected.sellerEvidence.map(item => item.path)"
            :load="loadEvidence"
          />
        </div>
      </section>

      <RecipientPanel
        :order-id="selected.orderId"
        :dispute-id="selected.id"
        :load="loadDisputeRecipientPii"
      />
    </div>
  </div>
</template>
