<script setup lang="ts">
import type { DisputeDetailDto } from '#shared/types/after-sales'

defineProps<
  | { mode: 'raise', orderId: string, disputeId?: never }
  | { mode: 'respond', disputeId: string, orderId?: never }
>()
defineEmits<{ submitted: [dispute: DisputeDetailDto] }>()
</script>

<template>
  <section />
</template>
