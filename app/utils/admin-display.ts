import type { AdminDisputeSummary, AdminListingSummary, AdminOrderSummary, AdminUserSummary, AuditLogDto } from '#shared/types/admin'

type BusinessRow = AdminUserSummary | AdminListingSummary | AdminOrderSummary | AdminDisputeSummary
export type AdminRow = BusinessRow | AuditLogDto

const labels = {
  ACTIVE: '在售中', INACTIVE: '已下架', SOLD: '已售出', LOCKED: '已鎖定',
  PENDING_SHIPMENT: '待出貨', SHIPPING: '運送中', PENDING_CONFIRMATION: '待確認收貨',
  DISPUTED: '爭議處理中', COMPLETED: '訂單完成', CANCELLED: '已取消',
  PENDING: '待裁決', BUYER_FAVORED: '買家有理', SELLER_FAVORED: '賣家有理',
}

export function adminStatus(row: BusinessRow) {
  if ('nickname' in row) {
    if (row.deletedAt) return '已刪帳'
    if (!row.isActive) return '已停用'
    return row.role === 'ADMIN' ? '管理員' : '一般會員'
  }
  return labels['status' in row ? row.status : row.ruling]
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function adminTimestamp(value: string | null) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

const currency = new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 })

export function adminPrice(price: number) {
  return currency.format(price)
}
