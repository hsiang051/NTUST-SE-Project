<script setup lang="ts">
import type { AdminDisputeDetail, AdminListingDetail, AdminUserDetail, MaskedOrderDetail, Ruling } from '#shared/types/admin'
import { adminPrice, adminStatus, adminTimestamp } from '~/utils/admin-display'

const props = defineProps<{
  item: AdminUserDetail | AdminListingDetail | MaskedOrderDetail | AdminDisputeDetail
  currentAdminId: string
  pending?: boolean
}>()
const emit = defineEmits<{
  suspend: [id: string]
  restore: [id: string]
  grantAdmin: [id: string]
  forceDelist: [id: string]
  adjudicate: [id: string, ruling: Ruling]
}>()

const fields = computed(() => {
  const row = props.item
  if ('nickname' in row) {
    return {
      電子郵件: row.deletedAt ? null : row.email, 驗證狀態: row.isEmailVerified ? '已驗證' : '未驗證',
      角色: row.role === 'ADMIN' ? '管理員' : '一般會員', 註冊時間: adminTimestamp(row.registeredAt),
      平均評價: row.averageRating, 刊登數: row.listingCount, 刪帳時間: adminTimestamp(row.deletedAt),
    }
  }
  if ('ruling' in row) {
    return {
      訂單編號: row.orderId, 提出者: row.initiatorId, 原因: '書況不符', 提出時間: adminTimestamp(row.createdAt),
      買家說明: row.buyerDescription, 賣家回應: row.sellerResponse ?? '尚未回應',
      裁決者: row.ruledByAdminId, 裁決時間: adminTimestamp(row.ruledAt),
    }
  }

  const book = 'book' in row ? row.book : row.bookSnapshot
  const common = {
    書名: book.title, 作者: book.author, ISBN: book.isbn, 出版社: book.publisher, 版次: book.edition,
    分類: book.category, 賣家: row.sellerId, 建立時間: adminTimestamp(row.createdAt), 更新時間: adminTimestamp(row.updatedAt),
  }
  if ('book' in row) {
    return {
      ...common, 書目編號: row.bookId, 售價: adminPrice(row.price), 書況: row.conditionDescription,
      實拍聲明: row.photoDeclaration ? '已確認' : '未確認',
    }
  }
  return {
    ...common, 刊登編號: row.listingId, 買家: row.buyerId, 成交價: adminPrice(row.closingPrice),
    下單時書況: row.snapshotCondition, 配送方式: row.deliveryType === 'HOME_DELIVERY' ? '宅配' : '超商取貨',
    物流方式: row.shipment?.shippingMethod, 追蹤編號: row.shipment?.trackingNumber,
    出貨時間: adminTimestamp(row.shipment?.shippedAt ?? null), 取貨時間: adminTimestamp(row.shipment?.pickedUpAt ?? null),
    出貨期限: adminTimestamp(row.shipDeadline), 確認期限: adminTimestamp(row.confirmDeadline),
    評價期限: adminTimestamp(row.reviewDeadline), 取消者: row.cancelledBy, 取消原因: row.cancelReason,
  }
})

interface Action {
  label: string
  effect: string
  run: () => void
}
const actions = computed<Action[]>(() => {
  const row = props.item
  if ('nickname' in row && !row.deletedAt && row.id !== props.currentAdminId) {
    if (!row.isActive) return [{ label: '恢復帳號', effect: '恢復登入權限，刊登仍維持下架。', run: () => emit('restore', row.id) }]
    const options: Action[] = [{ label: '停用帳號', effect: '帳號將無法登入，所有在售刊登將一併下架。', run: () => emit('suspend', row.id) }]
    if (row.role === 'MEMBER') {
      options.push({ label: '指定管理員', effect: '此會員將取得完整後台權限。', run: () => emit('grantAdmin', row.id) })
    }
    return options
  }
  if ('book' in row && row.status === 'ACTIVE') {
    return [{ label: '強制下架', effect: '此刊登會立即停止販售。', run: () => emit('forceDelist', row.id) }]
  }
  if ('ruling' in row && row.ruling === 'PENDING') {
    return [
      { label: '買家有理', effect: '訂單將取消，刊登將下架。', run: () => emit('adjudicate', row.id, 'BUYER_FAVORED') },
      { label: '賣家有理', effect: '訂單將完成，刊登轉為售出，並開始計算評價期限。', run: () => emit('adjudicate', row.id, 'SELLER_FAVORED') },
    ]
  }
  return []
})
const selected = ref<Action>()
watch(actions, () => { selected.value = undefined }, { flush: 'sync' })

function chooseAction(action: Action) {
  if (!props.pending) selected.value = action
}

function cancelAction() {
  if (!props.pending) selected.value = undefined
}

function confirmAction() {
  if (props.pending || !selected.value) return
  selected.value.run()
  selected.value = undefined
}
</script>

<template>
  <article class="space-y-5 wrap-anywhere" :aria-busy="pending">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-highlighted">
          {{ 'nickname' in item ? item.nickname : 'title' in item ? item.title : 'ruling' in item ? '爭議詳情' : '訂單詳情' }}
        </h2>
        <p class="mt-1 text-sm text-muted">{{ item.id }}</p>
      </div>
      <UBadge color="neutral" variant="subtle">{{ adminStatus(item) }}</UBadge>
    </header>
    <dl class="grid gap-x-6 gap-y-4 border-t border-default pt-5 sm:grid-cols-2">
      <div v-for="(value, label) in fields" :key="label">
        <dt class="text-sm text-muted">{{ label }}</dt>
        <dd class="mt-1 whitespace-pre-wrap">{{ value ?? '—' }}</dd>
      </div>
    </dl>
    <div v-if="'photoUrls' in item" class="flex flex-wrap gap-3">
      <a v-for="(url, index) in item.photoUrls" :key="url" :href="url" target="_blank" rel="noopener noreferrer">
        <img :src="url" :alt="'刊登實拍 ' + (index + 1)" class="size-28 rounded-md object-cover">
      </a>
    </div>
    <slot v-if="'ruling' in item" name="evidence" :dispute="item" />
    <slot v-if="'ruling' in item || 'bookSnapshot' in item" name="recipient" :item="item" />

    <div v-if="selected" class="space-y-3 border-t border-default pt-4" @keydown.esc="cancelAction">
      <p role="alert">{{ selected.effect }}此操作將留下稽核紀錄。</p>
      <div class="flex flex-wrap gap-3">
        <UButton color="neutral" variant="outline" :disabled="pending" @click="cancelAction">取消</UButton>
        <UButton color="error" :disabled="pending" @click="confirmAction">確認{{ selected.label }}</UButton>
      </div>
    </div>
    <div v-else-if="actions.length" class="flex flex-wrap gap-3 border-t border-default pt-4">
      <UButton
        v-for="action in actions" :key="action.label" :disabled="pending" color="neutral"
        variant="outline" @click="chooseAction(action)"
      >{{ action.label }}</UButton>
    </div>
  </article>
</template>
