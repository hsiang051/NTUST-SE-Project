<script setup lang="ts">
import { OrderIdParamSchema } from '#shared/schemas/order.schema'
import type { UserProfileDto } from '#shared/types/account'
import type { CancelOrderInput, OrderDetailDto, OrderViewerRole, ShipOrderInput } from '#shared/types/order'
import CancelOrderForm from '~/components/order/CancelOrderForm.vue'
import OrderStatusBadge from '~/components/order/OrderStatusBadge.vue'
import RecipientInfoCard from '~/components/order/RecipientInfoCard.vue'
import ShipOrderForm from '~/components/order/ShipOrderForm.vue'
import {
  extractOrderApiError,
  orderCategoryLabel,
  orderPrice,
  orderShipmentStatusLabel,
  orderTimestamp,
} from '~/utils/order-display'

definePageMeta({
  middleware: ['auth'],
})

const route = useRoute()
const requestFetch = useRequestFetch()
const supabaseUser = useSupabaseUser()

const rawOrderId = Array.isArray(route.params.id) ? route.params.id[0] : route.params.id
const parsedId = OrderIdParamSchema.safeParse({ id: rawOrderId })
const validOrderId = parsedId.success ? parsedId.data.id : null

const order = ref<OrderDetailDto | null>(null)
const viewerId = ref<string | null>(supabaseUser.value?.sub ?? null)
const loadError = ref<string | null>(validOrderId ? null : '訂單編號格式不正確')
const actionError = ref<string | null>(null)
const pendingAction = ref<'SHIP' | 'PICKUP' | 'CONFIRM' | 'CANCEL' | null>(null)
const confirmingAction = ref<'PICKUP' | 'CONFIRM' | null>(null)

const viewerRole = computed<OrderViewerRole>(() => {
  if (!order.value || !viewerId.value) {
    return 'OTHER'
  }
  if (viewerId.value === order.value.buyerId) {
    return 'BUYER'
  }
  if (viewerId.value === order.value.sellerId) {
    return 'SELLER'
  }
  return 'OTHER'
})

async function loadDetail() {
  if (!validOrderId) {
    return
  }

  const [meResult, orderResult] = await Promise.allSettled([
    requestFetch<Partial<UserProfileDto>>('/api/auth/me'),
    requestFetch<OrderDetailDto>(`/api/orders/${validOrderId}`),
  ])

  if (meResult.status === 'fulfilled' && typeof meResult.value?.id === 'string') {
    viewerId.value = meResult.value.id
  }

  if (orderResult.status === 'fulfilled') {
    order.value = orderResult.value
    loadError.value = null
  }
  else {
    order.value = null
    loadError.value = extractOrderApiError(orderResult.reason, '無法載入訂單詳情')
  }
}

async function handleShip(payload: ShipOrderInput) {
  if (!validOrderId || pendingAction.value) {
    return
  }

  pendingAction.value = 'SHIP'
  actionError.value = null
  try {
    order.value = await $fetch<OrderDetailDto>(`/api/orders/${validOrderId}/ship`, {
      method: 'POST',
      body: payload,
    })
  }
  catch (err) {
    actionError.value = extractOrderApiError(err, '標記出貨失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

async function handleCancel(payload: CancelOrderInput) {
  if (!validOrderId || pendingAction.value) {
    return
  }

  pendingAction.value = 'CANCEL'
  actionError.value = null
  try {
    order.value = await $fetch<OrderDetailDto>(`/api/orders/${validOrderId}/cancel`, {
      method: 'POST',
      body: payload,
    })
  }
  catch (err) {
    actionError.value = extractOrderApiError(err, '取消訂單失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

async function handlePickup() {
  if (!validOrderId || pendingAction.value) {
    return
  }

  pendingAction.value = 'PICKUP'
  actionError.value = null
  try {
    order.value = await $fetch<OrderDetailDto>(`/api/orders/${validOrderId}/pickup`, {
      method: 'POST',
    })
    confirmingAction.value = null
  }
  catch (err) {
    actionError.value = extractOrderApiError(err, '標記已取貨失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

async function handleConfirm() {
  if (!validOrderId || pendingAction.value) {
    return
  }

  pendingAction.value = 'CONFIRM'
  actionError.value = null
  try {
    order.value = await $fetch<OrderDetailDto>(`/api/orders/${validOrderId}/confirm`, {
      method: 'POST',
    })
    confirmingAction.value = null
  }
  catch (err) {
    actionError.value = extractOrderApiError(err, '確認收貨失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

await loadDetail()
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-highlighted">
          訂單詳情
        </h1>
        <p v-if="order" class="mt-1 text-xs text-muted">
          訂單編號：{{ order.id }}
        </p>
      </div>
      <NuxtLink to="/orders" class="text-sm font-medium text-primary hover:underline">
        返回訂單列表
      </NuxtLink>
    </div>

    <p v-if="loadError" role="alert" class="rounded-lg border border-error/40 bg-error/5 p-4 text-sm text-error">
      {{ loadError }}
    </p>

    <template v-else-if="order">
      <section class="rounded-lg border border-default p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <OrderStatusBadge :status="order.status" />
          <p class="text-lg font-bold text-highlighted tabular-nums">
            成交價：{{ orderPrice(order.closingPrice) }}
          </p>
        </div>

        <div class="flex flex-col gap-4 sm:flex-row">
          <img
            v-if="order.bookSnapshot.coverUrl"
            :src="order.bookSnapshot.coverUrl"
            :alt="order.bookSnapshot.title"
            class="h-28 w-20 rounded border border-default object-cover"
          >
          <dl class="grid flex-1 grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm wrap-anywhere">
            <dt class="text-muted">
              書名
            </dt>
            <dd class="font-medium text-highlighted">
              {{ order.bookSnapshot.title }}
            </dd>

            <dt class="text-muted">
              作者
            </dt>
            <dd>{{ order.bookSnapshot.author }}</dd>

            <dt class="text-muted">
              ISBN
            </dt>
            <dd>{{ order.bookSnapshot.isbn ?? '—' }}</dd>

            <dt class="text-muted">
              出版社
            </dt>
            <dd>{{ order.bookSnapshot.publisher ?? '—' }}</dd>

            <dt class="text-muted">
              版次
            </dt>
            <dd>{{ order.bookSnapshot.edition ?? '—' }}</dd>

            <dt class="text-muted">
              分類
            </dt>
            <dd>{{ orderCategoryLabel(order.bookSnapshot.category) }}</dd>

            <dt class="text-muted">
              下單書況快照
            </dt>
            <dd>{{ order.snapshotCondition }}</dd>
          </dl>
        </div>

        <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 border-t border-default pt-3 text-sm tabular-nums">
          <dt class="text-muted">
            建立時間
          </dt>
          <dd>{{ orderTimestamp(order.createdAt) }}</dd>

          <dt class="text-muted">
            更新時間
          </dt>
          <dd>{{ orderTimestamp(order.updatedAt) }}</dd>

          <dt class="text-muted">
            出貨期限
          </dt>
          <dd>{{ orderTimestamp(order.shipDeadline) }}</dd>

          <dt v-if="order.confirmDeadline" class="text-muted">
            確認收貨期限
          </dt>
          <dd v-if="order.confirmDeadline">
            {{ orderTimestamp(order.confirmDeadline) }}
          </dd>

          <dt v-if="order.reviewDeadline" class="text-muted">
            評價期限
          </dt>
          <dd v-if="order.reviewDeadline">
            {{ orderTimestamp(order.reviewDeadline) }}
          </dd>

          <template v-if="order.status === 'CANCELLED' && order.cancelReason">
            <dt class="text-muted">
              取消原因
            </dt>
            <dd>{{ order.cancelReason }}</dd>
          </template>
        </dl>
      </section>

      <RecipientInfoCard
        :delivery-type="order.deliveryType"
        :recipient-pii="order.recipientPii"
        :is-masked="order.isRecipientPiiMasked"
      />

      <section v-if="order.shipment" class="rounded-lg border border-default p-4 space-y-3" aria-label="物流紀錄">
        <header class="flex items-center justify-between gap-2">
          <h2 class="text-base font-semibold text-highlighted">
            模擬物流資訊
          </h2>
          <span class="text-xs font-medium text-muted">{{ orderShipmentStatusLabel(order.shipment.status) }}</span>
        </header>

        <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm wrap-anywhere tabular-nums">
          <dt class="text-muted">
            物流方式
          </dt>
          <dd>{{ order.shipment.shippingMethod }}</dd>

          <dt class="text-muted">
            託運單號
          </dt>
          <dd>{{ order.shipment.trackingNumber }}</dd>

          <dt class="text-muted">
            出貨時間
          </dt>
          <dd>{{ orderTimestamp(order.shipment.shippedAt) }}</dd>

          <dt v-if="order.shipment.pickedUpAt" class="text-muted">
            取貨時間
          </dt>
          <dd v-if="order.shipment.pickedUpAt">
            {{ orderTimestamp(order.shipment.pickedUpAt) }}
          </dd>
        </dl>
      </section>

      <p v-if="actionError" role="alert" class="text-sm text-error">
        {{ actionError }}
      </p>

      <div v-if="order.status === 'PENDING_SHIPMENT' && viewerRole === 'SELLER'" class="space-y-4">
        <ShipOrderForm :pending="pendingAction === 'SHIP'" @submit="handleShip" />
        <CancelOrderForm :pending="pendingAction === 'CANCEL'" @confirm="handleCancel" />
      </div>

      <div v-else-if="order.status === 'PENDING_SHIPMENT' && viewerRole === 'BUYER'">
        <CancelOrderForm :pending="pendingAction === 'CANCEL'" @confirm="handleCancel" />
      </div>

      <div v-else-if="order.status === 'SHIPPING' && viewerRole === 'BUYER'" class="space-y-3 rounded-lg border border-default p-4">
        <p class="text-sm text-muted">
          收到包裹後請手動點選「我已取貨」，系統將啟動買家確認收貨計時。
        </p>

        <div v-if="confirmingAction !== 'PICKUP'">
          <UButton color="primary" :disabled="pendingAction !== null" @click="confirmingAction = 'PICKUP'">
            我已取貨
          </UButton>
        </div>

        <div v-else class="flex flex-wrap gap-2">
          <UButton color="primary" :loading="pendingAction === 'PICKUP'" :disabled="pendingAction !== null" @click="handlePickup">
            確認已取貨
          </UButton>
          <UButton color="neutral" variant="outline" :disabled="pendingAction !== null" @click="confirmingAction = null">
            取消
          </UButton>
        </div>
      </div>

      <div v-else-if="order.status === 'PENDING_CONFIRMATION' && viewerRole === 'BUYER'" class="space-y-3 rounded-lg border border-default p-4">
        <p class="text-sm text-muted">
          請於確認收貨期限前確認書籍無誤；若書況不符可於確認期限前提出爭議。
        </p>

        <div v-if="confirmingAction !== 'CONFIRM'">
          <UButton color="primary" :disabled="pendingAction !== null" @click="confirmingAction = 'CONFIRM'">
            確認收貨
          </UButton>
        </div>

        <div v-else class="flex flex-wrap gap-2">
          <UButton color="primary" :loading="pendingAction === 'CONFIRM'" :disabled="pendingAction !== null" @click="handleConfirm">
            確認完成收貨
          </UButton>
          <UButton color="neutral" variant="outline" :disabled="pendingAction !== null" @click="confirmingAction = null">
            取消
          </UButton>
        </div>
      </div>
    </template>
  </div>
</template>
