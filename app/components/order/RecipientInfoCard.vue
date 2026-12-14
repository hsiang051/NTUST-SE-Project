<script setup lang="ts">
import type { DeliveryType, RecipientPiiDto } from '#shared/types/order'
import { orderDeliveryLabel } from '~/utils/order-display'

defineProps<{
  deliveryType: DeliveryType
  recipientPii: RecipientPiiDto | null
  isMasked: boolean
}>()
</script>

<template>
  <section class="rounded-lg border border-default p-4 space-y-3" aria-label="收件資訊">
    <header class="flex items-center justify-between gap-2">
      <h2 class="text-base font-semibold text-highlighted">
        收件資訊
      </h2>
      <span class="text-xs text-muted">{{ orderDeliveryLabel(deliveryType) }}</span>
    </header>

    <p v-if="isMasked || !recipientPii" class="text-sm text-muted">
      收件資訊已遮罩（依交易角色與訂單狀態限制存取）。
    </p>

    <dl v-else class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm wrap-anywhere">
      <dt class="text-muted">
        收件人姓名
      </dt>
      <dd>{{ recipientPii.recipientName }}</dd>

      <dt class="text-muted">
        聯絡電話
      </dt>
      <dd>{{ recipientPii.recipientPhone }}</dd>

      <template v-if="recipientPii.deliveryType === 'HOME_DELIVERY'">
        <dt class="text-muted">
          宅配地址
        </dt>
        <dd>{{ recipientPii.recipientAddress }}</dd>
      </template>

      <template v-else>
        <dt class="text-muted">
          超商名稱
        </dt>
        <dd>{{ recipientPii.storeChain }}</dd>

        <dt class="text-muted">
          門市名稱
        </dt>
        <dd>{{ recipientPii.storeName }}</dd>
      </template>
    </dl>
  </section>
</template>
