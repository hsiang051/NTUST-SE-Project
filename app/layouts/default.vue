<template>
  <div class="min-h-screen flex flex-col bg-default text-default">
    <header class="border-b border-default">
      <UContainer class="py-4 flex items-center justify-between">
        <NuxtLink to="/" class="font-semibold text-lg">
          二手書交易平台
        </NuxtLink>
        <span class="text-xs text-muted">
          NTUST SE Project · Pre-Implementation Baseline
        </span>
      </UContainer>
    </header>

    <main class="flex-1">
      <UContainer class="py-8">
        <slot />
      </UContainer>
    </main>

    <footer class="border-t border-default">
      <UContainer class="py-4 text-xs text-muted">
        NTUST Software Engineering Project
      </UContainer>
    </footer>
  </div>
</template>
