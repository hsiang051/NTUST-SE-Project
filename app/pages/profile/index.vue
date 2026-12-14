<script setup lang="ts">
import type { UserProfileDto } from '#shared/types/account'
import { ACCOUNT_VERIFICATION_MESSAGES } from '#shared/constants/account'
import { ERROR_CODES } from '#shared/constants/error-codes'
import { NicknameSchema } from '#shared/schemas/account.schema'
import { formatTaipeiDateTime } from '#shared/utils/date'

definePageMeta({ middleware: ['auth'] })

const { data: profile, error, status, refresh } = await useFetch<UserProfileDto>('/api/auth/me', { retry: 0 })

const nicknameInput = ref(profile.value?.nickname ?? '')
watch(() => profile.value?.nickname, (nickname) => {
  if (nickname !== undefined) nicknameInput.value = nickname
})

const nicknameSubmitting = ref(false)
const nicknameMessage = ref('')
const nicknameError = ref('')

const currentPassword = ref('')
const newPassword = ref('')
const passwordSubmitting = ref(false)
const passwordMessage = ref('')
const passwordError = ref('')

const resendSubmitting = ref(false)
const resendMessage = ref('')
const resendError = ref('')

const logoutSubmitting = ref(false)
const logoutError = ref('')

const showDeletionForm = ref(false)
const deletionPassword = ref('')
const deletionSubmitting = ref(false)
const deletionCompleted = ref(false)
const deletionError = ref('')

function readApiError(err: unknown, fallback: string) {
  return (err as { data?: { error?: { message?: string } } })?.data?.error?.message ?? fallback
}

function hasHttpStatus(err: unknown, status: number) {
  const e = err as { statusCode?: number, status?: number, response?: { status?: number } }
  return e?.statusCode === status || e?.status === status || e?.response?.status === status
}

async function onUpdateNickname() {
  if (nicknameSubmitting.value) return
  nicknameMessage.value = ''
  nicknameError.value = ''
  const nickname = NicknameSchema.safeParse(nicknameInput.value)
  if (!nickname.success) {
    nicknameError.value = nickname.error.issues[0]!.message
    return
  }

  nicknameSubmitting.value = true
  try {
    const updated = await $fetch<UserProfileDto>('/api/auth/profile', {
      method: 'PATCH',
      body: { nickname: nickname.data },
    })
    profile.value = updated
    nicknameInput.value = updated.nickname
    nicknameMessage.value = '暱稱已更新'
  }
  catch (err) {
    nicknameError.value = readApiError(err, '更新暱稱失敗，請稍後再試')
  }
  finally {
    nicknameSubmitting.value = false
  }
}

async function onChangePassword() {
  if (passwordSubmitting.value) return
  passwordMessage.value = ''
  passwordError.value = ''
  passwordSubmitting.value = true
  try {
    await $fetch<{ updated: true }>('/api/auth/password', {
      method: 'PUT',
      body: {
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
      },
    })
    currentPassword.value = ''
    newPassword.value = ''
    passwordMessage.value = '密碼已更新，請使用新密碼重新登入'
  }
  catch (err) {
    passwordError.value = readApiError(err, '修改密碼失敗，請稍後再試')
  }
  finally {
    passwordSubmitting.value = false
  }
}

async function onResendVerification() {
  if (resendSubmitting.value) return
  resendMessage.value = ''
  resendError.value = ''
  resendSubmitting.value = true
  try {
    await $fetch('/api/auth/verification/resend', { method: 'POST' })
    resendMessage.value = '驗證信已寄出，請查看註冊信箱。'
  }
  catch (error) {
    const { code } = (error as { data?: { error?: { code?: string } } })?.data?.error ?? {}
    resendError.value = readApiError(error, '暫時無法重新寄送驗證信，請稍後再試')
    if (hasHttpStatus(error, 409) && code === ERROR_CODES.CONFLICT
      && resendError.value === ACCOUNT_VERIFICATION_MESSAGES.alreadyVerified) {
      await refresh()
    }
  }
  finally {
    resendSubmitting.value = false
  }
}

async function onLogout() {
  if (logoutSubmitting.value) return
  logoutError.value = ''
  logoutSubmitting.value = true
  try {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    }
    catch (err) {
      if (!hasHttpStatus(err, 401)) {
        logoutError.value = readApiError(err, '登出失敗，請稍後再試')
        return
      }
    }
    await returnToLogin()
  }
  finally {
    logoutSubmitting.value = false
  }
}

async function returnToLogin() {
  try {
    await useSupabaseClient().auth.signOut({ scope: 'local' })
  }
  catch {
    // Nitro or GoTrue has already invalidated the session.
  }
  await navigateTo('/auth/login')
}

function cancelDeletion() {
  showDeletionForm.value = false
  deletionPassword.value = ''
  deletionError.value = ''
}

async function onDeleteAccount() {
  if (deletionSubmitting.value || deletionCompleted.value) return
  deletionError.value = ''
  deletionSubmitting.value = true
  try {
    try {
      await $fetch('/api/auth/account/delete', {
        method: 'POST',
        body: { currentPassword: deletionPassword.value },
      })
    }
    catch (error) {
      deletionError.value = readApiError(error, '刪除帳號失敗，請稍後再試')
      return
    }
    finally {
      deletionPassword.value = ''
    }

    deletionCompleted.value = true
    // The completed state provides a sign-in link if client navigation fails.
    await returnToLogin().catch(() => undefined)
  }
  finally {
    deletionSubmitting.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-2xl px-4 py-8 sm:py-12" aria-labelledby="profile-heading">
    <p v-if="status === 'pending'" role="status" class="text-muted">
      正在載入個人檔案
    </p>

    <div v-else-if="error || !profile" class="space-y-3">
      <h1 id="profile-heading" class="text-2xl font-semibold">
        暫時無法載入個人檔案
      </h1>
      <NuxtLink to="/" class="text-primary hover:underline">
        返回首頁
      </NuxtLink>
    </div>

    <div v-else class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 id="profile-heading" class="text-2xl font-semibold">
          個人檔案
        </h1>
        <div class="flex flex-wrap items-center gap-3">
          <NuxtLink :to="`/users/${profile.id}`" class="min-h-11 inline-flex items-center text-sm text-primary hover:underline">
            查看公開檔案
          </NuxtLink>
          <button
            type="button"
            data-testid="logout-button"
            :disabled="logoutSubmitting"
            class="min-h-11 rounded-md border border-default px-4 py-2 text-sm font-medium hover:bg-elevated disabled:opacity-50"
            @click="onLogout"
          >
            {{ logoutSubmitting ? '登出中…' : '登出' }}
          </button>
        </div>
      </div>

      <p v-if="logoutError" role="alert" class="text-sm text-error">
        {{ logoutError }}
      </p>

      <div
        v-if="!profile.isEmailVerified"
        class="space-y-2 rounded-lg border border-warning bg-elevated p-4 text-sm"
      >
        <p class="font-medium">
          Email 尚未驗證
        </p>
        <p class="text-muted">
          您目前可以登入並瀏覽商品，完成 Email 驗證後即可建立刊登與下單。
        </p>
        <button
          type="button"
          :disabled="resendSubmitting"
          class="min-h-11 rounded-md border border-default px-4 py-2 font-medium hover:bg-accented disabled:opacity-50"
          @click="onResendVerification"
        >
          {{ resendSubmitting ? '寄送中…' : '重新寄送驗證信' }}
        </button>
        <p v-if="resendMessage" role="status">
          {{ resendMessage }}
        </p>
        <p v-if="resendError" role="alert" class="text-error">
          {{ resendError }}
        </p>
      </div>

      <div class="rounded-lg border border-default bg-default p-6">
        <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt class="text-sm text-muted">
              暱稱
            </dt>
            <dd class="mt-1 break-words font-medium">
              {{ profile.nickname }}
            </dd>
          </div>
          <div>
            <dt class="text-sm text-muted">
              Email（註冊後不可修改）
            </dt>
            <dd class="mt-1 break-all">
              {{ profile.email }}
            </dd>
          </div>
          <div>
            <dt class="text-sm text-muted">
              Email 驗證狀態
            </dt>
            <dd class="mt-1">
              {{ profile.isEmailVerified ? '已驗證' : '尚未驗證' }}
            </dd>
          </div>
          <div>
            <dt class="text-sm text-muted">
              系統角色
            </dt>
            <dd class="mt-1">
              {{ profile.role === 'ADMIN' ? '管理員' : '一般會員' }}
            </dd>
          </div>
          <div>
            <dt class="text-sm text-muted">
              平均評價
            </dt>
            <dd class="mt-1">
              {{ profile.averageRating === null ? '尚無評價' : `${profile.averageRating.toFixed(1)} / 5` }}
            </dd>
          </div>
          <div>
            <dt class="text-sm text-muted">
              刊登數量
            </dt>
            <dd class="mt-1">
              {{ profile.listingCount }}
            </dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="text-sm text-muted">
              註冊時間
            </dt>
            <dd class="mt-1">
              {{ formatTaipeiDateTime(profile.registeredAt) }}
            </dd>
          </div>
        </dl>
      </div>

      <form
        data-testid="nickname-form"
        class="space-y-4 rounded-lg border border-default bg-default p-6"
        @submit.prevent="onUpdateNickname"
      >
        <h2 class="text-lg font-semibold">
          修改暱稱
        </h2>
        <div class="space-y-1.5">
          <label for="profile-nickname" class="block text-sm font-medium">
            暱稱
          </label>
          <input
            id="profile-nickname"
            v-model="nicknameInput"
            name="nickname"
            type="text"
            required
            class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
          >
        </div>
        <p v-if="nicknameMessage" role="status" class="text-sm text-success">
          {{ nicknameMessage }}
        </p>
        <p v-if="nicknameError" role="alert" class="text-sm text-error">
          {{ nicknameError }}
        </p>
        <button
          type="submit"
          :disabled="nicknameSubmitting"
          class="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted hover:opacity-90 disabled:opacity-50"
        >
          {{ nicknameSubmitting ? '儲存中…' : '儲存暱稱' }}
        </button>
      </form>

      <form
        data-testid="password-form"
        method="post"
        class="space-y-4 rounded-lg border border-default bg-default p-6"
        @submit.prevent="onChangePassword"
      >
        <h2 class="text-lg font-semibold">
          修改密碼
        </h2>
        <p class="text-sm text-muted">
          新密碼須至少 8 個字元、最多 72 個 UTF-8 位元組，且包含至少一個英文字母與一個數字。
        </p>
        <div class="space-y-1.5">
          <label for="current-password" class="block text-sm font-medium">
            目前密碼
          </label>
          <input
            id="current-password"
            v-model="currentPassword"
            name="currentPassword"
            type="password"
            autocomplete="current-password"
            required
            class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
          >
        </div>
        <div class="space-y-1.5">
          <label for="new-password" class="block text-sm font-medium">
            新密碼
          </label>
          <input
            id="new-password"
            v-model="newPassword"
            name="newPassword"
            type="password"
            autocomplete="new-password"
            required
            class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
          >
        </div>
        <p v-if="passwordMessage" role="status" class="text-sm text-success">
          {{ passwordMessage }}
        </p>
        <p v-if="passwordError" role="alert" class="text-sm text-error">
          {{ passwordError }}
        </p>
        <button
          type="submit"
          :disabled="passwordSubmitting"
          class="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted hover:opacity-90 disabled:opacity-50"
        >
          {{ passwordSubmitting ? '更新中…' : '更新密碼' }}
        </button>
      </form>

      <section aria-labelledby="delete-account-heading" class="space-y-4 rounded-lg border border-error/40 bg-default p-6">
        <h2 id="delete-account-heading" class="text-lg font-semibold">
          刪除帳號
        </h2>
        <p class="text-sm text-muted">
          刪除後無法恢復登入，在售刊登會下架。歷史交易和評價仍會保留，公開署名將改為「已刪除使用者」。
        </p>
        <div v-if="deletionCompleted && !deletionSubmitting" class="space-y-2">
          <p role="status" class="text-sm">
            帳號已刪除。
          </p>
          <NuxtLink to="/auth/login" class="inline-flex min-h-11 items-center text-sm text-primary hover:underline">
            前往登入
          </NuxtLink>
        </div>
        <button
          v-else-if="!showDeletionForm"
          type="button"
          class="min-h-11 rounded-md border border-error px-4 py-2 text-sm font-medium text-error hover:bg-elevated"
          @click="showDeletionForm = true"
        >
          刪除帳號
        </button>
        <form v-else method="post" class="space-y-4" @submit.prevent="onDeleteAccount">
          <div class="space-y-1.5">
            <label for="deletion-password" class="block text-sm font-medium">
              目前密碼
            </label>
            <input
              id="deletion-password"
              v-model="deletionPassword"
              name="currentPassword"
              type="password"
              autocomplete="current-password"
              required
              class="min-h-11 w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-primary"
            >
          </div>
          <p v-if="deletionError" role="alert" class="text-sm text-error">
            {{ deletionError }}
          </p>
          <div class="flex flex-wrap gap-3">
            <button
              type="submit"
              :disabled="deletionSubmitting"
              class="min-h-11 rounded-md bg-error px-4 py-2 text-sm font-medium text-inverted hover:opacity-90 disabled:opacity-50"
            >
              {{ deletionSubmitting ? '刪除中…' : '確認刪除帳號' }}
            </button>
            <button
              type="button"
              :disabled="deletionSubmitting"
              class="min-h-11 rounded-md border border-default px-4 py-2 text-sm font-medium hover:bg-elevated disabled:opacity-50"
              @click="cancelDeletion"
            >
              取消
            </button>
          </div>
        </form>
      </section>
    </div>
  </section>
</template>
