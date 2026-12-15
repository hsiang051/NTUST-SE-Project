<script setup lang="ts">
import type { DeadlineSettings } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const requestFetch = useRequestFetch()
const settings = ref<DeadlineSettings | null>(null)
const errorMessage = ref<string | null>(null)

const cards = [
  { to: '/admin/users', title: '使用者管理', description: '查閱會員列表與詳情，執行停用、恢復與指定管理員。' },
  { to: '/admin/listings', title: '刊登管理', description: '檢視全部狀態刊登與實拍照片，強制下架違規在售刊登。' },
  { to: '/admin/orders', title: '訂單查閱', description: '唯讀查閱全部訂單與物流狀態，依情境顯式查閱收件資訊。' },
  { to: '/admin/disputes', title: '爭議裁決', description: '審閱買賣雙方證據與收件資訊，提交最終爭議裁決。' },
  { to: '/admin/settings', title: '期限設定', description: '調整出貨、確認收貨與評價期限，僅套用於尚未開始計時之階段。' },
  { to: '/admin/audit-logs', title: '稽核紀錄', description: '查閱永久保留且不可竄改的管理操作與個資查閱紀錄。' },
] as const

try {
  settings.value = await requestFetch<DeadlineSettings>('/api/admin/settings/deadlines')
}
catch {
  errorMessage.value = '無法載入目前交易期限設定，請稍後重試。'
}
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <header>
      <h1 class="text-2xl font-bold text-highlighted">
        管理後台總覽
      </h1>
      <p class="mt-1 text-sm text-muted">
        檢視全站交易期限設定，或進入各管理分區處理使用者、刊登、訂單、爭議與稽核紀錄。
      </p>
    </header>

    <p v-if="errorMessage" role="alert" class="rounded-md border border-error/40 bg-error/10 p-3 text-sm text-error">
      {{ errorMessage }}
    </p>

    <section v-if="settings" aria-label="現行交易期限" class="grid gap-4 sm:grid-cols-3">
      <div class="rounded-lg border border-default p-4">
        <p class="text-sm text-muted">出貨期限</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums text-highlighted">{{ settings.shipDeadlineHours }} 小時</p>
      </div>
      <div class="rounded-lg border border-default p-4">
        <p class="text-sm text-muted">確認收貨期限</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums text-highlighted">{{ settings.confirmDeadlineHours }} 小時</p>
      </div>
      <div class="rounded-lg border border-default p-4">
        <p class="text-sm text-muted">評價期限</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums text-highlighted">{{ settings.reviewDeadlineHours }} 小時</p>
      </div>
    </section>

    <section aria-label="管理分區" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <NuxtLink
        v-for="card in cards"
        :key="card.to"
        :to="card.to"
        class="rounded-lg border border-default p-5 transition hover:bg-elevated focus-visible:outline-primary"
      >
        <h2 class="font-semibold text-highlighted">{{ card.title }}</h2>
        <p class="mt-2 text-sm text-muted">{{ card.description }}</p>
      </NuxtLink>
    </section>
  </div>
</template>
