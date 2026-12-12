<script setup lang="ts">
import type { DeadlineKind, DeadlineSettings } from '#shared/types/admin'

defineProps<{ settings: DeadlineSettings, pending?: boolean }>()
defineEmits<{ save: [kind: DeadlineKind, hours: number] }>()
</script>

<template>
  <section />
</template>
