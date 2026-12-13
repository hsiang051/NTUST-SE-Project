import { z } from 'zod'
import {
  CANCEL_REASON_MAX_LENGTH,
  ORDER_LIST_ROLES,
  ORDER_PAGE_DEFAULT,
  ORDER_PAGE_SIZE_DEFAULT,
  ORDER_PAGE_SIZE_MAX,
  RECIPIENT_ADDRESS_MAX_LENGTH,
  RECIPIENT_NAME_MAX_LENGTH,
  RECIPIENT_PHONE_MAX_LENGTH,
  RECIPIENT_PHONE_MIN_LENGTH,
  RECIPIENT_PHONE_PATTERN,
  SHIPPING_METHOD_MAX_LENGTH,
  STORE_CHAIN_MAX_LENGTH,
  STORE_NAME_MAX_LENGTH,
  TRACKING_NUMBER_MAX_LENGTH,
  TRACKING_NUMBER_PATTERN,
} from '../constants/order'
import {
  ORDER_STATUSES,
  type CancelOrderInput,
  type CreateOrderInput,
  type ListOrdersQueryInput,
  type OrderIdInput,
  type ShipOrderInput,
} from '../types/order'

function codePointLength(value: string): number {
  return Array.from(value).length
}

function trimAsciiSpaces(value: string): string {
  return value.replace(/^ +| +$/g, '')
}

function requiredBoundedText(label: string, max: number) {
  return z
    .string({ message: `${label}為必填` })
    .trim()
    .superRefine((value, ctx) => {
      const length = codePointLength(value)
      if (length < 1) {
        ctx.addIssue({
          code: 'custom',
          message: `${label}不可為空`,
        })
      }
      else if (length > max) {
        ctx.addIssue({
          code: 'custom',
          message: `${label}不可超過 ${max} 字`,
        })
      }
    })
}

const RecipientPhoneSchema = z
  .string({ message: '收件人電話為必填' })
  .transform(trimAsciiSpaces)
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length < RECIPIENT_PHONE_MIN_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        message: '收件人電話長度不足',
      })
    }
    else if (length > RECIPIENT_PHONE_MAX_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        message: `收件人電話最多 ${RECIPIENT_PHONE_MAX_LENGTH} 字元`,
      })
    }
    if (!RECIPIENT_PHONE_PATTERN.test(value)) {
      ctx.addIssue({
        code: 'custom',
        message: '收件人電話格式不正確',
      })
    }
  })

const TrackingNumberSchema = z
  .string({ message: '模擬託運單號為必填' })
  .trim()
  .superRefine((value, ctx) => {
    const length = codePointLength(value)
    if (length < 1) {
      ctx.addIssue({
        code: 'custom',
        message: `模擬託運單號為必填（1～${TRACKING_NUMBER_MAX_LENGTH} 字元）`,
      })
    }
    else if (length > TRACKING_NUMBER_MAX_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        message: `模擬託運單號不可超過 ${TRACKING_NUMBER_MAX_LENGTH} 字元`,
      })
    }
    if (!TRACKING_NUMBER_PATTERN.test(value)) {
      ctx.addIssue({
        code: 'custom',
        message: '模擬託運單號僅接受英文字母、數字與連字號 (-)',
      })
    }
  })

const BaseRecipientFields = {
  listingId: z.uuid('刊登編號格式不正確'),
  recipientName: requiredBoundedText('收件人姓名', RECIPIENT_NAME_MAX_LENGTH),
  recipientPhone: RecipientPhoneSchema,
}

export const OrderIdParamSchema: z.ZodType<OrderIdInput> = z.strictObject({
  id: z.uuid('訂單編號格式不正確'),
})

export const CreateOrderSchema: z.ZodType<CreateOrderInput> = z.discriminatedUnion('deliveryType', [
  z.strictObject({
    ...BaseRecipientFields,
    deliveryType: z.literal('HOME_DELIVERY'),
    recipientAddress: requiredBoundedText('宅配地址', RECIPIENT_ADDRESS_MAX_LENGTH),
  }),
  z.strictObject({
    ...BaseRecipientFields,
    deliveryType: z.literal('CONVENIENCE_STORE'),
    storeChain: requiredBoundedText('超商名稱', STORE_CHAIN_MAX_LENGTH),
    storeName: requiredBoundedText('門市名稱', STORE_NAME_MAX_LENGTH),
  }),
])

export const ShipOrderSchema: z.ZodType<ShipOrderInput> = z.strictObject({
  shippingMethod: requiredBoundedText('物流方式', SHIPPING_METHOD_MAX_LENGTH),
  trackingNumber: TrackingNumberSchema,
})

export const CancelOrderSchema: z.ZodType<CancelOrderInput> = z.strictObject({
  reason: z
    .string({ message: '取消備註格式不正確' })
    .trim()
    .superRefine((value, ctx) => {
      if (codePointLength(value) > CANCEL_REASON_MAX_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          message: `取消備註最多 ${CANCEL_REASON_MAX_LENGTH} 字`,
        })
      }
    })
    .optional(),
})

export const ListOrdersQuerySchema: z.ZodType<ListOrdersQueryInput> = z.strictObject({
  role: z.enum(ORDER_LIST_ROLES).default('all'),
  status: z.enum(ORDER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(ORDER_PAGE_DEFAULT),
  pageSize: z.coerce.number().int().min(1).max(ORDER_PAGE_SIZE_MAX).default(ORDER_PAGE_SIZE_DEFAULT),
})
