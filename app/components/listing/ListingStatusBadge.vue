<script setup lang="ts">
import type { ListingStatus } from '#shared/types/listing'
import { LISTING_STATUS_COLORS, listingStatusLabel } from '~/utils/listing-display'

defineProps<{
  status: ListingStatus
}>()
</script>

<template>
  <UBadge :color="LISTING_STATUS_COLORS[status]" variant="subtle">
    {{ listingStatusLabel(status) }}
  </UBadge>
</template>
