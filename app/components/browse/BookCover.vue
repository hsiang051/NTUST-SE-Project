<script setup lang="ts">
const props = defineProps<{ title: string, coverUrl: string | null }>()
const failed = ref(false)

watch(() => props.coverUrl, () => { failed.value = false })
</script>

<template>
  <div class="grid aspect-[4/5] place-items-center bg-accented text-center">
    <img
      v-if="coverUrl && !failed"
      :src="coverUrl"
      :alt="`${title}的封面`"
      class="h-full w-full object-contain"
      loading="lazy"
      decoding="async"
      @error="failed = true"
    >
    <span v-else class="px-3 font-serif text-sm tracking-widest text-muted">無封面</span>
  </div>
</template>
