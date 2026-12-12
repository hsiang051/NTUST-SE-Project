import type { DisputeReason } from '#shared/types/after-sales'
import { z } from 'zod'

interface CreateDisputeInput {
  orderId: string
  reason: DisputeReason
  description: string
  evidencePhotoPaths: string[]
}

interface SellerDisputeResponseInput {
  response: string
  evidencePhotoPaths: string[]
}

export const CreateDisputeSchema = z.unknown().transform<CreateDisputeInput>(() => {
  throw new Error('CreateDisputeSchema is not implemented')
})

export const SellerDisputeResponseSchema = z.unknown().transform<SellerDisputeResponseInput>(() => {
  throw new Error('SellerDisputeResponseSchema is not implemented')
})
