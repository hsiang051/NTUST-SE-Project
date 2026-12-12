<script setup lang="ts">
import type { RecipientPiiContext, RecipientPiiDto } from '#shared/types/admin'

defineProps<{
  orderId: string
  disputeId?: string
  load: (orderId: string, context: RecipientPiiContext) => Promise<RecipientPiiDto>
}>()
</script>

<template>
  <section />
</template>
