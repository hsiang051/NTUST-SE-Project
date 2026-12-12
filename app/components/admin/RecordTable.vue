<script setup lang="ts">
import type {
  AdminDisputeSummary, AdminListingSummary, AdminOrderSummary, AdminUserSummary, AuditLogDto,
} from '#shared/types/admin'

defineProps<{
  items: (AdminUserSummary | AdminListingSummary | AdminOrderSummary | AdminDisputeSummary | AuditLogDto)[]
  page: number
  pageSize: number
  total: number
  pending?: boolean
}>()
defineEmits<{ select: [id: string], page: [page: number] }>()
</script>

<template>
  <section />
</template>
