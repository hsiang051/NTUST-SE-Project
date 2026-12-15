<script setup lang="ts">
import type { UserProfileDto } from '#shared/types/account'
import type { AdminUserDetail, AdminUserSummary, Page } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 20
const requestFetch = useRequestFetch()

const currentAdminId = ref('')
const items = ref<AdminUserSummary[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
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

async function loadUsers() {
  const seq = ++listRequestSeq
  loading.value = true
  errorMessage.value = null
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
    errorMessage.value = '無法載入使用者列表，請稍後重試。'
  }
  finally {
    if (seq === listRequestSeq) loading.value = false
  }
}

async function openUser(userId: string) {
  const seq = ++detailRequestSeq
  errorMessage.value = null
  feedback.value = null
  try {
    const detail = await requestFetch<AdminUserDetail>(`/api/admin/users/${userId}`)
    if (seq !== detailRequestSeq) return
    selected.value = detail
  }
  catch {
    if (seq !== detailRequestSeq) return
    errorMessage.value = '無法載入使用者詳情，請稍後重試。'
  }
}

async function runAction(userId: string, action: 'suspend' | 'restore' | 'grant-admin') {
  actionPending.value = true
  errorMessage.value = null
  feedback.value = null
  try {
    await $fetch(`/api/admin/users/${userId}/${action}`, { method: 'POST' })
    const [listResult, detailResult] = await Promise.all([
      $fetch<Page<AdminUserSummary>>('/api/admin/users', { query: { page: page.value, pageSize: PAGE_SIZE } }),
      $fetch<AdminUserDetail>(`/api/admin/users/${userId}`),
    ])
    items.value = listResult.items
    total.value = listResult.total
    selected.value = detailResult
    feedback.value = '帳號狀態已更新並留存稽核紀錄。'
  }
  catch {
    errorMessage.value = '操作失敗，請確認帳號狀態與管理員保護條件後重試。'
  }
  finally {
    actionPending.value = false
  }
}

function changePage(nextPage: number) {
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
      @select="openUser"
      @page="changePage"
    />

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
