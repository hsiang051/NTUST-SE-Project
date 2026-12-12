<script setup lang="ts">
import type { ReviewDto } from '#shared/types/after-sales'

defineProps<{ orderId: string }>()
defineEmits<{ submitted: [review: ReviewDto] }>()
</script>

<template>
  <section />
</template>
