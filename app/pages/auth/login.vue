<script setup lang="ts">
import type { UserProfileDto } from '#shared/types/account'

const email = ref('')
const password = ref('')
const errorMessage = ref('')
const submitting = ref(false)

async function onSubmit() {
  if (submitting.value) return
  errorMessage.value = ''
  submitting.value = true
  try {
    await $fetch<UserProfileDto>('/api/auth/login', {
      method: 'POST',
      body: { email: email.value, password: password.value },
    })
    try {
      await useSupabaseClient().auth.getSession()
    }
    catch {
      // Ignore client session refresh failure; Nitro has set the SSR session cookie.
    }
    await navigateTo('/profile')
  }
  catch (error) {
    const message = (error as { data?: { error?: { message?: string } } })?.data?.error?.message
    errorMessage.value = message ?? '登入失敗，請稍後再試'
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-md px-4 py-8 sm:py-12" aria-labelledby="login-heading">
    <div class="space-y-6 rounded-lg border border-default bg-default p-6">
      <div class="space-y-1">
        <h1 id="login-heading" class="text-2xl font-semibold">
          登入
        </h1>
        <p class="text-sm text-muted">
          使用註冊 Email 與密碼登入二手書交易平台
        </p>
      </div>

      <form method="post" class="space-y-4" @submit.prevent="onSubmit">
        <div class="space-y-1.5">
          <label for="login-email" class="block text-sm font-medium">
            Email
          </label>
          <input
            id="login-email"
            v-model="email"
            name="email"
            type="email"
            autocomplete="email"
            required
            class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
          >
        </div>

        <div class="space-y-1.5">
          <label for="login-password" class="block text-sm font-medium">
            密碼
          </label>
          <input
            id="login-password"
            v-model="password"
            name="password"
            type="password"
            autocomplete="current-password"
            required
            class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
          >
        </div>

        <p v-if="errorMessage" role="alert" class="text-sm text-error">
          {{ errorMessage }}
        </p>

        <button
          type="submit"
          :disabled="submitting"
          class="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted hover:opacity-90 disabled:opacity-50"
        >
          {{ submitting ? '登入中…' : '登入' }}
        </button>
      </form>
    </div>
  </section>
</template>
