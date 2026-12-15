<script setup lang="ts">
import type { AuditLogDto, Page } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const requestFetch = useRequestFetch()

const items = ref<AuditLogDto[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const errorMessage = ref<string | null>(null)

let listRequestSeq = 0

async function loadAuditLogs() {
  const seq = ++listRequestSeq
  loading.value = true
  errorMessage.value = null
  try {
    const result = await requestFetch<Page<AuditLogDto>>('/api/admin/audit-logs', {
      query: { page: page.value, pageSize: PAGE_SIZE },
    })
    if (seq !== listRequestSeq) return
    items.value = result.items
    total.value = result.total
  }
  catch {
    if (seq !== listRequestSeq) return
    errorMessage.value = '無法載入稽核紀錄，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

function changePage(nextPage: number) {
  if (loading.value) return
  page.value = nextPage
  void loadAuditLogs()
}

await loadAuditLogs()
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <header>
      <h1 class="text-2xl font-bold text-highlighted">永久稽核紀錄</h1>
      <p class="mt-1 text-sm text-muted">依建立時間由新到舊排序（台北時間），紀錄永久保留且不可竄改。</p>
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
      @page="changePage"
    />
  </div>
</template>
