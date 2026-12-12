import type { UserProfileDto } from '#shared/types/account'
import type {
  AdminDisputeDetail, AdminDisputeSummary, AdminListingDetail, AdminListingSummary,
  AdminOrderSummary, AdminUserDetail, AdminUserSummary, AuditLogDto, DeadlineKind,
  DeadlineSettings, MaskedOrderDetail, Page, PageQuery, RecipientPiiContext, RecipientPiiDto, Ruling,
} from '#shared/types/admin'

// Matches Shared Infra AuthContext. Never derived from client-supplied fields.
export interface AdminActor extends Pick<UserProfileDto, 'role' | 'email' | 'isEmailVerified'> {
  userId: string
  isActive: boolean
}

type VerifiedRecipientPiiContext = RecipientPiiContext & { orderId: string }
type List<T> = (actor: AdminActor, page: PageQuery) => Promise<Page<T>>
type ById<T> = (actor: AdminActor, id: string) => Promise<T>

export interface AdminRepository {
  readDeadlineSettings(): Promise<DeadlineSettings>
  updateDeadlineHours(actorId: string, kind: DeadlineKind, hours: number): Promise<DeadlineSettings>
  listAuditLogs(actorId: string, page: PageQuery): Promise<Page<AuditLogDto>>
}

// Only the public operations consumed by Admin (SDS §4.4).
export interface AdminDependencies {
  account: {
    listUsersForAdmin: List<AdminUserSummary>
    getUserForAdmin: ById<AdminUserDetail>
    setUserActiveStatus(operatorId: string, targetUserId: string, isActive: boolean): Promise<UserProfileDto>
    grantAdmin: ById<void>
  }
  listing: {
    listListingsForAdmin: List<AdminListingSummary>
    getListingForAdmin: ById<AdminListingDetail>
    forceDelistForAdmin: ById<void>
  }
  order: {
    listOrdersForAdmin: List<AdminOrderSummary>
    getOrderDetailForAdmin: ById<MaskedOrderDetail>
    getRecipientPiiForAdmin(actor: AdminActor, id: string, context: VerifiedRecipientPiiContext): Promise<RecipientPiiDto>
  }
  disputes: {
    listDisputesForAdmin: List<AdminDisputeSummary>
    getDisputeForAdmin: ById<AdminDisputeDetail>
    adjudicateDispute(actor: AdminActor, id: string, input: { ruling: Ruling }): Promise<AdminDisputeDetail>
  }
  repository: AdminRepository
}

export interface AdminService {
  listUsers: List<AdminUserSummary>
  getUser: ById<AdminUserDetail>
  setUserActiveStatus(actor: AdminActor, id: string, isActive: boolean): Promise<void>
  grantAdmin: ById<void>
  listListings: List<AdminListingSummary>
  getListing: ById<AdminListingDetail>
  forceDelistListing: ById<void>
  listOrders: List<AdminOrderSummary>
  getOrder: ById<MaskedOrderDetail>
  viewRecipientPii(actor: AdminActor, id: string, context: RecipientPiiContext): Promise<RecipientPiiDto>
  listDisputes: List<AdminDisputeSummary>
  getDispute: ById<AdminDisputeDetail>
  adjudicateDispute(actor: AdminActor, id: string, ruling: Ruling): Promise<void>
  getDeadlineSettings(actor: AdminActor): Promise<DeadlineSettings>
  setDeadlineHours(actor: AdminActor, kind: DeadlineKind, hours: number): Promise<DeadlineSettings>
  listAuditLogs: List<AuditLogDto>
}
