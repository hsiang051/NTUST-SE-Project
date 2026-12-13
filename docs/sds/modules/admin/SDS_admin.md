# SDS-MOD-06：後台管理模組（Admin Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-06` |
| 版本與狀態 | `v1.1`（2026-12-10，實作前設計基線候選；依 #34 最終整合檢查更新） |
| 負責組員 | `@hsiang051`（[Issue #12](https://github.com/hsiang051/NTUST-SE-Project/issues/12)） |
| 設計基線 | `v1.0` + AI Design Review 修訂（PR #33、#38～#40） |
| 對應程式碼目錄 | `app/pages/admin/`、`app/components/admin/`、`server/api/admin/`、`server/modules/admin/`、`shared/schemas/admin.schema.ts`、`tests/unit/admin/` |
| 同資料夾圖檔 | [類別圖](./admin_class_diagram.mmd) ｜ [稽核循序圖](./admin_audit_sequence.mmd) |
| 參考文件 | [SRS v1.0](../../../SRS.md) ｜ [UML v1.2](../../../uml/UML_DIAGRAMS.md) ｜ [SDS 總覽](../../README.md) ｜ [架構總覽](../../architecture/02_architecture_overview.md) ｜ [設計決策](../../architecture/03_design_decisions.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) |
| Part A 紀錄 | [Admin AI Usage Log](./admin_ai_usage_log.md) |

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

Admin 提供管理員專用的帳號、刊登、訂單和爭議後台，以及期限設定和永久稽核查詢。訂單狀態由 Order 的正常流程或 After-Sales 的爭議裁決推進。違規處置沿用強制下架，獨立檢舉受理佇列依 Q-016 排除。

### 1.1 分配之 SRS 需求

| 需求 | Admin 責任 |
| :--- | :--- |
| `FR-020` | 查閱使用者列表與詳情、停用及恢復；由 Account 執行狀態異動。 |
| `FR-021` | 查閱全部刊登、強制下架違規在售刊登；由 Listing 執行狀態異動。 |
| `FR-022`、`NFR-002` | 查閱全部訂單與詳情；裁決以外的後台訂單操作皆為唯讀。 |
| `FR-023`、協作 `FR-018` | 查閱全部爭議及雙方證據，將兩種裁決指令委派 After-Sales。 |
| `FR-028`、`BR-012` | 調整出貨、確認收貨、評價期限。允許 1～720 整數小時，僅影響尚未開始計時的階段。 |
| `NFR-005` | 後台端點統一驗證有效管理員身分。支援系統預設與現任管理員指定。 |
| `NFR-006` | 後台異動及顯式收件資訊查閱須留存永久稽核，僅管理員可查。 |
| `NFR-009` | 收件資訊限處理訂單或相關爭議時顯式查閱，回傳前須寫入稽核。 |

### 1.2 所有權與整合邊界

| 主責模組 | Admin 的依賴 |
| :--- | :--- |
| Admin | 擁有 `public.system_settings`。維護後台端點、查閱個資的業務情境及跨模組流程。 |
| [Account](../account/SDS_account.md) | 擁有 `users` 與帳號生命週期。沿用 `setUserActiveStatus(operatorId, targetUserId, isActive)`；後台查詢、角色指定及交易內稽核的介面見 §4.4、§6.3。 |
| [Listing](../listing/SDS_listing.md) | 擁有書目、刊登、照片與刊登狀態規則。後台全量查閱及強制下架所需公開介面見 §4.4。 |
| [Order](../order/SDS_order.md) | 擁有訂單、物流與收件資訊。以 `getOrderDetailForAdmin` 提供遮罩詳情，以 `getRecipientPiiForAdmin` 提供顯式查閱；全量列表的唯讀介面見 §4.4。 |
| [After-Sales](../after-sales/SDS_after_sales.md) | 擁有爭議、證據關聯及裁決。§4.4 定義案件列表、詳情與裁決的公開契約。 |
| [Shared Infra](../shared-infra/SDS_shared_infra.md) | 擁有守衛、資料庫 Client、證據簽章、共用錯誤格式、`audit_logs` 及到期排程。交易內稽核入口、稽核查詢與角色指定事件見 §6.3。 |
| [Browse](../browse/SDS_browse.md) | 公開搜尋與詳情沿用 Listing 的 `ACTIVE` 投影。停用與強制下架的結果透過刊登狀態反映。 |

## 2. 元件設計說明（Component Design Description）

| 元件 | 檔案路徑 | 職責 | 依賴 |
| :--- | :--- | :--- | :--- |
| Admin Routes | `server/api/admin/` | 執行守衛與 Zod 驗證、呼叫 Service、設定敏感回應標頭、轉換 HTTP 錯誤。 | `ServerGuards`、`AdminService`、`toHttpError` |
| `AdminService` | `server/modules/admin/admin.service.ts` | 編排查詢與指令，核對個資查閱情境，映射回應欄位。 | `AdminPolicy`、`AdminRepository`、Account／Listing／Order／After-Sales 公開 Service |
| `AdminPolicy` | `server/modules/admin/admin.policy.ts` | 以純函式檢查有效管理員及爭議與訂單的關聯。 | 共用型別 |
| `AdminRepository`、`SupabaseAdminRepository` | `server/modules/admin/admin.repository.ts` | 讀取期限設定與共用稽核投影，呼叫期限更新 RPC。 | Shared Infra Client Provider、RLS、`update_deadline_hours` |
| 後台頁面 | `app/pages/admin/`、`app/components/admin/` | 呈現列表、詳情、顯式查閱按鈕、管理操作與結果。 | Admin API、Shared Infra 後台版型 |

`SupabaseAdminRepository` 封裝 Admin 的 Supabase 存取。業務資料查詢與異動經各主責 Service。跨模組介面的設計狀態見 §4.4。

[Mermaid 類別圖原始檔](./admin_class_diagram.mmd)

```mermaid
classDiagram
    direction LR

    class AdminRoutes {
        +handleAdminRequest()
    }
    class ServerGuards {
        +requireAdmin(event) AuthContext
    }
    class AdminService {
        +listUsers(actor, page) Page
        +getUser(actor, userId) AdminUserDetail
        +setUserActiveStatus(actor, userId, isActive)
        +grantAdmin(actor, userId)
        +listListings(actor, page) Page
        +getListing(actor, listingId) AdminListingDetail
        +forceDelistListing(actor, listingId)
        +listOrders(actor, page) Page
        +getOrder(actor, orderId) MaskedOrderDetail
        +viewRecipientPii(actor, orderId, context) RecipientPiiDto
        +listDisputes(actor, page) Page
        +getDispute(actor, disputeId) AdminDisputeDetail
        +adjudicateDispute(actor, disputeId, ruling)
        +getDeadlineSettings(actor) DeadlineSettings
        +setDeadlineHours(actor, kind, hours) DeadlineSettings
        +listAuditLogs(actor, page) Page
    }
    class AdminPolicy {
        +assertActiveAdmin(actor)
        +assertDisputeOrder(disputeOrderId, orderId)
    }
    class AdminRepository {
        <<interface>>
        +readDeadlineSettings() DeadlineSettings
        +updateDeadlineHours(actorId, kind, hours) DeadlineSettings
        +listAuditLogs(actorId, page) Page
    }
    class AccountService
    class ListingService
    class OrderService {
        +listOrdersForAdmin(actor, page) Page~AdminOrderSummary~
        +getOrderDetailForAdmin(actor, orderId) MaskedOrderDetail
        +getRecipientPiiForAdmin(actor, orderId, verifiedContext) RecipientPiiDto
    }
    class DisputeService
    class AuditLogService {
        +record(entry)
    }

    AdminRoutes --> ServerGuards
    AdminRoutes --> AdminService
    AdminService --> AdminPolicy
    AdminService --> AdminRepository
    AdminService --> AccountService
    AdminService --> ListingService
    AdminService --> OrderService
    AdminService --> DisputeService
    OrderService --> AuditLogService : 顯式收件資料查閱
```

## 3. 核心流程與演算法（Workflows and Algorithms）

### 3.1 使用者停用、恢復與管理員指定

1. Nitro 取得有效的 `AuthContext`。Admin 呼叫 Account 的 `setUserActiveStatus(actor.userId, userId, isActive)` 或指定管理員介面。操作者 ID 來自伺服器端驗證結果。
2. Account 的交易重驗操作者為有效管理員，鎖定並檢查目標使用者。目標已刪除或不存在回 `404`。停用自己，或停用後將無有效管理員，回 `409 CONFLICT`。對已處於目標活躍狀態的帳號重送停用或恢復，回成功並維持原異動紀錄。
3. 停用時，Account 在同一筆交易更新 `users.is_active`，協調 Listing 將該使用者的 `ACTIVE` 刊登轉為 `INACTIVE`，追加一筆 `USER_SUSPEND`。該筆紀錄的對象為使用者，前後狀態記錄活躍旗標，備註或後狀態另記下架數量。與下單競爭時，先完成帳號與刊登鎖內異動的一方決定結果。已鎖定與已售出的刊登及既有訂單遵循原有流程。
4. 恢復時只切回 `is_active`，寫入 `USER_RESTORE`。賣家透過既有 Listing 流程手動確認在庫、更新書況並重上架。登入與各端點對停用帳號的處置沿用 `requireAuth`。
5. 系統初始管理員由有權限的部署人員依 Migration README 完成 Auth 身分及應用程式帳號初始化後指定。現任有效管理員可指定有效 `MEMBER` 成為 `ADMIN`；Account 在同一筆交易寫入角色變更與 `USER_ADMIN_GRANT`。重送至已有效的 `ADMIN` 回成功，停用中的目標須先恢復。角色授權只提供這個單向操作。

Account／Listing 的交易順序與有效管理員檢核見 §6.3。上述異動均於業務與稽核提交後回應。

### 3.2 刊登審閱與強制下架

1. 後台列表涵蓋四種刊登狀態。Admin 透過 Listing 的後台讀取介面取得刊登、書目及照片投影。
2. 強制下架委派 Listing。其 RPC 重驗管理員身分、鎖定目標刊登，僅接受 `ACTIVE → INACTIVE`。不存在回 `404`；狀態已被下單或其他操作改變時回 `409 INVALID_STATE_TRANSITION`。
3. 同一筆交易追加 `LISTING_FORCE_DELIST`，對象為刊登，記錄狀態前後值及處置類型。下架保留照片與原有公開 URL。賣家若要重新刊登，沿用原有手動上架檢核，無須額外申請解除限制。

### 3.3 訂單詳情與顯式查閱收件資訊

1. 管理員可分頁查看所有訂單。普通詳情呼叫 `OrderService.getOrderDetailForAdmin(actor, orderId)`，只讀取安全欄位並固定回傳 `recipientPii: null` 與 `isRecipientPiiMasked: true`。列表與爭議投影僅取各自需要的欄位。
2. 管理員在訂單或爭議詳情點選「查閱收件資訊」，才發出專用 POST。若從爭議頁進入，Admin 由 After-Sales 取得該爭議的 `orderId` 並和路由 ID 比對。查無案件或連到其他訂單時回 `404`，流程止於關聯驗證。
3. 訂單情境使用驗證過的路由訂單 ID，由 Order 在受限查詢中核對訂單存在。爭議情境使用伺服器查到並核對過的訂單 ID 及爭議 ID。Admin 組成必填的 `VerifiedRecipientPiiContext` 後呼叫 `getRecipientPiiForAdmin(actor, orderId, verifiedContext)`。Order 的 `read_order_recipient_pii_for_admin` 同交易鎖定並重驗有效管理員與目標，依情境產生備註並透過 `append_audit_log` 寫入一筆 `RECIPIENT_PII_VIEW`（對象 `ORDER`、該筆訂單 ID，前後狀態為 `null`）。
4. Order 確認稽核寫入成功後，Admin 只回傳 `RecipientPiiDto`。稽核或讀取失敗回共用錯誤。宅配只帶姓名、電話、地址；超商取貨只帶姓名、電話、超商與門市名稱，未適用欄位依 Order DTO 為 `null`。個資回應採 `Cache-Control: private, no-store`。

### 3.4 爭議審閱與裁決

1. Admin 透過 After-Sales 公開介面取得案件與雙方證據引用。開啟附件沿用 `GET /api/uploads/signed-url`，該路由委派 After-Sales 的 `getEvidenceSignedUrl` 完成案件與路徑授權，並取得 300 秒簽章網址。
2. 管理員僅送出 `BUYER_FAVORED` 或 `SELLER_FAVORED`，裁決提交後回 204。After-Sales 的原子 RPC 重驗管理員與訂單 `DISPUTED` 狀態，並確認案件尚待裁決。在同一交易執行合法狀態轉移：
   - `BUYER_FAVORED` 使訂單轉 `CANCELLED`、刊登轉 `INACTIVE`。
   - `SELLER_FAVORED` 使訂單轉 `COMPLETED`、刊登轉 `SOLD`，並快照當時的評價期限。
3. 裁決記錄操作者、前後狀態與依裁決結果產生的系統備註至一筆 `DISPUTE_ADJUDICATE`，與業務資料同時提交。並發裁決由列鎖及狀態重驗保證最多一次成功，已裁決回 `409`。MVP 裁決依 Q-008 無強制期限。
4. 依 SRS 與 Issue #12，永久稽核涵蓋裁決及顯式查閱收件資訊。一般案件或附件審閱沿用身分與案件關聯檢核。詳見 [UML 爭議循序原始檔](../../../uml/05_transaction_sequence_diagram.mmd#L46-L65)。

### 3.5 期限設定與稽核查詢

1. 管理員逐項更新全站期限。Zod 驗證種類及 JSON 整數小時（1～720）；資料庫再次檢核。更新 RPC 鎖定唯一設定列，讀取舊值，寫入指定欄與 `DEADLINE_SETTING_UPDATE`。前後狀態包含期限種類及該項小時值。送出相同值回現況，當次無異動。
2. Order 在下單、買家取貨及人工確認收貨的階段交易讀取有效設定，Shared Infra 排程於自動完成時讀取評價設定。After-Sales 裁決賣家有理亦依同一契約快照。設定提交後才可供其他交易讀取。與階段啟動重疊時，以該階段交易快照設定的讀取時點為界；已保存的各階段截止時間依原值判定。預設 72／72／336 小時，畫面以 `Asia/Taipei` 顯示時間。
3. 稽核列表經 `requireAdmin` 後委派 Shared Infra 的受限讀取 RPC，共用表為唯一紀錄來源。依 `created_at DESC, id DESC` 分頁，顯示操作者、時間、類型、對象、前後狀態及備註。

[Mermaid 稽核循序圖原始檔](./admin_audit_sequence.mmd)

```mermaid
sequenceDiagram
    actor Admin as 管理員
    participant API as Admin API
    participant Guard as ServerGuards
    participant Svc as AdminService
    participant Domain as 主責 Service／Repository
    participant DB as PostgreSQL 原子 RPC
    participant Order as OrderService
    participant Audit as Shared Infra 稽核

    Admin->>API: 請求後台異動或查閱收件資訊
    API->>Guard: requireAdmin(event)
    alt 權限不符
        Guard-->>API: 401／403
        API-->>Admin: 拒絕
    else 有效管理員
        Guard-->>API: AuthContext
        API->>Svc: 已驗證 actor 與 DTO
        alt 後台異動
            Svc->>Domain: 委派業務操作
            Domain->>DB: 受限 RPC，傳入 actorId
            DB->>DB: 重驗角色、鎖定資料、驗證狀態
            DB->>DB: 異動並產生前後狀態
            DB->>Audit: append_audit_log（同交易）
            alt 異動與稽核皆成功
                Audit-->>DB: 已追加
                DB-->>Domain: 提交
                Domain-->>Svc: 成功
                Svc-->>API: 異動結果
                API-->>Admin: 200／204
            else 驗證或寫入失敗
                DB-->>Domain: 回滾
                Domain-->>Svc: AppError
                Svc-->>API: AppError
                API-->>Admin: 共用錯誤格式
            end
        else 一般訂單詳情
            Svc->>Order: getOrderDetailForAdmin(actor, orderId)
            Order-->>Svc: MaskedOrderDetail（安全欄位投影）
            Svc-->>API: MaskedOrderDetail
            API-->>Admin: 200，收件欄位遮罩
        else 顯式查閱收件資訊
            opt 從爭議案件開啟
                Svc->>Domain: 查詢爭議所屬訂單
                Domain-->>Svc: 訂單 ID 或找不到案件
            end
            alt 爭議不存在或與目標訂單不相符
                Svc-->>API: NOT_FOUND
                API-->>Admin: 404
            else Admin 已核對情境及目標訂單
                Svc->>Order: getRecipientPiiForAdmin(actor, orderId, verifiedContext)
                Order->>DB: read_order_recipient_pii_for_admin（可信 actor 與情境）
                DB->>DB: 鎖定並重驗管理員、訂單與適用的爭議關聯
                DB->>Audit: append_audit_log（同交易）
                alt 查閱與稽核皆成功
                    DB-->>Order: 提交並回傳收件欄位
                    Order-->>Svc: RecipientPiiDto
                    Svc-->>API: RecipientPiiDto
                    API-->>Admin: 200，private／no-store
                else 稽核失敗
                    DB-->>Order: 回滾，無收件資訊
                    Order-->>Svc: AppError
                    Svc-->>API: AppError
                    API-->>Admin: 500，無收件資訊
                end
            end
        end
    end
```

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints

每列完整路徑為 `/api/admin` 加上表中路徑，統一經 `requireAdmin`。空 body 的寫入端點接受未送 body 或空物件。所有列表使用 `PageQuery`。`:id` 與 `:kind` 各由 §4.3 欄位規則解析。

| 方法 | 路徑 | 輸入 | 成功回應 | 需求 |
| :--- | :--- | :--- | :--- | :--- |
| GET | `/users` | 分頁 | 200 `Page<AdminUserSummary>` | FR-020 |
| GET | `/users/:id` | 使用者 ID | 200 `AdminUserDetail` | FR-020 |
| POST | `/users/:id/suspend` | 使用者 ID | 204 | FR-020、NFR-006 |
| POST | `/users/:id/restore` | 使用者 ID | 204 | FR-020、NFR-006 |
| POST | `/users/:id/grant-admin` | 使用者 ID | 204 | NFR-005、NFR-006 |
| GET | `/listings` | 分頁 | 200 `Page<AdminListingSummary>` | FR-021 |
| GET | `/listings/:id` | 刊登 ID | 200 `AdminListingDetail` | FR-021 |
| POST | `/listings/:id/force-delist` | 刊登 ID | 204 | FR-021、NFR-006 |
| GET | `/orders` | 分頁 | 200 `Page<AdminOrderSummary>` | FR-022 |
| GET | `/orders/:id` | 訂單 ID | 200 `MaskedOrderDetail` | FR-022、NFR-009 |
| POST | `/orders/:id/recipient-pii` | 訂單 ID、`RecipientPiiContext` | 200 `RecipientPiiDto` | FR-022、NFR-006、NFR-009 |
| GET | `/disputes` | 分頁 | 200 `Page<AdminDisputeSummary>` | FR-023 |
| GET | `/disputes/:id` | 爭議 ID | 200 `AdminDisputeDetail` | FR-018、FR-023 |
| POST | `/disputes/:id/adjudicate` | 爭議 ID、`AdjudicationBody` | 204 | FR-018、FR-023、NFR-002、NFR-006 |
| GET | `/settings/deadlines` | — | 200 `DeadlineSettings` | FR-028 |
| PUT | `/settings/deadlines/:kind` | 種類、`DeadlineHoursBody` | 200 `DeadlineSettings` | FR-028、BR-012、NFR-006 |
| GET | `/audit-logs` | 分頁 | 200 `Page<AuditLogDto>` | NFR-006 |

### 4.2 AdminService 公開方法與回應型別

`AuthContext` 沿用 Shared Infra。跨模組讀寫由伺服器在請求範圍內組裝依賴，Service 方法傳遞已驗證的行為者與具型別的輸入。回應日期皆為 ISO 8601 UTC。列表使用 `{ items: T[], total: number }`；總數對應該管理集合。業務列表以 `registeredAt` 或 `createdAt` 由新到舊排序，`id DESC` 用於同時間排序。

```ts
type PageQuery = { page: number; pageSize: number }
type Page<T> = { items: T[]; total: number }
type DeadlineKind = 'ship' | 'confirm' | 'review'
type DeadlineSettings = {
  shipDeadlineHours: number
  confirmDeadlineHours: number
  reviewDeadlineHours: number
}
type RecipientPiiContext =
  | { context: 'ORDER' }
  | { context: 'DISPUTE'; disputeId: string }
type Ruling = Exclude<DisputeRuling, 'PENDING'>

interface AdminService {
  listUsers(actor: AuthContext, page: PageQuery): Promise<Page<AdminUserSummary>>
  getUser(actor: AuthContext, userId: string): Promise<AdminUserDetail>
  setUserActiveStatus(actor: AuthContext, userId: string, isActive: boolean): Promise<void>
  grantAdmin(actor: AuthContext, userId: string): Promise<void>
  listListings(actor: AuthContext, page: PageQuery): Promise<Page<AdminListingSummary>>
  getListing(actor: AuthContext, listingId: string): Promise<AdminListingDetail>
  forceDelistListing(actor: AuthContext, listingId: string): Promise<void>
  listOrders(actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>>
  getOrder(actor: AuthContext, orderId: string): Promise<MaskedOrderDetail>
  viewRecipientPii(
    actor: AuthContext, orderId: string, context: RecipientPiiContext
  ): Promise<RecipientPiiDto>
  listDisputes(actor: AuthContext, page: PageQuery): Promise<Page<AdminDisputeSummary>>
  getDispute(actor: AuthContext, disputeId: string): Promise<AdminDisputeDetail>
  adjudicateDispute(actor: AuthContext, disputeId: string, ruling: Ruling): Promise<void>
  getDeadlineSettings(actor: AuthContext): Promise<DeadlineSettings>
  setDeadlineHours(actor: AuthContext, kind: DeadlineKind, hours: number): Promise<DeadlineSettings>
  listAuditLogs(actor: AuthContext, page: PageQuery): Promise<Page<AuditLogDto>>
}
```

| DTO | 欄位 |
| :--- | :--- |
| `AdminUserSummary` | `id`、`nickname`、`role`（`MEMBER\|ADMIN`）、`isActive`、`registeredAt`、`deletedAt`（可空）。已去識別之使用者可供歷史核對。 |
| `AdminUserDetail` | 列表欄位加 `email`（刪帳後為 `null`）、`isEmailVerified`、`averageRating`（可空）、`listingCount`。 |
| `AdminListingSummary` | `id`、`bookId`、`title`、`sellerId`（刪帳後仍指向去識別化帳號）、`price`、`status`、`createdAt`。 |
| `AdminListingDetail` | 列表欄位與 Listing 的書目、書況、實拍聲明、按順序的照片公開 URL 及 `updatedAt`。 |
| `AdminOrderSummary` | `id`、`listingId`、`buyerId`、`sellerId`、`status`、`closingPrice`、`createdAt`。 |
| `MaskedOrderDetail`、`RecipientPiiDto` | 沿用 Order §4.3。普通詳情的收件資訊一律遮罩。 |
| `AdminDisputeSummary` | `id`、`orderId`、`ruling`（`PENDING` 或 `Ruling`）、`createdAt`。 |
| `AdminDisputeDetail` | 沿用 [After-Sales §4.3](../after-sales/SDS_after_sales.md#43-公開-service-介面與-dto-契約) 之 `DisputeDetailDto` 單一型別定義（`id`、`orderId`、`initiatorId`、`reason`、`buyerDescription`、`buyerEvidence: EvidenceAssetDto[]`、`sellerResponse`、`sellerEvidence: EvidenceAssetDto[]`、`ruling`、`ruledByAdminId`、`ruledAt`、`createdAt`、`updatedAt`）。 |
| `AuditLogDto` | `id`、`createdAt`、`operatorId`、`actionType`、`targetEntity`、`targetId`、`previousState`、`newState`、`note`。後三欄可空。 |

### 4.3 Zod 驗證及錯誤碼

輸入物件採嚴格欄位白名單。所有後台身份、稽核資料和狀態前值由伺服器建立。拒絕附帶 `actorId`、`auditNote`、任意狀態或多餘欄位的請求。

| Schema | 規則 |
| :--- | :--- |
| `IdParamSchema` | `:id` 為 UUID。 |
| `PageQuerySchema` | `page` 預設 1、整數且 ≥ 1；`pageSize` 預設 20、整數 1～50。Query 僅解析非空的十進位整數字串並拒絕重複欄位，位移須在 JS 安全整數範圍。 |
| `RecipientPiiContextSchema` | 以 `context` 作區分。 `ORDER` 僅接受 `context`；`DISPUTE` 另必填 UUID `disputeId`。 |
| `AdjudicationBodySchema` | `ruling` 必填且為 `BUYER_FAVORED` 或 `SELLER_FAVORED`。 |
| `DeadlineKindSchema` | `:kind` 為 `ship`、`confirm` 或 `review`。 |
| `DeadlineHoursBodySchema` | `hours` 使用 `z.number().int().min(1).max(720)`。拒絕字串、空值、布林、非整數及範圍外數值。 |

錯誤沿用 Shared Infra `toHttpError` 的 `{ error: { code, message, details, requestId } }`。驗證錯誤可回安全的欄位名。

| HTTP | 代碼 | 情境 |
| :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | 輸入不合法。期限設定與稽核均無異動。 |
| 401 | `UNAUTHORIZED` | 未登入、Session 失效或驗證失敗。 |
| 403 | `FORBIDDEN`、`ACCOUNT_SUSPENDED` | 非管理員，或帳號已停用。 |
| 404 | `NOT_FOUND` | 使用者、刊登、訂單或爭議不存在；爭議與目標訂單不相符；嘗試異動已刪帳使用者。 |
| 409 | `CONFLICT` | 違反管理員停用或指定條件。 |
| 409 | `INVALID_STATE_TRANSITION` | 刊登已離開 `ACTIVE`，或爭議不再符合裁決狀態。 |
| 500 | `INTERNAL_ERROR` | 未預期錯誤、必要的設定列不存在、稽核寫入失敗。業務異動回滾，個資查閱無資料回應。 |

### 4.4 跨模組公開介面

Admin 使用下列公開介面。列表與詳情由資料主責模組提供 §4.2 的投影。

| 主責 | 契約 |
| :--- | :--- |
| Account（既有） | `setUserActiveStatus(operatorId: string, targetUserId: string, isActive: boolean): Promise<UserProfileDto>`。Admin 異動端點回 204。交易要件見 §6.3。 |
| Order | `getOrderDetailForAdmin(actor: AuthContext, orderId: string): Promise<MaskedOrderDetail>`。 |
| Order | `getRecipientPiiForAdmin(actor: AuthContext, orderId: string, context: VerifiedRecipientPiiContext): Promise<RecipientPiiDto>`。使用 [Order §4.3](../order/SDS_order.md) 的伺服器情境型別；Order 負責稽核。 |
| Account | `listUsersForAdmin(actor, page): Promise<Page<AdminUserSummary>>`、`getUserForAdmin(actor, id): Promise<AdminUserDetail>`、`grantAdmin(actor, id): Promise<void>`。 |
| Listing | `listListingsForAdmin(actor, page): Promise<Page<AdminListingSummary>>`、`getListingForAdmin(actor, id): Promise<AdminListingDetail>`、`forceDelistForAdmin(actor, id): Promise<void>`。 |
| Order | `listOrdersForAdmin(actor, page): Promise<Page<AdminOrderSummary>>`。列表投影不讀取收件欄位。 |
| After-Sales | `listDisputesForAdmin(actor, page): Promise<Page<AdminDisputeSummary>>`、`getDisputeForAdmin(actor, id): Promise<AdminDisputeDetail>`、`adjudicateDispute(actor, id, { ruling }): Promise<DisputeDetailDto>`（Admin 端點回 204）。讀取介面提供已授權、與案件關聯的證據引用；裁決遵循 §3.4、§6.3。 |

表內 `actor` 為 `AuthContext`、`page` 為 `PageQuery`、`id` 為 UUID 字串、`ruling` 為 `Ruling`。查無目標及狀態衝突使用 §4.3 的共用錯誤碼。

## 5. 安全與存取控制設計（Component & Interface Secure Design）

| 邊界 | 控制 |
| :--- | :--- |
| 後台路由 | 所有 `/api/admin/*` 先執行 `requireAdmin`，再驗證輸入、組裝 Service 及執行資料操作。前端守衛只負責導覽。 |
| User Client | `SupabaseClientProvider.getUserClient(event)`（內部封裝 `serverSupabaseClient(event)`）搭配 RLS 讀取期限設定及主責模組允許的普通投影。由資料擁有模組提供跨模組查詢。 |
| Service Role Client | 僅於有效管理員守衛通過後使用 `SupabaseClientProvider.getServiceRoleClient()`（透過請求範圍 Adapter 封裝 `serverSupabaseServiceRole(event)`），供受控管理作業、交易 RPC 與 Order 顯式查閱。RPC 重驗 session 衍生的 `actorId` 目前仍為有效管理員，再依目標與狀態執行。 |
| 收件資訊 | Order 保有欄層 SELECT 撤銷與角色限制。列表、一般詳情及爭議投影一律遮罩或排除該欄位，專用 POST 驗證訂單或爭議情境，稽核成功後才交付 DTO。前端於關閉或離開詳情時清除顯示資料；資訊不寫入瀏覽器持久儲存、稽核、伺服器 Log 或錯誤回應。 |
| 爭議證據 | After-Sales 統一驗證身分、案件關聯及路徑白名單後，委派 Shared Infra 簽發私有桶的短效網址。Admin 只使用主責模組回傳的證據引用。簽章網址只用於當次呈現。 |
| 永久稽核 | Shared Infra 管理 `audit_logs`、後台受限讀取 RPC 與不可變 Trigger。管理端只提供查詢。快照使用必要狀態欄位白名單，排除帳號秘密、收件欄位、證據內容與網址。備註由系統依操作形成。 |

IEC 62304、IEC 81001-5-1 與 ISO 14971 之醫療軟體條款為 `N/A`。

## 6. 資料模型與持久化設計（Data Schema & Persistence）

### 6.1 Admin 擁有的期限設定（`0003_system_settings.sql`）

`system_settings` 為單列設定，UUID 可供 `audit_logs.target_id` 引用。單列主鍵支援既有 Order 與 `pg_cron` 的 `LIMIT 1` 契約。設定列於資料庫初始化提供，排程於其依賴的資料表可用後啟動。首位管理員由部署人員依 Migration README 指定。

```sql
CREATE TABLE public.system_settings (
  id uuid PRIMARY KEY
    CHECK (id = '00000000-0000-4000-8000-000000000001'::uuid),
  ship_deadline_hours integer NOT NULL DEFAULT 72
    CHECK (ship_deadline_hours BETWEEN 1 AND 720),
  confirm_deadline_hours integer NOT NULL DEFAULT 72
    CHECK (confirm_deadline_hours BETWEEN 1 AND 720),
  review_deadline_hours integer NOT NULL DEFAULT 336
    CHECK (review_deadline_hours BETWEEN 1 AND 720),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.system_settings (id)
VALUES ('00000000-0000-4000-8000-000000000001');

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.system_settings TO authenticated, service_role;

CREATE POLICY system_settings_admin_select ON public.system_settings
  FOR SELECT TO authenticated USING (public.is_admin());
```

此表以主鍵索引定位唯一列，Admin 寫入經下節 RPC。Order、Shared Infra 排程與 After-Sales RPC 由伺服器端或既有 definer 權限讀取相同欄位。

### 6.2 Admin 期限更新 RPC（`0003_system_settings.sql`）

本 RPC 依賴 §6.3 的 Shared Infra 交易內稽核入口；部署須先提供該入口。函式由受控的資料庫 owner 持有。先鎖住有效操作者，接著鎖設定列。相同值直接回傳，實際異動與前後狀態共用同一交易。

```sql
CREATE FUNCTION public.update_deadline_hours(
  p_actor_id uuid, p_kind text, p_hours integer
) RETURNS public.system_settings
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_settings public.system_settings;
  v_previous integer;
BEGIN
  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('ship', 'confirm', 'review')
    OR p_hours IS NULL OR p_hours NOT BETWEEN 1 AND 720 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_DEADLINE';
  END IF;

  SELECT * INTO STRICT v_settings
  FROM public.system_settings
  WHERE id = '00000000-0000-4000-8000-000000000001'::uuid
  FOR UPDATE;

  v_previous := CASE p_kind
    WHEN 'ship' THEN v_settings.ship_deadline_hours
    WHEN 'confirm' THEN v_settings.confirm_deadline_hours
    WHEN 'review' THEN v_settings.review_deadline_hours
  END;
  IF v_previous = p_hours THEN
    RETURN v_settings;
  END IF;

  UPDATE public.system_settings
  SET ship_deadline_hours = CASE WHEN p_kind = 'ship' THEN p_hours ELSE ship_deadline_hours END,
      confirm_deadline_hours = CASE WHEN p_kind = 'confirm' THEN p_hours ELSE confirm_deadline_hours END,
      review_deadline_hours = CASE WHEN p_kind = 'review' THEN p_hours ELSE review_deadline_hours END,
      updated_at = clock_timestamp()
  WHERE id = v_settings.id
  RETURNING * INTO STRICT v_settings;

  PERFORM public.append_audit_log(
    p_actor_id, 'DEADLINE_SETTING_UPDATE', 'SYSTEM_SETTING', v_settings.id,
    jsonb_build_object('kind', p_kind, 'hours', v_previous),
    jsonb_build_object('kind', p_kind, 'hours', p_hours),
    NULL
  );
  RETURN v_settings;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_deadline_hours(uuid, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_deadline_hours(uuid, text, integer)
  TO service_role;
```

### 6.3 跨模組寫入與稽核交易契約

Shared Infra §6.2 擁有 `audit_logs`、受限查詢與 `append_audit_log(uuid, text, text, uuid, jsonb, jsonb, text)`。異動與同交易稽核一起提交，由主責 RPC 處理回滾。顯式收件資料查閱在 Order 的同一個原子 RPC 內追加稽核。一般 JWT 對稽核表與受限 RPC 皆無直讀授權，管理員透過後台端點與 RPC 驗證查詢。角色指定事件使用 `USER_ADMIN_GRANT`。

| 操作 | RPC 主責與交易要件 | 稽核 |
| :--- | :--- | :--- |
| 停用／恢復 | Account 提供受限 RPC，依下列管理員人數保護規則序列化。使用者列先於刊登列鎖定；停用與 Listing 建立／重上架共用帳號列互斥，再按固定順序鎖及重驗適用的 `ACTIVE` 刊登。與 Order 下單共享帳號與刊登列鎖，競爭時保留先成立的合法狀態。 | `USER_SUSPEND`／`USER_RESTORE`，`USER`，前後活躍狀態及適用的下架數量。 |
| 管理員指定 | Account 的 `grant_user_admin`、`set_user_active_status` 與 `delete_user_account_data` 共用一把資料庫交易級鎖，以序列化有效管理員集合的變更。在取得使用者列鎖前先取得該鎖，再重驗操作者、目標及有效管理員數。 | `USER_ADMIN_GRANT`，`USER`，前後角色。 |
| 強制下架 | Listing 的專用 RPC 鎖定該筆刊登並重驗 `ACTIVE`。 | `LISTING_FORCE_DELIST`，`LISTING`，前後狀態。 |
| 裁決 | After-Sales 專用 RPC 先鎖有效管理員，再鎖訂單、爭議、刊登，按合法狀態與快照契約更新。 | `DISPUTE_ADJUDICATE`，`DISPUTE`，前後裁決、訂單及刊登狀態。 |
| 期限調整 | Admin 的 `update_deadline_hours`。 | `DEADLINE_SETTING_UPDATE`，`SYSTEM_SETTING`，種類與前後小時值。 |
| 收件資訊查閱 | Order 依序鎖定並重驗管理員、訂單及適用的爭議案件，在同一交易追加稽核後回傳資訊。 | `RECIPIENT_PII_VIEW`，`ORDER`，備註只含處理情境與適用的爭議 ID。 |

有效管理員的資料庫判定為 `role = 'ADMIN' AND is_active AND deleted_at IS NULL`。Account 以 `pg_catalog.pg_advisory_xact_lock(2026, 1)` 定址這把集合鎖，採 PostgreSQL `READ COMMITTED`，在取得集合鎖及所需使用者列鎖後以新查詢重驗目前狀態。自助刪帳同樣先取集合鎖，再鎖本人帳號列。最後一位有效管理員的刪帳拒絕點及併發驗證見 [Account §6.3、§8](../account/SDS_account.md)。

業務主責模組的寫入 RPC 適用架構 §2.2 權限規則，對各函式簽章撤銷 `PUBLIC, anon, authenticated` 的執行權，再授權 `service_role`。各主責模組依 §4.4 對外提供既有投影或操作。

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求 | 設計與介面 | 驗證規劃 |
| :--- | :--- | :--- |
| `FR-020` | §3.1、`/users`、Account 讀取及 `setUserActiveStatus` | UT-ADM-02、UT-ADM-03、UT-ADM-04、INT-ADM-02、INT-ADM-03 |
| `FR-021` | §3.2、`/listings`、Listing 後台讀取及強制下架 | UT-ADM-02、05；INT-ADM-03 |
| `FR-022` | §3.3、`/orders` 與 Order 唯讀方法 | UT-ADM-02、06；INT-ADM-04 |
| `FR-023`、`FR-018` | §3.4、`/disputes`、After-Sales 公開介面與證據簽章用例 | UT-ADM-02、08；INT-ADM-05 |
| `FR-028` | §3.5、`/settings/deadlines`、`update_deadline_hours` | UT-ADM-09、10；INT-ADM-06 |
| `BR-012` | §3.5 與 §6.1；Order、排程、After-Sales 讀取階段設定 | UT-ADM-10；INT-ADM-06 |
| `NFR-002` | §3.3、§3.4；Order 唯讀，裁決經核准的兩條狀態轉移 | UT-ADM-06、08；INT-ADM-04、05 |
| `NFR-005` | §3.1、§4.1、§5 及 §6.3；`requireAdmin`、RLS、角色指定 | UT-ADM-01、04；INT-ADM-01、02 |
| `NFR-006` | §3.1～§3.5、§5 與 §6.3；交易內稽核、顯式查閱稽核與 ADMIN SELECT | UT-ADM-03、UT-ADM-04、UT-ADM-05、UT-ADM-07、UT-ADM-08、UT-ADM-10、UT-ADM-11、INT-ADM-01～INT-ADM-06 |
| `NFR-009` | §3.3、§5；收件資訊專用 POST、Order 遮罩及同步稽核 | UT-ADM-06、07；INT-ADM-04 |

## 8. 單元測試規劃（Unit Test Plan）

Vitest 規劃置於 `tests/unit/admin/`，使用 Fake 公開介面與 Repository 驗證流程、資料投影和錯誤。資料庫及儲存層的跨模組驗證另列於下表。

| 編號 | 目標 | 案例與預期 |
| :--- | :--- | :--- |
| UT-ADM-01 | 路由守衛 | 參數化測試全部後台路由。匿名回 401、有效 MEMBER 回 403、停用帳號回 `ACCOUNT_SUSPENDED`。拒絕時未委派 Service 或建立 Service Role Client。 |
| UT-ADM-02 | 列表與詳情 | 傳入合法、缺省及不合法的分頁與 UUID，驗證最小 DTO、歷史使用者 nullable 欄位、分頁結果、空清單與 404 映射。 |
| UT-ADM-03 | 帳號操作 | 停用及恢復確實使用驗證所得的操作者 UUID 和正確旗標，成功可回 204，主責 RPC 錯誤則保留共用錯誤碼。 |
| UT-ADM-04 | 指定與停用保護 | 帳號停用／已刪除、嘗試自行停用及最後一位管理員的錯誤依 §3.1 映射。使用者無法送入任意角色或操作者 ID。 |
| UT-ADM-05 | 強制下架 | 委派 Listing 一次；查無目標回 404，非在售或並發狀態變更回 409。 |
| UT-ADM-06 | 訂單查閱 | 普通詳情只委派 Order 的遮罩方法，回應固定遮罩；列表無收件欄位，後台路由沒有任意變更訂單狀態的操作。 |
| UT-ADM-07 | 顯式收件資訊查閱 | 由訂單路由或核對正確的爭議關聯構成伺服器情境，才委派顯式查閱介面；錯誤關聯回 404 且無 PII 呼叫。成功只回收件 DTO 並設定快取標頭，Order 的稽核錯誤由 Admin 回 500 且無個資。 |
| UT-ADM-08 | 爭議裁決 | 僅兩個合法值可委派。重複裁決或非法狀態映射 409，中途稽核失敗回 500。 |
| UT-ADM-09 | 期限 Schema | `1`、`720` 通過；`0`、`721`、小數、字串、布林、空值、遺漏及未知欄位均拒絕，非法請求不呼叫更新。 |
| UT-ADM-10 | 期限 Service | 傳入正確操作者、單一種類及小時值，回傳設定 DTO。稽核寫入失敗回 500，無額外獨立寫入。 |
| UT-ADM-11 | 稽核列表 | 查詢採 Shared Infra 受限 RPC、穩定排序及分頁。傳遞可空前後狀態與備註，回應使用允許的欄位。 |

| 編號 | 整合驗證 |
| :--- | :--- |
| INT-ADM-01 | 以匿名、一般會員、非有效管理員與有效管理員檢查 Nitro、RLS、欄層及 RPC 授權。驗證一般 JWT 無特權 RPC 執行權或稽核表直接讀取權，管理員可透過後台查稽核，且應用程式的 DB 角色無法更新、刪除或清空稽核紀錄。 |
| INT-ADM-02 | 對停用、恢復及指定管理員驗證前後值與操作者；並發管理員互相停用至多一方能成功。同值重送無重複稽核，注入稽核寫入失敗驗證回滾。 |
| INT-ADM-03 | 分別安排停用及違規下架和重新上架／下單競爭。確認保留既有 `LOCKED`、`SOLD` 與交易，失敗的稽核回滾帳號與刊登異動。Browse 僅顯示 `ACTIVE`，原公開照片仍可讀。 |
| INT-ADM-04 | 多個訂單狀態、宅配與超商取貨各一例。一般詳情遮罩；顯式查閱每次成功只留一筆稽核；查閱失敗無個資，稽核內容無收件欄位；訂單狀態沿用正常流程。 |
| INT-ADM-05 | 驗證證據簽章拒絕其他案件的路徑。兩種裁決與前後狀態原子提交，模擬並發裁決與稽核失敗；賣家有理時評價期限採用當時設定。 |
| INT-ADM-06 | 驗證預設及邊界、同值重送、並行更新不同項目與稽核回滾。下單、取貨、人工／自動／裁決完成各路徑讀設定。同一訂單已開始階段的截止不變，後續階段使用新值。 |

## 9. 整合決議

四項前序人工決議及理由見 [Admin AI Usage Log](./admin_ai_usage_log.md)。各主責介面依 §4.4，交易內稽核依 §6.3。裁決採二元結果及系統備註，普通證據審閱的 UML 已對齊既有稽核範圍。

自助刪帳與後台停用共用 §6.3 的有效管理員保護，對應 [DR-01 人工決策](https://github.com/hsiang051/NTUST-SE-Project/issues/22#issuecomment-7490316035)。
