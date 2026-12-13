import { z } from 'zod'
import type {
  CancelOrderInput,
  CreateOrderInput,
  ListOrdersQueryInput,
  OrderIdInput,
  ShipOrderInput,
} from '../types/order'

function unimplementedSchema<T>(name: string): z.ZodType<T> {
  return z.custom<T>(() => {
    throw new Error(`${name} not implemented`)
  })
}

export const OrderIdParamSchema = unimplementedSchema<OrderIdInput>('OrderIdParamSchema')
export const CreateOrderSchema = unimplementedSchema<CreateOrderInput>('CreateOrderSchema')
export const ShipOrderSchema = unimplementedSchema<ShipOrderInput>('ShipOrderSchema')
export const CancelOrderSchema = unimplementedSchema<CancelOrderInput>('CancelOrderSchema')
export const ListOrdersQuerySchema = unimplementedSchema<ListOrdersQueryInput>('ListOrdersQuerySchema')
