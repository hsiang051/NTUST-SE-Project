<script setup lang="ts">
defineProps<{
  disputeId: string
  paths: string[]
  load: (disputeId: string, path: string) => Promise<{ signedUrl: string, expiresAt: string }>
}>()
</script>

<template>
  <section />
</template>
