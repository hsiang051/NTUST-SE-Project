<script setup lang="ts">
import type { UserProfileDto } from '#shared/types/account'
import type { AdminUserDetail, AdminUserSummary, Page } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const RELOAD_ERROR_MESSAGE = '帳號異動已完成，但重新載入最新資料失敗，請重新整理頁面確認，請勿重複提交。'
const requestFetch = useRequestFetch()

const currentAdminId = ref('')
const items = ref<AdminUserSummary[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const detailLoading = ref(false)
const activeTargetId = ref<string | null>(null)
const selected = ref<AdminUserDetail | null>(null)
const actionPending = ref(false)
const feedback = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

let listRequestSeq = 0
let detailRequestSeq = 0

async function loadCurrentAdmin() {
  try {
    const profile = await requestFetch<UserProfileDto>('/api/auth/me')
    currentAdminId.value = profile.id
  }
  catch {
    currentAdminId.value = ''
  }
}

async function loadUsers(options?: { preserveFeedback?: boolean }) {
  const seq = ++listRequestSeq
  loading.value = true
  if (!options?.preserveFeedback) errorMessage.value = null
  try {
    const result = await requestFetch<Page<AdminUserSummary>>('/api/admin/users', {
      query: { page: page.value, pageSize: PAGE_SIZE },
    })
    if (seq !== listRequestSeq) return
    items.value = result.items
    total.value = result.total
  }
  catch {
    if (seq !== listRequestSeq) return
    errorMessage.value = options?.preserveFeedback
      ? RELOAD_ERROR_MESSAGE
      : '無法載入使用者列表，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

async function fetchUserDetail(userId: string, options?: { preserveFeedback?: boolean }) {
  const seq = ++detailRequestSeq
  activeTargetId.value = userId
  selected.value = null
  detailLoading.value = true
  if (!options?.preserveFeedback) {
    errorMessage.value = null
    feedback.value = null
  }
  try {
    const detail = await requestFetch<AdminUserDetail>(`/api/admin/users/${userId}`)
    if (seq !== detailRequestSeq) return
    selected.value = detail
  }
  catch {
    if (seq !== detailRequestSeq) return
    errorMessage.value = options?.preserveFeedback
      ? RELOAD_ERROR_MESSAGE
      : '無法載入使用者詳情，請稍後重試。'
  }
  finally {
    if (seq === detailRequestSeq) detailLoading.value = false
  }
}

async function openUser(userId: string) {
  if (actionPending.value) return
  await fetchUserDetail(userId)
}

async function runAction(userId: string, action: 'suspend' | 'restore' | 'grant-admin') {
  if (actionPending.value || detailLoading.value || selected.value?.id !== userId) return
  actionPending.value = true
  errorMessage.value = null
  feedback.value = null
  try {
    await requestFetch(`/api/admin/users/${userId}/${action}`, { method: 'POST' })
  }
  catch {
    errorMessage.value = '操作失敗，請確認帳號狀態與管理員保護條件後重試。'
    actionPending.value = false
    return
  }

  feedback.value = '帳號狀態已更新並留存稽核紀錄。'
  const shouldReloadDetail = activeTargetId.value === userId
  actionPending.value = false

  await Promise.all([
    loadUsers({ preserveFeedback: true }),
    shouldReloadDetail ? fetchUserDetail(userId, { preserveFeedback: true }) : Promise.resolve(),
  ])
}

function changePage(nextPage: number) {
  if (actionPending.value || loading.value) return
  detailRequestSeq++
  activeTargetId.value = null
  selected.value = null
  detailLoading.value = false
  feedback.value = null
  page.value = nextPage
  void loadUsers()
}

await Promise.all([loadCurrentAdmin(), loadUsers()])
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <header>
      <h1 class="text-2xl font-bold text-highlighted">使用者管理</h1>
      <p class="mt-1 text-sm text-muted">查閱所有會員（含歷史已刪帳帳號），並管理帳號狀態與角色權限。</p>
    </header>

    <p v-if="feedback" role="status" class="rounded-md border border-success/40 bg-success/10 p-3 text-sm text-success">
      {{ feedback }}
    </p>
    <p v-if="errorMessage" role="alert" class="rounded-md border border-error/40 bg-error/10 p-3 text-sm text-error">
      {{ errorMessage }}
    </p>

    <RecordTable
      :items="items"
      :page="page"
      :page-size="PAGE_SIZE"
      :total="total"
      :pending="loading"
      :disabled="actionPending"
      @select="openUser"
      @page="changePage"
    />

    <p v-if="detailLoading" class="py-6 text-center text-sm text-muted">
      詳情載入中…
    </p>

    <RecordDetail
      v-if="selected"
      :item="selected"
      :current-admin-id="currentAdminId"
      :pending="actionPending"
      @suspend="userId => runAction(userId, 'suspend')"
      @restore="userId => runAction(userId, 'restore')"
      @grant-admin="userId => runAction(userId, 'grant-admin')"
    />
  </div>
</template>
