<script setup lang="ts">
import { RegisterSchema } from '#shared/schemas/account.schema'

const fields = [
  { name: 'email', label: 'Email', type: 'email', autocomplete: 'email' },
  { name: 'nickname', label: '暱稱', type: 'text', autocomplete: 'nickname' },
  { name: 'password', label: '密碼', type: 'password', autocomplete: 'new-password' },
] as const

const form = reactive({ email: '', nickname: '', password: '' })
const fieldErrors = ref<Record<string, string>>({})
const errorMessage = ref('')
const submitting = ref(false)
const registered = ref(false)

async function onSubmit() {
  if (submitting.value || registered.value) return
  errorMessage.value = ''
  fieldErrors.value = {}
  const input = RegisterSchema.safeParse(form)
  if (!input.success) {
    for (const issue of input.error.issues) {
      const field = issue.path[0]
      if (typeof field === 'string') fieldErrors.value[field] ??= issue.message
    }
    return
  }

  submitting.value = true
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: input.data })
    form.password = ''
    registered.value = true
  }
  catch (error) {
    const message = (error as { data?: { error?: { message?: string } } })?.data?.error?.message
    errorMessage.value = message ?? '註冊失敗，請稍後再試'
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-md px-4 py-8 sm:py-12" aria-labelledby="register-heading">
    <div class="space-y-5 rounded-lg border border-default bg-default p-6">
      <h1 id="register-heading" class="text-2xl font-semibold">
        建立帳號
      </h1>

      <div v-if="registered" role="status" class="space-y-2 text-sm">
        <p class="font-medium">
          帳號已建立。請到註冊信箱開啟驗證信中的連結。
        </p>
        <p class="text-muted">
          如果沒收到驗證信，可登入後到個人檔案重新寄送。
        </p>
      </div>

      <form v-else method="post" class="space-y-4" @submit.prevent="onSubmit">
        <div v-for="field in fields" :key="field.name" class="space-y-1.5">
          <label :for="`register-${field.name}`" class="block text-sm font-medium">
            {{ field.label }}
          </label>
          <input
            :id="`register-${field.name}`"
            v-model="form[field.name]"
            :name="field.name"
            :type="field.type"
            :autocomplete="field.autocomplete"
            :aria-invalid="!!fieldErrors[field.name]"
            :aria-describedby="fieldErrors[field.name] ? `register-${field.name}-error` : field.name === 'password' ? 'register-password-hint' : undefined"
            required
            class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
          >
          <p v-if="fieldErrors[field.name]" :id="`register-${field.name}-error`" class="text-sm text-error" role="alert">
            {{ fieldErrors[field.name] }}
          </p>
          <p v-else-if="field.name === 'password'" id="register-password-hint" class="text-sm text-muted">
            至少 8 個字元，並含英文字母及數字。
          </p>
        </div>

        <p v-if="errorMessage" role="alert" class="text-sm text-error">
          {{ errorMessage }}
        </p>

        <button
          type="submit"
          :disabled="submitting"
          class="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted hover:opacity-90 disabled:opacity-50"
        >
          {{ submitting ? '註冊中…' : '註冊' }}
        </button>
      </form>

      <NuxtLink to="/auth/login" class="inline-flex min-h-11 items-center text-sm text-primary hover:underline">
        前往登入
      </NuxtLink>
    </div>
  </section>
</template>
