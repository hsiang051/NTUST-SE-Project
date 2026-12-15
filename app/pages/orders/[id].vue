<script setup lang="ts">
import { OrderIdParamSchema } from '#shared/schemas/order.schema'
import type { UserProfileDto } from '#shared/types/account'
import type { DisputeDetailDto, ReviewDto } from '#shared/types/after-sales'
import type { CancelOrderInput, OrderDetailDto, OrderViewerRole, ShipOrderInput } from '#shared/types/order'
import DisputeForm from '~/components/after-sales/DisputeForm.vue'
import EvidenceViewer from '~/components/after-sales/EvidenceViewer.vue'
import ReviewForm from '~/components/after-sales/ReviewForm.vue'
import CancelOrderForm from '~/components/order/CancelOrderForm.vue'
import OrderStatusBadge from '~/components/order/OrderStatusBadge.vue'
import RecipientInfoCard from '~/components/order/RecipientInfoCard.vue'
import ShipOrderForm from '~/components/order/ShipOrderForm.vue'
import { afterSalesError } from '~/utils/after-sales-error'
import { disputeRulingLabel, extractHttpStatus, isBeforeDeadline } from '~/utils/after-sales-order'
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
const dispute = ref<DisputeDetailDto | null>(null)
const disputeError = ref<string | null>(null)
const orderReviews = ref<ReviewDto[]>([])
const reviewsLoaded = ref(false)
const reviewsError = ref<string | null>(null)
let afterSalesGeneration = 0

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

const isParticipant = computed(() => viewerRole.value === 'BUYER' || viewerRole.value === 'SELLER')
const isConfirmWindowOpen = computed(() =>
  order.value?.status === 'PENDING_CONFIRMATION' && isBeforeDeadline(order.value.confirmDeadline),
)
const isConfirmExpired = computed(() =>
  order.value?.status === 'PENDING_CONFIRMATION'
  && order.value.confirmDeadline !== null
  && !isBeforeDeadline(order.value.confirmDeadline),
)
const canBuyerRaiseDispute = computed(() =>
  viewerRole.value === 'BUYER' && isConfirmWindowOpen.value && dispute.value === null,
)
const canSellerRespondDispute = computed(() =>
  viewerRole.value === 'SELLER'
  && order.value?.status === 'DISPUTED'
  && dispute.value !== null
  && dispute.value.ruling === 'PENDING',
)
const isReviewWindowOpen = computed(() =>
  order.value?.status === 'COMPLETED' && isBeforeDeadline(order.value.reviewDeadline),
)
const isReviewExpired = computed(() =>
  order.value?.status === 'COMPLETED'
  && order.value.reviewDeadline !== null
  && !isBeforeDeadline(order.value.reviewDeadline),
)
const myReview = computed(() =>
  viewerId.value ? orderReviews.value.find(item => item.reviewerId === viewerId.value) ?? null : null,
)
const canSubmitReview = computed(() =>
  order.value?.status === 'COMPLETED'
  && isParticipant.value
  && reviewsLoaded.value
  && !reviewsError.value
  && myReview.value === null
  && isReviewWindowOpen.value,
)

async function loadAfterSales() {
  const generation = ++afterSalesGeneration
  dispute.value = null
  disputeError.value = null
  orderReviews.value = []
  reviewsLoaded.value = false
  reviewsError.value = null

  if (!validOrderId || !order.value || !isParticipant.value) {
    return
  }

  const shouldLoadDispute = ['DISPUTED', 'COMPLETED', 'CANCELLED'].includes(order.value.status)
  const shouldLoadReviews = order.value.status === 'COMPLETED'
  if (!shouldLoadDispute && !shouldLoadReviews) {
    return
  }

  const [disputeResult, reviewsResult] = await Promise.all([
    shouldLoadDispute
      ? requestFetch<DisputeDetailDto>(`/api/disputes/by-order/${validOrderId}`).then(
          value => ({ ok: true as const, value }),
          reason => ({ ok: false as const, reason }),
        )
      : Promise.resolve(null),
    shouldLoadReviews
      ? requestFetch<{ items: ReviewDto[] }>(`/api/reviews?orderId=${validOrderId}`).then(
          value => ({ ok: true as const, value }),
          reason => ({ ok: false as const, reason }),
        )
      : Promise.resolve(null),
  ])

  if (generation !== afterSalesGeneration) {
    return
  }

  if (disputeResult) {
    if (disputeResult.ok) {
      dispute.value = disputeResult.value
    }
    else if (extractHttpStatus(disputeResult.reason) === 404) {
      dispute.value = null
    }
    else {
      disputeError.value = afterSalesError(disputeResult.reason, '無法載入爭議紀錄')
    }
  }

  if (reviewsResult) {
    if (reviewsResult.ok) {
      orderReviews.value = reviewsResult.value.items
      reviewsLoaded.value = true
    }
    else {
      reviewsError.value = afterSalesError(reviewsResult.reason, '無法載入評價紀錄')
    }
  }
}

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

  await loadAfterSales()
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
    await loadAfterSales()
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
    await loadAfterSales()
  }
  catch (err) {
    actionError.value = extractOrderApiError(err, '確認收貨失敗，請稍後再試')
  }
  finally {
    pendingAction.value = null
  }
}

async function handleDisputeRaised(created: DisputeDetailDto) {
  const generation = ++afterSalesGeneration
  dispute.value = created
  disputeError.value = null
  confirmingAction.value = null

  if (!validOrderId) {
    return
  }

  try {
    const refreshed = await $fetch<OrderDetailDto>(`/api/orders/${validOrderId}`)
    if (generation === afterSalesGeneration) {
      order.value = refreshed
    }
  }
  catch {
    if (generation === afterSalesGeneration && order.value) {
      order.value = { ...order.value, status: 'DISPUTED' }
    }
  }
}

function handleDisputeResponded(updated: DisputeDetailDto) {
  dispute.value = updated
  disputeError.value = null
}

function handleReviewSubmitted(created: ReviewDto) {
  if (!orderReviews.value.some(item => item.id === created.id)) {
    orderReviews.value = [created, ...orderReviews.value]
  }
  reviewsLoaded.value = true
  reviewsError.value = null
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

        <section v-if="canBuyerRaiseDispute" class="border-t border-default pt-4 space-y-3" aria-label="提出書況不符爭議">
          <h2 class="text-base font-semibold text-highlighted">
            提出書況不符爭議
          </h2>
          <DisputeForm mode="raise" :order-id="order.id" @submitted="handleDisputeRaised" />
        </section>
        <p v-else-if="isConfirmExpired" class="border-t border-default pt-3 text-sm text-muted">
          已超過確認收貨期限，無法提出爭議。
        </p>
      </div>

      <section v-if="dispute || disputeError" class="rounded-lg border border-default p-4 space-y-4" aria-label="售後爭議紀錄">
        <header class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-semibold text-highlighted">
            售後爭議紀錄
          </h2>
          <span v-if="dispute" class="text-xs font-medium text-muted">{{ disputeRulingLabel(dispute.ruling) }}</span>
        </header>

        <p v-if="disputeError && !dispute" role="alert" class="text-sm text-error">
          {{ disputeError }}
        </p>

        <template v-else-if="dispute">
          <div class="space-y-2 text-sm">
            <p class="font-medium text-highlighted">
              買家爭議說明
            </p>
            <p class="whitespace-pre-wrap wrap-anywhere">
              {{ dispute.buyerDescription }}
            </p>
            <EvidenceViewer
              v-if="dispute.buyerEvidence.length"
              :dispute-id="dispute.id"
              :paths="dispute.buyerEvidence.map(item => item.path)"
            />
          </div>

          <div class="space-y-2 border-t border-default pt-3 text-sm">
            <p class="font-medium text-highlighted">
              賣家回應
            </p>
            <p v-if="dispute.sellerResponse" class="whitespace-pre-wrap wrap-anywhere">
              {{ dispute.sellerResponse }}
            </p>
            <p v-else class="text-muted">
              賣家尚未提出回應。
            </p>
            <EvidenceViewer
              v-if="dispute.sellerEvidence.length"
              :dispute-id="dispute.id"
              :paths="dispute.sellerEvidence.map(item => item.path)"
            />
          </div>

          <p v-if="dispute.ruledAt" class="border-t border-default pt-3 text-xs text-muted tabular-nums">
            裁決時間：{{ orderTimestamp(dispute.ruledAt) }}
          </p>

          <div v-if="canSellerRespondDispute" class="border-t border-default pt-4">
            <DisputeForm mode="respond" :dispute-id="dispute.id" @submitted="handleDisputeResponded" />
          </div>
        </template>
      </section>

      <section v-if="order.status === 'COMPLETED' && isParticipant" class="rounded-lg border border-default p-4 space-y-4" aria-label="交易評價">
        <h2 class="text-base font-semibold text-highlighted">
          交易評價
        </h2>

        <p v-if="reviewsError" role="alert" class="text-sm text-error">
          {{ reviewsError }}
        </p>

        <template v-else-if="reviewsLoaded">
          <ReviewForm v-if="canSubmitReview" :order-id="order.id" @submitted="handleReviewSubmitted" />
          <p v-else-if="myReview" role="status" class="text-sm text-muted">
            您已完成此筆訂單評價（評價送出後即公開，無法修改或刪除）。
          </p>
          <p v-else-if="isReviewExpired" class="text-sm text-muted">
            已超過評價期限，無法提交評價。
          </p>

          <ul v-if="orderReviews.length" class="divide-y divide-default border-t border-default pt-2">
            <li v-for="review in orderReviews" :key="review.id" class="space-y-1.5 py-3 text-sm">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <span class="font-medium text-highlighted">{{ review.reviewerNickname }} · {{ review.rating }} 星</span>
                <time :datetime="review.createdAt" class="text-xs text-muted tabular-nums">{{ orderTimestamp(review.createdAt) }}</time>
              </div>
              <p v-if="review.comment" class="whitespace-pre-wrap wrap-anywhere">
                {{ review.comment }}
              </p>
            </li>
          </ul>
        </template>
      </section>
    </template>
  </div>
</template>
