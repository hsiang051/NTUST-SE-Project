<script setup lang="ts">
import type { AdminDisputeDetail, AdminListingDetail, AdminUserDetail, MaskedOrderDetail, Ruling } from '#shared/types/admin'

defineProps<{
  item: AdminUserDetail | AdminListingDetail | MaskedOrderDetail | AdminDisputeDetail
  currentAdminId: string
  pending?: boolean
}>()
defineEmits<{
  suspend: [id: string]
  restore: [id: string]
  grantAdmin: [id: string]
  forceDelist: [id: string]
  adjudicate: [id: string, ruling: Ruling]
}>()
</script>

<template>
  <section />
</template>
