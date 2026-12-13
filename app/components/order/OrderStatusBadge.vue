<script setup lang="ts">
import type { OrderStatus } from '#shared/types/order'
import { ORDER_STATUS_COLORS, orderStatusLabel } from '~/utils/order-display'

defineProps<{
  status: OrderStatus
}>()
</script>

<template>
  <UBadge :color="ORDER_STATUS_COLORS[status]" variant="subtle">
    {{ orderStatusLabel(status) }}
  </UBadge>
</template>
