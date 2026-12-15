<script setup lang="ts">
import type { AdminRow } from '~/utils/admin-display'
import { adminPrice, adminStatus, adminTimestamp } from '~/utils/admin-display'

const props = defineProps<{
  items: AdminRow[]
  page: number
  pageSize: number
  total: number
  pending?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ select: [id: string], page: [page: number] }>()
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const isAudit = computed(() => props.items[0] && 'actionType' in props.items[0])

function selectRow(id: string) {
  if (!props.pending && !props.disabled) emit('select', id)
}

function selectPage(nextPage: number) {
  if (!props.pending && !props.disabled && nextPage >= 1 && nextPage <= pages.value) {
    emit('page', nextPage)
  }
}
</script>

<template>
  <section class="space-y-4" :aria-busy="pending || disabled">
    <p v-if="pending" class="py-8 text-center text-muted" role="status">資料載入中…</p>
    <p v-else-if="!items.length" class="py-8 text-center text-muted" role="status">目前沒有資料</p>
    <div v-else class="overflow-x-auto rounded-lg border border-default" tabindex="0" role="region" aria-label="管理資料">
      <table class="w-full text-left text-sm" :class="{ 'max-sm:block': !isAudit }">
        <thead class="bg-muted text-muted" :class="{ 'max-sm:sr-only': !isAudit }">
          <tr class="*:whitespace-nowrap *:px-4 *:py-3 *:font-medium">
            <th scope="col">{{ isAudit ? '操作類型與操作者' : '名稱與編號' }}</th>
            <th scope="col">{{ isAudit ? '操作對象' : '狀態' }}</th>
            <th scope="col">時間（台北）</th>
            <th scope="col">{{ isAudit ? '稽核內容' : '操作' }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-default" :class="{ 'max-sm:block': !isAudit }">
          <tr
            v-for="row in items" :key="row.id" class="align-top"
            :class="isAudit
              ? '*:p-4'
              : 'max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-3 max-sm:p-3 sm:*:p-4'"
          >
            <template v-if="'actionType' in row">
              <td>{{ row.actionType }}<div class="mt-1 text-xs text-muted">{{ row.operatorId }}</div></td>
              <td>{{ row.targetEntity }}<div class="mt-1 text-xs text-muted">{{ row.targetId }}</div></td>
              <td class="whitespace-nowrap tabular-nums">{{ adminTimestamp(row.createdAt) }}</td>
              <td>
                <details class="min-w-24">
                  <summary class="cursor-pointer text-primary">異動紀錄</summary>
                  <dl class="mt-2 min-w-44 space-y-1 wrap-anywhere">
                    <dt class="font-medium">異動前</dt><dd>{{ row.previousState ? JSON.stringify(row.previousState) : '—' }}</dd>
                    <dt class="font-medium">異動後</dt><dd>{{ row.newState ? JSON.stringify(row.newState) : '—' }}</dd>
                    <dt class="font-medium">備註</dt><dd>{{ row.note ?? '—' }}</dd>
                  </dl>
                </details>
              </td>
            </template>
            <template v-else>
              <td class="wrap-anywhere sm:min-w-48">
                <span v-if="'nickname' in row">{{ row.nickname }}</span>
                <span v-else-if="'title' in row">{{ row.title }} · {{ adminPrice(row.price) }}</span>
                <span v-else-if="'closingPrice' in row">訂單 · {{ adminPrice(row.closingPrice) }}</span>
                <span v-else>爭議 · 訂單 {{ row.orderId }}</span>
                <div class="mt-1 text-xs text-muted">{{ row.id }}</div>
              </td>
              <td class="whitespace-nowrap"><UBadge color="neutral" variant="subtle">{{ adminStatus(row) }}</UBadge></td>
              <td class="whitespace-nowrap tabular-nums max-sm:text-xs max-sm:text-muted">{{ adminTimestamp('registeredAt' in row ? row.registeredAt : row.createdAt) }}</td>
              <td class="max-sm:text-right"><UButton variant="outline" class="whitespace-nowrap" :disabled="pending || disabled" @click="selectRow(row.id)">查看詳情</UButton></td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <nav class="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="分頁">
      <span class="text-muted" aria-live="polite">共 {{ total }} 筆 · 第 {{ page }} 頁</span>
      <div class="flex gap-2">
        <UButton color="neutral" variant="outline" :disabled="pending || disabled || page <= 1" @click="selectPage(page - 1)">上一頁</UButton>
        <UButton color="neutral" variant="outline" :disabled="pending || disabled || page >= pages" @click="selectPage(page + 1)">下一頁</UButton>
      </div>
    </nav>
  </section>
</template>
