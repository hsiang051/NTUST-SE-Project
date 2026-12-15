<script setup lang="ts">
const sections = [
  { to: '/admin', label: '後台總覽' },
  { to: '/admin/users', label: '使用者管理' },
  { to: '/admin/listings', label: '刊登管理' },
  { to: '/admin/orders', label: '訂單查閱' },
  { to: '/admin/disputes', label: '爭議裁決' },
  { to: '/admin/settings', label: '期限設定' },
  { to: '/admin/audit-logs', label: '稽核紀錄' },
] as const
</script>

<template>
  <nav aria-label="後台導覽" class="flex gap-2 overflow-x-auto border-b border-default pb-3 text-sm">
    <NuxtLink
      v-for="section in sections"
      :key="section.to"
      :to="section.to"
      class="whitespace-nowrap rounded-md px-3 py-2 font-medium hover:bg-elevated focus-visible:outline-primary"
      exact-active-class="bg-accented text-highlighted"
    >
      {{ section.label }}
    </NuxtLink>
  </nav>
</template>
