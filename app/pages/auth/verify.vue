<script setup lang="ts">
import { ACCOUNT_VERIFICATION_MESSAGES } from '#shared/constants/account'
import { VerifyEmailSchema } from '#shared/schemas/account.schema'

const route = useRoute()
const router = useRouter()
const result = ref<'checking' | 'success' | 'error'>('checking')
const message = ref('')

if (import.meta.server) {
  useResponseHeader('Cache-Control').value = 'no-store'
  useResponseHeader('Referrer-Policy').value = 'no-referrer'
}
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

onMounted(async () => {
  const { token, ...query } = route.query
  const input = VerifyEmailSchema.safeParse({ token })
  if (token !== undefined) {
    void router.replace({ path: route.path, query, hash: route.hash }).catch(() => {
      // Keep verification independent of navigation failures.
    })
  }

  if (!input.success) {
    result.value = 'error'
    message.value = ACCOUNT_VERIFICATION_MESSAGES.invalidLink
    return
  }

  try {
    // A server-side GET or mail preview must never consume a verification token.
    await $fetch('/api/auth/verify-email', { method: 'POST', body: input.data })
    result.value = 'success'
  }
  catch (error) {
    const apiMessage = (error as { data?: { error?: { message?: string } } })?.data?.error?.message
    message.value = apiMessage ?? '暫時無法驗證 Email，請稍後再試。'
    result.value = 'error'
  }
})
</script>

<template>
  <section class="mx-auto max-w-md px-4 py-8 sm:py-12" aria-labelledby="verify-heading">
    <div class="space-y-4 rounded-lg border border-default bg-default p-6">
      <h1 id="verify-heading" class="text-2xl font-semibold">
        Email 驗證
      </h1>
      <p v-if="result === 'checking'" role="status" class="text-sm text-muted">
        正在驗證 Email…
      </p>
      <p v-else-if="result === 'success'" role="status" class="text-sm">
        Email 驗證成功。登入後即可刊登與下單。
      </p>
      <p v-else role="alert" class="text-sm text-error">
        {{ message }}
      </p>
      <NuxtLink
        v-if="result !== 'checking'"
        to="/profile"
        class="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
      >
        前往個人檔案
      </NuxtLink>
    </div>
  </section>
</template>
