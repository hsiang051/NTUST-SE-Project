import type { ListingAction, ListingActor, ListingStatus } from '#shared/types/listing'

export interface PublishRequirementsInput {
  conditionDescription: string
  price: number
  photoPaths: string[]
  photoDeclaration: boolean
  inStockConfirmed?: boolean
}

export const ListingPolicy = {
  canPerformAction(_action: ListingAction, _status: ListingStatus): boolean {
    throw new Error('NOT_IMPLEMENTED')
  },

  assertAllowedAction(_action: ListingAction, _status: ListingStatus): void {
    throw new Error('NOT_IMPLEMENTED')
  },

  assertOwner(_actorId: string, _sellerId: string): void {
    throw new Error('NOT_IMPLEMENTED')
  },

  assertActorAccess(_actor: ListingActor, _options: { requireVerified: boolean }): void {
    throw new Error('NOT_IMPLEMENTED')
  },

  assertPublishRequirements(_input: PublishRequirementsInput): void {
    throw new Error('NOT_IMPLEMENTED')
  },
}
