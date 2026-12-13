<script setup lang="ts">
import { ORDER_PAGE_SIZE_DEFAULT } from '#shared/constants/order'
import { ORDER_STATUSES, type OrderListRole, type OrderStatus, type OrderSummaryDto, type Page } from '#shared/types/order'
import OrderStatusBadge from '~/components/order/OrderStatusBadge.vue'
import { extractOrderApiError, orderDeliveryLabel, orderPrice, orderStatusLabel, orderTimestamp } from '~/utils/order-display'

definePageMeta({
  middleware: ['auth'],
})

const requestFetch = useRequestFetch()

const role = ref<OrderListRole>('all')
const status = ref<OrderStatus | ''>('')
const page = ref(1)
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const items = ref<OrderSummaryDto[]>([])
const total = ref(0)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / ORDER_PAGE_SIZE_DEFAULT)))

let latestRequestId = 0

async function loadOrders() {
  const requestId = ++latestRequestId
  loading.value = true
  errorMessage.value = null
  try {
    const query: Record<string, string | number> = {
      role: role.value,
      page: page.value,
      pageSize: ORDER_PAGE_SIZE_DEFAULT,
    }
    if (status.value) {
      query.status = status.value
    }
    const result = await requestFetch<Page<OrderSummaryDto>>('/api/orders', { query })
    if (requestId !== latestRequestId) {
      return
    }
    items.value = result.items
    total.value = result.total
  }
  catch (err) {
    if (requestId !== latestRequestId) {
      return
    }
    errorMessage.value = extractOrderApiError(err, '無法載入訂單列表，請稍後再試')
  }
  finally {
    if (requestId === latestRequestId) {
      loading.value = false
    }
  }
}

watch([role, status, page], ([nextRole, nextStatus], [prevRole, prevStatus]) => {
  if ((nextRole !== prevRole || nextStatus !== prevStatus) && page.value !== 1) {
    page.value = 1
    return
  }
  void loadOrders()
})

onBeforeUnmount(() => {
  latestRequestId += 1
})

await loadOrders()
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-highlighted">
          我的訂單
        </h1>
        <p class="mt-1 text-sm text-muted">
          追蹤您以買家或賣家身分參與的所有交易與履約進度。
        </p>
      </div>

      <div class="flex flex-wrap gap-3">
        <label class="space-y-1 text-sm">
          <span class="block text-muted">交易角色</span>
          <select
            v-model="role"
            name="role"
            class="rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
            <option value="all">全部訂單</option>
            <option value="buyer">我是買家</option>
            <option value="seller">我是賣家</option>
          </select>
        </label>

        <label class="space-y-1 text-sm">
          <span class="block text-muted">訂單狀態</span>
          <select
            v-model="status"
            name="status"
            class="rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
            <option value="">全部狀態</option>
            <option v-for="option in ORDER_STATUSES" :key="option" :value="option">
              {{ orderStatusLabel(option) }}
            </option>
          </select>
        </label>
      </div>
    </header>

    <p v-if="errorMessage" role="alert" class="text-sm text-error">
      {{ errorMessage }}
    </p>

    <p v-else-if="loading && !items.length" role="status" class="py-8 text-center text-sm text-muted">
      正在載入訂單列表…
    </p>

    <p v-else-if="!items.length" role="status" class="py-8 text-center text-sm text-muted">
      目前沒有符合條件的訂單。
    </p>

    <ul v-else class="divide-y divide-default rounded-lg border border-default">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <OrderStatusBadge :status="item.status" />
            <span class="text-xs text-muted">{{ orderDeliveryLabel(item.deliveryType) }}</span>
          </div>
          <h2 class="font-semibold text-highlighted">
            {{ item.bookSnapshot.title }}
          </h2>
          <p class="text-sm text-muted tabular-nums">
            成交價：{{ orderPrice(item.closingPrice) }} · 建立時間：{{ orderTimestamp(item.createdAt) }}
          </p>
          <p v-if="item.status === 'PENDING_SHIPMENT'" class="text-xs text-muted tabular-nums">
            出貨期限：{{ orderTimestamp(item.shipDeadline) }}
          </p>
          <p v-else-if="item.status === 'PENDING_CONFIRMATION' && item.confirmDeadline" class="text-xs text-muted tabular-nums">
            確認收貨期限：{{ orderTimestamp(item.confirmDeadline) }}
          </p>
        </div>

        <NuxtLink
          :to="`/orders/${item.id}`"
          class="inline-flex items-center justify-center rounded-md border border-default px-4 py-2 text-sm font-medium text-primary hover:bg-elevated"
        >
          查看詳情
        </NuxtLink>
      </li>
    </ul>

    <div v-if="totalPages > 1" class="flex items-center justify-between gap-3">
      <UButton
        color="neutral"
        variant="outline"
        :disabled="loading || page <= 1"
        @click="page -= 1"
      >
        上一頁
      </UButton>
      <span class="text-sm text-muted tabular-nums">第 {{ page }} / {{ totalPages }} 頁</span>
      <UButton
        color="neutral"
        variant="outline"
        :disabled="loading || page >= totalPages"
        @click="page += 1"
      >
        下一頁
      </UButton>
    </div>
  </div>
</template>
