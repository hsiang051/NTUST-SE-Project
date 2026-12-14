<script setup lang="ts">
const menuOpen = ref(false)
</script>

<template>
  <div id="top" class="min-h-dvh flex flex-col bg-default text-default">
    <UHeader
      v-model:open="menuOpen"
      title="二手書交易平台"
      mode="drawer"
      :menu="{ title: '主要導覽' }"
    >
      <template #title>
        <svg aria-hidden="true" viewBox="0 0 24 24" class="size-7 text-primary" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
          <path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15" />
        </svg>
        二手書交易平台
      </template>
      <template #right>
        <CommonSiteNav class="hidden lg:flex" />
      </template>
      <template #toggle="{ open, toggle }">
        <UButton color="neutral" variant="ghost" class="lg:hidden min-h-11" :aria-expanded="open" @click="toggle">
          {{ open ? '關閉' : '選單' }}
        </UButton>
      </template>
      <template #body>
        <div class="flex items-center justify-between mb-3">
          <span class="font-semibold">主要導覽</span>
          <UButton color="neutral" variant="ghost" class="min-h-11" @click="menuOpen = false">
            關閉
          </UButton>
        </div>
        <CommonSiteNav :read-session="false" @select="menuOpen = false" />
      </template>
    </UHeader>

    <main class="min-w-0 flex-1">
      <UContainer class="py-6 sm:py-8 lg:py-12">
        <slot />
      </UContainer>
    </main>

    <UFooter class="border-t border-default text-xs text-muted">
      <template #left>
        NTUST Software Engineering Project
      </template>
      <template #right>
        <a href="#top" class="py-2 text-default hover:underline">回到頂端</a>
      </template>
    </UFooter>
  </div>
</template>
