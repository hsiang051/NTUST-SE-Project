# SDS-MOD-05：售後（爭議與評價）模組（After-Sales Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-05` |
| 文件版本 | `v1.1` |
| 所屬模組 | 售後（爭議與評價）模組（`after-sales`） |
| 制定日期 | 2026-12-10 |
| 文件狀態 | **實作前設計基線候選（v1.1，依 #34 最終整合檢查更新）** |
| 負責組員 | `nash-101010` |
| 對應程式碼目錄 | `app/pages/orders/`, `app/components/after-sales/`, `server/api/disputes/`, `server/api/reviews/`, `server/modules/after-sales/`, `tests/unit/after-sales/` |
| 同資料夾圖檔清單 | [after_sales_class_diagram.mmd](./after_sales_class_diagram.mmd)、[dispute_adjudication_sequence.mmd](./dispute_adjudication_sequence.mmd)、[review_submission_sequence.mmd](./review_submission_sequence.mmd) |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md)（v0.1.1） ｜ [設計決策](../../architecture/03_design_decisions.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [共用基礎設施 SDS](../shared-infra/SDS_shared_infra.md) ｜ [訂單模組 SDS](../order/SDS_order.md) ｜ [帳號模組 SDS](../account/SDS_account.md) ｜ [SRS.md](../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組負責交易售後兩大核心能力：
1. **書況不符爭議處理**：買家於待確認收貨期限內提出爭議並舉證、賣家提交回應與外部對話截圖、與管理員裁決結果串接訂單／刊登最終狀態。
2. **雙向交易評價**：訂單完成後於評價期限內提供買賣雙方各評一次、不可修改刪除，並即時更新被評價者之公開平均評價。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 爭議原因僅限「書況不符」，裁決結果僅兩種，MVP 不設強制裁決期限（Q-008）。
> - 不依賴站內訊息，改採外部對話截圖作為訊息證據（Q-003）。
> - 已取消訂單不可評價（`BR-009`）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-017`** | 買家於 `PENDING_CONFIRMATION` 且確認期限前，以「書況不符」提出爭議（上傳 ≥1 張證據圖片＋文字說明），訂單轉 `DISPUTED` 並暫停自動完成 | 主責（協作 `order`） |
| **`FR-018`** | 賣家於爭議中上傳照片／外部對話截圖與文字回應；買賣雙方與管理員可查證據；裁決僅買家有理（轉 `CANCELLED`／刊登 `INACTIVE`）或賣家有理（轉 `COMPLETED`／刊登 `SOLD`） | 主責（裁決由 `admin` 觸發） |
| **`FR-019`** | 訂單完成後評價期限內（預設 336h）雙向互評；每方每筆限 1 次、不可修改刪除；1～5 整數星等、文字選填 ≤500 字；送出即公開；平均評價四捨五入至小數一位 | 主責 |
| **`BR-006`** | 僅限 `PENDING_CONFIRMATION` 狀態可提出爭議 | 主責 |
| **`BR-007`** | 爭議依照片、文字與外部對話截圖裁決，原因僅限「書況不符」 | 主責 |
| **`BR-008`** | 裁決結果僅「買家有理」與「賣家有理」兩種 | 主責 |
| **`BR-009`** | 僅訂單完成後於評價期限內可互評；已取消不可評；滿期限拒絕評價 | 主責 |
| **`NFR-002`** | 爭議提出與裁決嚴格遵循合法訂單狀態轉移 | 與 `order` 協作 |
| **`NFR-007`** | 爭議照片與對話截圖格式／大小／實圖解碼檢核 | 委派 `shared-infra` |

### 1.2 資料表擁有權與跨模組協作邊界

| 協作對象 | 本模組擁有之資產／跨模組契約 | 跨模組存取規範（遵循 `DD-05` Law of Demeter） |
| :--- | :--- | :--- |
| **本模組（`after-sales`）** | `public.disputes`、`public.reviews`、爭議與評價原子 RPC | 僅由 `DisputeService`／`ReviewService` 管理寫入；外部模組不得直接 `INSERT`/`UPDATE`/`DELETE` `disputes` 或 `reviews` |
| **`order`** | 呼叫 `OrderService.getOrderContextForAfterSales(orderId)`，由 After-Sales 驗證操作前置狀態，跨表 RPC 依 Order §3.3 的轉移契約重驗 | 跨表狀態變更由本模組原子 RPC 統一協調（`PENDING_CONFIRMATION → DISPUTED → CANCELLED / COMPLETED`），自動聯動停用 `pg_cron` 自動完成與遮罩賣家收件個資（`BR-011`） |
| **`listing`** | `adjudicate_dispute_atomic` RPC 內聯動 `listings.status`（`LOCKED → INACTIVE / SOLD`） | `after-sales` 不直接呼叫 `ListingRepository`；買家有理取消後轉 `INACTIVE`，賣家若要重上架須走 `listing` 手動流程（`BR-013`） |
| **`admin`** | 公開 `DisputeService.adjudicateDispute()`、`listDisputesForAdmin()`、`getDisputeForAdmin()` | 由 `admin` 套用 `requireAdmin` 後呼叫；裁決交易內原子寫入 `audit_logs`（`DISPUTE_ADJUDICATE`，`NFR-006`） |
| **`account`** | `DisputeService.hasOpenDisputesForUser()`、`public.users.average_rating` | 對齊 `SDS_account.md`：刪帳 RPC（`FR-024`）檢查 `public.disputes.ruling = 'PENDING'`；已刪帳使用者保留既有評價並由 `public.public_user_profiles` 呈現 `nickname = '已刪除使用者'` |
| **`shared-infra`** | `ImageUploadService.verifyOwnedImages`、`StorageGateway.createSignedUrl`、`DeadlineClock`、`SupabaseClientProvider`、`append_audit_log`、`AppError` | 爭議照片與外部對話截圖上傳至私有桶 `dispute-evidence`，一律通過 `sharp` 解碼驗證（`NFR-007`）與 300 秒短效簽章 URL 檢視 |

---

## 2. 元件設計說明（Component Design Description）

### 2.1 內部元件職責與依賴表

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| **`DisputeService`** | `server/modules/after-sales/dispute.service.ts` | 本模組爭議能力對外唯一入口。編排買家提出爭議（含 `ImageUploadService.verifyOwnedImages` 查驗）、賣家提交回應與截圖證據、參與者／管理員檢視爭議與授權後由注入的 StorageGateway 簽發私有桶短效網址、管理員二元裁決與刪帳未結爭議檢查 | `AfterSalesRepository`, `AfterSalesPolicy`, `OrderService`, `ImageUploadService`, `StorageGateway`, `DeadlineClock`, `AppError` |
| **`ReviewService`** | `server/modules/after-sales/review.service.ts` | 本模組評價能力對外唯一入口。編排雙向評價提交（驗證訂單完成狀態、評價期限 `now < reviewDeadline`、參與者身分、不可重複提交）及查詢訂單／使用者公開評價清單（含已刪帳署名「已刪除使用者」） | `AfterSalesRepository`, `AfterSalesPolicy`, `OrderService`, `DeadlineClock`, `AppError` |
| **`AfterSalesPolicy`** | `server/modules/after-sales/after-sales.policy.ts` | 純函式領域規則引擎（無 DB/IO 依賴）。負責買家提爭議資格與時間閘門、賣家回應資格（限 `PENDING` 裁決狀態）、證據檢視授權、管理員裁決前置檢核、評價期限／對象檢核 | `shared/types/after-sales.ts`, `DeadlineClock` |
| **`AfterSalesRepository` / `SupabaseAfterSalesRepository`** | `server/modules/after-sales/after-sales.repository.ts` | 定義持久化介面與 Supabase 實作。唯讀查詢（訂單／公開評價、參與者查閱爭議）採 `User Client`（`getUserClient(event)`，受 RLS 約束）；跨表原子寫入 RPC（建爭議、賣家回應、二元裁決含寫入 `audit_logs`、提交評價含鎖定重算 `users.average_rating`）與簽章授權上下文查詢採 `Service Role Client`（`getServiceRoleClient()`） | `SupabaseClientProvider`, `shared/types/after-sales.ts` |
| **前端頁面與元件** | `app/pages/orders/`, `app/components/after-sales/` | 訂單詳情頁內嵌提出爭議表單、賣家回應與對話截圖上傳表單、私有桶簽章圖片檢視器（到期自動重取）、雙方評價表單與公開星等列表（RWD 適配 `NFR-001`） | `shared/schemas/after-sales.schema.ts`, `shared/types/after-sales.ts` |

### 2.2 模組類別與介面結構圖

原始圖檔（Diagrams as Code）：[after_sales_class_diagram.mmd](./after_sales_class_diagram.mmd)

```mermaid
classDiagram
    direction TB

    class DisputeRuling {
        <<enumeration>>
        PENDING
        BUYER_FAVORED
        SELLER_FAVORED
    }

    class DisputeReason {
        <<enumeration>>
        CONDITION_MISMATCH
    }

    class Dispute {
        +UUID id
        +UUID orderId
        +UUID initiatorId
        +DisputeReason reason
        +String buyerDescription
        +String[] buyerEvidencePaths
        +String sellerResponse
        +String[] sellerEvidencePaths
        +DisputeRuling ruling
        +UUID ruledByAdminId
            +DateTime ruledAt
        +DateTime createdAt
        +DateTime updatedAt
    }

    class Review {
        +UUID id
        +UUID orderId
        +UUID reviewerId
        +UUID revieweeId
        +String reviewerNickname
        +Integer rating
        +String comment
        +DateTime createdAt
    }

    class EvidenceAssetDto {
        +String path
    }

    class AfterSalesPolicy {
        +assertCanRaiseDispute(actorId, orderCtx, now, clock) void
        +assertCanSellerRespond(actorId, orderCtx, dispute) void
        +assertCanViewDispute(actor, orderCtx) void
        +assertCanAdjudicate(actor, dispute) void
        +assertCanSubmitReview(actorId, orderCtx, now, clock) UUID
    }

    class DisputeService {
        -AfterSalesRepository repo
        -AfterSalesPolicy policy
        -OrderService orderService
        -ImageUploadService imageUploadService
        -StorageGateway storageGateway
        -DeadlineClock clock
        +raiseDispute(actor, input, receivedAt) DisputeDetailDto
        +submitSellerResponse(actor, disputeId, input) DisputeDetailDto
        +getDisputeById(actor, event, disputeId) DisputeDetailDto
        +getDisputeByOrderId(actor, event, orderId) DisputeDetailDto
        +adjudicateDispute(adminActor, disputeId, input) DisputeDetailDto
        +listDisputesForAdmin(actor, page) Page
        +getDisputeForAdmin(actor, id) AdminDisputeDetail
        +getEvidenceSignedUrl(actor, disputeId, path) SignedUrlResult
        +hasOpenDisputesForUser(userId) Boolean
    }

    class ReviewService {
        -AfterSalesRepository repo
        -AfterSalesPolicy policy
        -OrderService orderService
        -DeadlineClock clock
        +submitReview(actor, input, receivedAt) ReviewDto
        +listReviewsForOrder(actor, event, orderId) ReviewDto[]
        +listReviewsForUser(event, userId, page, pageSize) PublicReviewListDto
    }

    class AfterSalesRepository {
        <<interface>>
        +createDisputeAtomic(params) DisputeRow
        +respondDisputeAtomic(params) DisputeRow
        +adjudicateDisputeAtomic(params) DisputeRow
        +findDisputeById(client, disputeId) DisputeRow
        +findDisputeByOrderId(client, orderId) DisputeRow
        +findDisputeForAuthCheck(actorId, disputeId) EvidenceAccessContext
        +hasOpenDisputesForUser(userId) Boolean
        +submitReviewAtomic(params) SubmitReviewResult
        +findReviewsByOrderId(client, orderId) ReviewViewRow[]
        +findReviewsByReviewee(client, userId, query) ReviewListResult
    }

    class SupabaseAfterSalesRepository {
        -SupabaseClientProvider clientProvider
        +createDisputeAtomic(params) DisputeRow
        +respondDisputeAtomic(params) DisputeRow
        +adjudicateDisputeAtomic(params) DisputeRow
        +findDisputeById(client, disputeId) DisputeRow
        +findDisputeByOrderId(client, orderId) DisputeRow
        +findDisputeForAuthCheck(actorId, disputeId) EvidenceAccessContext
        +hasOpenDisputesForUser(userId) Boolean
        +submitReviewAtomic(params) SubmitReviewResult
        +findReviewsByOrderId(client, orderId) ReviewViewRow[]
        +findReviewsByReviewee(client, userId, query) ReviewListResult
    }

    class OrderService {
        <<interface>>
        +getOrderContextForAfterSales(orderId) OrderAfterSalesContext
    }

    class ImageUploadService {
        <<interface>>
        +verifyOwnedImages(params) VerifiedImageRef[]
    }

    class StorageGateway {
        <<interface>>
        +createSignedUrl(bucket, path, expiresInSec) SignedUrlResult
    }

    class DeadlineClock {
        <<interface>>
        +nowUtc() Date
        +isBeforeDeadline(now, deadline) Boolean
    }

    class SupabaseClientProvider {
        <<interface>>
        +getUserClient(event) SupabaseClient
        +getServiceRoleClient() SupabaseClient
    }

    class AppError {
        +ErrorCode code
        +Integer httpStatus
        +String message
    }

    AfterSalesRepository <|.. SupabaseAfterSalesRepository
    SupabaseAfterSalesRepository --> SupabaseClientProvider
    DisputeService --> AfterSalesRepository
    DisputeService --> AfterSalesPolicy
    DisputeService --> OrderService
    DisputeService --> ImageUploadService
    DisputeService --> StorageGateway
    DisputeService --> DeadlineClock
    DisputeService ..> AppError : throws
    ReviewService --> AfterSalesRepository
    ReviewService --> AfterSalesPolicy
    ReviewService --> OrderService
    ReviewService --> DeadlineClock
    ReviewService ..> AppError : throws
    AfterSalesPolicy ..> DeadlineClock : uses
    Dispute --> DisputeRuling
    Dispute --> DisputeReason
    Dispute o-- EvidenceAssetDto
```

---

## 3. 核心流程與演算法（Workflows and Algorithms）

API 收到提出爭議或提交評價時由伺服器擷取 `receivedAt`，Service 與 RPC 均用此時點比對已保存的期限。RPC 鎖列後複驗參與者與狀態。

### 3.1 買家提出爭議、賣家回應與管理員二元裁決流程（`FR-017`, `FR-018`, `BR-006`～`BR-008`, `NFR-002`, `NFR-007`）

原始圖檔（Diagrams as Code）：[dispute_adjudication_sequence.mmd](./dispute_adjudication_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as 買家
    actor Seller as 賣家
    actor Admin as 管理員
    participant API as Nitro API (/api/disputes & /api/admin/disputes)
    participant ImgSvc as ImageUploadService (shared-infra)
    participant Svc as DisputeService
    participant Repo as AfterSalesRepository
    participant OrderSvc as OrderService
    participant Clock as DeadlineClock
    participant PG as PostgreSQL (Dispute RPCs)
    participant Storage as StorageGateway (shared-infra)

    Note over Buyer,PG: 【階段一：買家於待確認收貨期間提出書況不符爭議（FR-017, BR-006, NFR-007）】
    Buyer->>ImgSvc: POST /api/uploads/images (purpose='dispute_evidence', sharp 解碼存私有桶)
    ImgSvc-->>Buyer: 201 UploadedImageDto (path)
    Buyer->>API: POST /api/disputes (orderId, reason='CONDITION_MISMATCH', description, evidencePhotoPaths[>=1])
    API->>Svc: raiseDispute(buyerActor, input, receivedAt)
    Svc->>OrderSvc: getOrderContextForAfterSales(orderId)
    OrderSvc-->>Svc: OrderAfterSalesContext (PENDING_CONFIRMATION, confirmDeadline)
    Svc->>Svc: 重驗 PENDING_CONFIRMATION（遵循 Order §3.3）
    Svc->>Clock: isBeforeDeadline(receivedAt, confirmDeadline) -> true (滿期限回 422 DEADLINE_EXPIRED)
    Svc->>ImgSvc: verifyOwnedImages({actorId, purpose, paths})
    ImgSvc-->>Svc: VerifiedImageRef[]
    Svc->>PG: RPC create_dispute_atomic(buyerId, orderId, description, paths, receivedAt) (service_role)
    PG->>PG: 先鎖有效買家再鎖訂單，複驗 PENDING_CONFIRMATION 與 p_received_at < confirm_deadline
    PG->>PG: INSERT public.disputes (ruling='PENDING') & UPDATE orders.status='DISPUTED'
    PG-->>Svc: DisputeDetailDto (暫停 pg_cron 自動完成；對賣家隱藏買家收件個資 BR-011)
    Svc-->>API: 201 Created

    Note over Seller,PG: 【階段二：賣家提交照片與外部對話截圖回應及雙方查閱證據（FR-018, BR-007）】
    Seller->>ImgSvc: POST /api/uploads/images (purpose='dispute_evidence', 照片／外部對話截圖)
    ImgSvc-->>Seller: 201 UploadedImageDto (path)
    Seller->>API: POST /api/disputes/:id/respond (response, evidencePhotoPaths)
    API->>Svc: submitSellerResponse(sellerActor, disputeId, input)
    Svc->>ImgSvc: verifyOwnedImages({actorId, purpose, paths})（有附件時）
    Svc->>PG: RPC respond_dispute_atomic(sellerId, disputeId, response, paths) (service_role)
    PG-->>Svc: DisputeDetailDto（證據路徑）
    Svc-->>API: DisputeDetailDto
    API-->>Seller: 200 OK

    Note over Buyer,Storage: 開啟證據附件（代表情境，買賣雙方與管理員共用）
    Admin->>API: GET /api/uploads/signed-url (disputeId, path) [requireAuth]
    API->>Svc: getEvidenceSignedUrl(actor, disputeId, path)
    Svc->>Repo: findDisputeForAuthCheck(actor.userId, disputeId)
    Repo-->>Svc: 目前帳號有效性、角色與案件證據路徑
    opt 有效帳號且案件存在
        Svc->>OrderSvc: getOrderContextForAfterSales(orderId)
        OrderSvc-->>Svc: 買賣雙方 ID
    end
    alt 帳號、案件關聯或證據路徑白名單檢核失敗
        Svc-->>API: AppError（未呼叫 Storage）
        API-->>Admin: 403 或 404
    else 通過全部檢核
        Svc->>Storage: createSignedUrl(dispute-evidence, path, 300)
        Storage-->>Svc: SignedUrlResult 或 Storage 錯誤
        Svc-->>API: SignedUrlResult 或 AppError
        API-->>Admin: 200 或共用錯誤
    end

    Note over Admin,PG: 【階段三：管理員二元裁決原子更新與稽核紀錄（FR-018, FR-023, BR-008, NFR-006）】
    Admin->>API: POST /api/admin/disputes/:id/adjudicate (ruling) [requireAdmin]
    API->>Svc: adjudicateDispute(adminActor, disputeId, input)
    Svc->>PG: RPC adjudicate_dispute_atomic(adminId, disputeId, ruling) (service_role)
    PG->>PG: 先鎖有效管理員，再依 orders、disputes、listings 順序鎖定，確認 ruling='PENDING' 與 orders.status='DISPUTED'
    alt 裁決結果 == BUYER_FAVORED（買家有理）
        PG->>PG: orders.status='CANCELLED', listings.status='INACTIVE' (BR-013 不自動重上架)
        PG->>PG: disputes.ruling='BUYER_FAVORED', ruled_by_admin_id=adminId, ruled_at=NOW()
        PG->>PG: append_audit_log（DISPUTE_ADJUDICATE，前後狀態與系統備註）
    else 裁決結果 == SELLER_FAVORED（賣家有理）
        PG->>PG: 讀取 system_settings.review_deadline_hours (預設 336h, BR-012)
        PG->>PG: orders.status='COMPLETED', review_deadline=stage_started_at+interval, listings.status='SOLD'
        PG->>PG: disputes.ruling='SELLER_FAVORED', ruled_by_admin_id=adminId, ruled_at=NOW()
        PG->>PG: append_audit_log（DISPUTE_ADJUDICATE，前後狀態與系統備註）
    end
    PG-->>Svc: DisputeDetailDto
    Svc-->>API: 裁決交易提交
    API-->>Admin: 204 No Content
```

#### 爭議處理核心演算法與狀態聯動規則
1. **提出爭議（`FR-017`, `BR-006`, `NFR-007`）**：
   - 兩階段上傳安全檢核：買家先透過 `shared-infra` `POST /api/uploads/images`（`purpose = 'dispute_evidence'`）上傳 1～10 張證據圖片至單一 `evidencePhotoPaths`，可附外部對話截圖。介面可提示提供書況照片，管理員判斷證據是否充分。圖片經 `sharp` 實際解碼驗證（JPEG/PNG/WebP、≤ 5 MB）存入私有桶 `dispute-evidence`。[DR-04 人工決策](https://github.com/hsiang051/NTUST-SE-Project/issues/25#issuecomment-7557868979)
   - `DisputeService.raiseDispute()` 檢核買家為該筆訂單買家、Order §3.3 的 `RAISE_DISPUTE` 前置狀態 `PENDING_CONFIRMATION`、`DeadlineClock.isBeforeDeadline(receivedAt, orderCtx.confirmDeadline)`（滿期限立即回 `422 DEADLINE_EXPIRED`）、原因必為 `'CONDITION_MISMATCH'`（書況不符）、文字說明（1～2,000 字）及 1～10 筆不重複的證據圖片路徑。系統檢核張數與技術條件，圖片內容由管理員審閱。
   - 呼叫 `ImageUploadService.verifyOwnedImages({ actorId, purpose: 'dispute_evidence', paths })` 確認路徑格式、歸屬買家本人及物件實際存在於私有桶，防範 IDOR 與偽造路徑。
   - `create_dispute_atomic` RPC 內以 `FOR UPDATE` 鎖定訂單並複驗狀態與 `p_received_at < confirm_deadline`，寫入 `public.disputes`（`ruling = 'PENDING'`）並將 `orders.status` 更新為 `'DISPUTED'`。轉為 `DISPUTED` 後，`shared-infra` 的 `pg_cron` 排程條件（`WHERE status = 'PENDING_CONFIRMATION'`）自動略過該訂單，且 `order` 模組動態遮罩立即對賣家隱藏買家收件個資（`BR-011`）。
2. **賣家提交回應與證據檢視（`FR-018`, `BR-007`）**：
   - 僅該筆訂單賣家可於 `dispute.ruling === 'PENDING'` 且 `order.status === 'DISPUTED'` 期間呼叫 `POST /api/disputes/:id/respond`，提交文字回應（1～2,000 字）與選填照片／外部對話截圖（0～10 張；若有附件則同走 `verifyOwnedImages`）。
   - 買家、賣家或有效管理員開啟附件時，`GET /api/uploads/signed-url` 驗證 Session 與輸入後，只委派 `DisputeService.getEvidenceSignedUrl(actor, disputeId, path)`。After-Sales 在該用例完成授權與簽章。
3. **管理員二元裁決與原子稽核（`FR-018`, `FR-023`, `BR-008`, `NFR-006`）**：
   - `admin` 模組通過 `requireAdmin` 後呼叫 `DisputeService.adjudicateDispute()`。請求僅送 `ruling`，交易提交後端點回 `204 No Content`。
   - `adjudicate_dispute_atomic` RPC 依固定鎖定順序（有效管理員帳號 → `orders → disputes → listings`）取得帳號共享鎖及其餘資料的排他列鎖，確認 `ruling === 'PENDING'` 且 `orders.status === 'DISPUTED'`：
     - **`BUYER_FAVORED`（買家有理）**：`orders.status = 'CANCELLED'`、`listings.status = 'INACTIVE'`（`BR-013`，不自動恢復可售、不可評價）；更新 `disputes` 裁決欄位。
     - **`SELLER_FAVORED`（賣家有理）**：讀取當下 `system_settings.review_deadline_hours`（預設 `336`，`BR-012`），`orders.status = 'COMPLETED'`、`orders.review_deadline = stage_started_at + interval`、`listings.status = 'SOLD'`；更新 `disputes` 裁決欄位並開啟雙向評價計時。
   - 同一資料庫交易內呼叫 Shared Infra 的 `append_audit_log`，以裁決結果組成系統備註（`action_type = 'DISPUTE_ADJUDICATE'`, `target_entity = 'DISPUTE'`），確保裁決結果與永久稽核紀錄絕不脫鉤（`NFR-006`）。

---

#### 證據查閱與簽章

1. `getEvidenceSignedUrl` 只接收 `requireAuth` 所得的 `AuthContext`。Repository 以 `actor.userId` 重驗帳號尚未刪除且有效，取得目前角色，以及指定案件的 `order_id` 與買賣雙方證據路徑。無效帳號回 `403 ACCOUNT_SUSPENDED`；查無案件回 `404 NOT_FOUND`。
2. 用 `OrderService.getOrderContextForAfterSales(orderId)` 取得關聯訂單最小欄位。After-Sales 驗證目前角色為有效 `ADMIN` 或該筆訂單買家／賣家，並要求 `path` 完全符合 `buyer_evidence_paths` 或 `seller_evidence_paths` 的項目；非關聯身分或白名單不符回 `403 FORBIDDEN`。
3. 全部通過後才呼叫注入的 `StorageGateway.createSignedUrl('dispute-evidence', path, 300)`。桶名與有效秒數由 After-Sales 固定，回傳既有 `{ signedUrl, expiresAt }`。儲存服務暫不可用時回 `503 EXTERNAL_SERVICE_UNAVAILABLE`。Shared Infra 的 Storage Adapter 只接收儲存參數。

---

### 3.2 雙向評價提交與平均評價重算演算法（`FR-019`, `BR-009`）

原始圖檔（Diagrams as Code）：[review_submission_sequence.mmd](./review_submission_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor Reviewer as 買家或賣家
    participant API as Nitro API (POST /api/reviews)
    participant Guard as ServerGuards (requireAuth)
    participant Svc as ReviewService
    participant OrderSvc as OrderService
    participant Clock as DeadlineClock
    participant Repo as SupabaseAfterSalesRepository
    participant PG as PostgreSQL (submit_review_atomic RPC)

    Reviewer->>API: POST /api/reviews (orderId, rating 1..5 整數, comment <= 500 字)
    API->>Guard: requireAuth(event)
    Guard-->>API: AuthContext (isActive=true)
    API->>API: 驗證 CreateReviewSchema (.strict())
    API->>Svc: submitReview(actor, input, receivedAt)
    Svc->>OrderSvc: getOrderContextForAfterSales(orderId)
    OrderSvc-->>Svc: OrderAfterSalesContext (buyerId, sellerId, status, reviewDeadline)
    Svc->>Svc: AfterSalesPolicy.assertCanSubmitReview(actorId, orderCtx, receivedAt, clock)

    alt 非該筆訂單買賣雙方
        Svc-->>API: AppError(403, 'FORBIDDEN')
        API-->>Reviewer: 403 僅限訂單參與者評價
    else 訂單狀態非 COMPLETED（含 CANCELLED／DISPUTED）
        Svc-->>API: AppError(409, 'INVALID_STATE_TRANSITION')
        API-->>Reviewer: 409 僅已完成訂單可評價（已取消不可評 BR-009）
    else receivedAt >= orderCtx.reviewDeadline（滿評價期限）
        Clock-->>Svc: isBeforeDeadline -> false
        Svc-->>API: AppError(422, 'DEADLINE_EXPIRED')
        API-->>Reviewer: 422 已超過評價期限，拒絕評價
    else 符合評價條件
        Svc->>Repo: submitReviewAtomic(orderId, reviewerId, rating, receivedAt, comment)
        Note over Repo,PG: service_role 呼叫 RPC（REVOKE EXECUTE 封鎖前端直呼）
        Repo->>PG: RPC submit_review_atomic(...)
        PG->>PG: BEGIN TRANSACTION
        PG->>PG: 依 UUID 鎖定評價雙方帳號（被評者列序列化重算）
        PG->>PG: SELECT * FROM public.orders WHERE id = p_order_id FOR UPDATE (複驗 COMPLETED 與 p_received_at < review_deadline)
        PG->>PG: INSERT INTO public.reviews (UNIQUE(order_id, reviewer_id) 防重複提交)
        alt 同一方重複評價 (unique_violation 23505)
            PG-->>Repo: RAISE 'CONFLICT:ALREADY_REVIEWED'
            Repo-->>Svc: AppError(409, 'CONFLICT')
            Svc-->>API: 409 每方每筆訂單僅限評價一次
        else 寫入成功，原子重算算術平均（四捨五入至小數一位）
            Note over PG: PostgreSQL 為公開平均評價唯一計算來源
            PG->>PG: SELECT ROUND(AVG(rating)::numeric, 1) FROM public.reviews WHERE reviewee_id = p_reviewee_id
            PG->>PG: UPDATE public.users SET average_rating = v_avg_rating, updated_at = NOW() WHERE id = p_reviewee_id
            PG->>PG: COMMIT
            PG-->>Repo: 新評價欄位與持久化 average_rating
            Repo-->>Svc: ReviewDto
            Svc-->>API: 201 Created (評價送出即公開，且不可修改或刪除)
            API-->>Reviewer: 201 Created
        end
    end
```

#### 評價規則與平均星等精確計算公式（`FR-019`, `BR-009`）
1. **評價對象推導**：由伺服器依登入者 `actorId` 自動推導被評價者 `revieweeId`（若 `actorId === order.buyerId` 則評 `sellerId`，反之亦然），前端不得傳入 `reviewerId` 或 `revieweeId`。
2. **雙重唯一性與期限防線**：
   - `AfterSalesPolicy.assertCanSubmitReview()` 嚴格檢核 `orderCtx.status === 'COMPLETED'`（已取消、爭議中或未完成皆回 `409 INVALID_STATE_TRANSITION`）及 `clock.isBeforeDeadline(receivedAt, orderCtx.reviewDeadline)`（`receivedAt >= reviewDeadline` 回 `422 DEADLINE_EXPIRED`）。
   - 資料庫藉由 `UNIQUE (order_id, reviewer_id)` 約束保證每方每筆訂單限評 1 次；重複提交捕捉 SQLSTATE `23505` 回傳 `409 CONFLICT`。
   - 系統不提供任何 `PUT`/`PATCH`/`DELETE /api/reviews/*` 端點，且資料庫透過 `trg_reviews_immutable` Trigger 禁止 `UPDATE` 與 `DELETE`，達成「送出後不可修改或刪除」與「送出即公開」。
3. **平均評價算術平均（四捨五入至小數一位）**：
   - PostgreSQL `submit_review_atomic` 是平均評價唯一計算來源。交易依 UUID 順序鎖定兩個 `public.users` 帳號後再鎖訂單，以被評價者列鎖序列化評價（同一被評者的並行重算依序完成），並以 `ROUND(AVG(rating)::numeric, 1)` 寫入 `public.users.average_rating`（`numeric(2, 1)`）；尚無評價時維持 `NULL`（與 `SDS_account.md` 與 `SDS_browse.md` 顯示「尚無評價」契約一致）。
   - 公開評價查詢由 Repository 讀取 `public.public_user_profiles.average_rating`，與 `public_reviews` 分頁一起回傳。ReviewService 及 Account、Browse 的公開投影沿用同一持久化平均值（含 `null`），各頁不以回傳評價重算。

---

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints（`server/api/disputes/` & `server/api/reviews/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`POST`** | `/api/disputes` | `requireAuth`（限該筆訂單買家） | `CreateDisputeSchema` | **`201 Created`**：`DisputeDetailDto`<br>**錯誤**：`400`, `401`, `403`, `404`, `409`, `422`（`DEADLINE_EXPIRED` / `IMAGE_NOT_FOUND`） | `FR-017`, `BR-006`, `NFR-002`, `NFR-007` |
| **`GET`** | `/api/disputes/:id` | `requireAuth`（限該筆訂單買／賣家；管理員走 `/api/admin/disputes/:id`） | `DisputeIdParamSchema`（UUID） | **`200 OK`**：`DisputeDetailDto`（含該案的證據路徑）<br>**錯誤**：`400`, `401`, `403`, `404` | `FR-017`, `FR-018` |
| **`GET`** | `/api/disputes/by-order/:orderId` | `requireAuth`（限該筆訂單買／賣家） | `DisputeOrderIdParamSchema`（UUID） | **`200 OK`**：`DisputeDetailDto`<br>**錯誤**：`400`, `401`, `403`, `404` | `FR-017`, `FR-018` |
| **`POST`** | `/api/disputes/:id/respond` | `requireAuth`（限該筆訂單賣家） | `DisputeIdParamSchema` + `SellerDisputeResponseSchema` | **`200 OK`**：`DisputeDetailDto`<br>**錯誤**：`400`, `401`, `403`, `404`, `409`, `422`（`IMAGE_NOT_FOUND`） | `FR-018`, `BR-007`, `NFR-007` |
| **`POST`** | `/api/reviews` | `requireAuth`（限該筆訂單買家或賣家） | `CreateReviewSchema` | **`201 Created`**：`ReviewDto`<br>**錯誤**：`400`, `401`, `403`, `404`, `409`（非 `COMPLETED` 或重複評價）, `422`（`DEADLINE_EXPIRED`） | `FR-019`, `BR-009` |
| **`GET`** | `/api/reviews` | Public（依 `userId`）／`requireAuth`（依 `orderId`，限參與者） | `ListReviewsQuerySchema` | **`200 OK`**：公開查詢回 `{ items: PublicReviewDto[], averageRating, total }`；訂單查詢回 `{ items: ReviewDto[], averageRating: null, total }`<br>**錯誤**：`400`, `401`, `403`, `404` | `FR-019` |

> **跨模組端點分工註記**：
> - 管理員審閱所有爭議案件與執行裁決（`POST /api/admin/disputes/:id/adjudicate`）掛載於 `server/api/admin/disputes/`，由 `admin` 模組套用 `requireAdmin` + `AdjudicateDisputeSchema` 後委派 `DisputeService.adjudicateDispute()`（`FR-023`）。
> - 既有 `GET /api/uploads/signed-url` 由 Nitro 路由委派 `DisputeService.getEvidenceSignedUrl`。HTTP 輸入及回應見 [Shared Infra §4.1](../shared-infra/SDS_shared_infra.md)，授權與簽章見 §3.1。
> - 系統刻意**不提供**任何 `PUT`/`PATCH`/`DELETE /api/reviews/*` 端點，落實 `FR-019` 送出即公開且不可修改或刪除。

### 4.2 Zod 輸入驗證 Schema 契約（`shared/schemas/after-sales.schema.ts`）

共用 Schema 採 Zod 4。Nitro 將驗證錯誤的欄位路徑與訊息映射至既有 `400 VALIDATION_ERROR`。

```ts
import { z } from 'zod'

export const DisputeIdParamSchema = z.object({
  id: z.string().uuid('爭議編號格式不正確'),
})

export const DisputeOrderIdParamSchema = z.object({
  orderId: z.string().uuid('訂單編號格式不正確'),
})

const EvidencePathsSchema = z.array(z.string().trim().min(1, '圖片路徑不可為空').max(300))
const hasUniquePaths = (paths: string[]) => new Set(paths).size === paths.length
const duplicatePathError = '不可傳入重複的圖片路徑'

export const CreateDisputeSchema = z
  .object({
    orderId: z.string().uuid('訂單編號格式不正確'),
    reason: z.literal('CONDITION_MISMATCH', {
      error: '爭議原因僅限「書況不符」',
    }),
    description: z
      .string()
      .trim()
      .min(1, '請填寫爭議文字說明')
      .max(2000, '爭議說明不可超過 2,000 字'),
    evidencePhotoPaths: EvidencePathsSchema
      .min(1, '提出爭議須至少上傳 1 張證據圖片')
      .max(10, '單次最多上傳 10 張證據圖片')
      .refine(hasUniquePaths, { error: duplicatePathError }),
  })
  .strict()

export const SellerDisputeResponseSchema = z
  .object({
    response: z
      .string()
      .trim()
      .min(1, '請填寫回應說明')
      .max(2000, '回應說明不可超過 2,000 字'),
    evidencePhotoPaths: EvidencePathsSchema
      .max(10, '單次最多上傳 10 張證據圖片')
      .refine(hasUniquePaths, { error: duplicatePathError })
      .default([]),
  })
  .strict()

export const AdjudicateDisputeSchema = z
  .object({
    ruling: z.enum(['BUYER_FAVORED', 'SELLER_FAVORED'], {
      error: '裁決結果僅限「買家有理」或「賣家有理」',
    }),
  })
  .strict()

export const CreateReviewSchema = z
  .object({
    orderId: z.string().uuid('訂單編號格式不正確'),
    rating: z
      .number({ error: (issue) => issue.input === undefined ? '請選擇 1～5 顆星等' : undefined })
      .int('星等必須為 1～5 的整數')
      .min(1, '星等最低為 1 顆星')
      .max(5, '星等最高為 5 顆星'),
    comment: z
      .string()
      .trim()
      .max(500, '評價文字內容不可超過 500 字')
      .optional(),
  })
  .strict()

export const ListReviewsQuerySchema = z
  .object({
    userId: z.string().uuid('使用者編號格式不正確').optional(),
    orderId: z.string().uuid('訂單編號格式不正確').optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine((q) => Boolean(q.userId) !== Boolean(q.orderId), '請擇一指定 userId 或 orderId')
```

### 4.3 公開 Service 介面與 DTO 契約

```ts
// shared/types/after-sales.ts
export type DisputeRuling = 'PENDING' | 'BUYER_FAVORED' | 'SELLER_FAVORED'
export type DisputeReason = 'CONDITION_MISMATCH'

export interface EvidenceAssetDto {
  path: string
}

export interface DisputeDetailDto {
  id: string
  orderId: string
  initiatorId: string
  reason: DisputeReason
  buyerDescription: string
  buyerEvidence: EvidenceAssetDto[]
  sellerResponse: string | null
  sellerEvidence: EvidenceAssetDto[]
  ruling: DisputeRuling
  ruledByAdminId: string | null
  ruledAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ReviewDto {
  id: string
  orderId: string
  reviewerId: string
  revieweeId: string
  reviewerNickname: string // 帳號刪除時顯示「已刪除使用者」
  rating: number
  comment: string | null
  createdAt: string
}

export type PublicReviewDto = Pick<ReviewDto, 'id' | 'reviewerNickname' | 'rating' | 'comment' | 'createdAt'>
export interface PublicReviewListDto {
  items: PublicReviewDto[]
  averageRating: number | null
  total: number
}

// AfterSalesRepository 簽章查詢結果，限伺服器使用
interface EvidenceAccessContext {
  activeActorRole: 'MEMBER' | 'ADMIN' | null // null 表示帳號無效
  dispute: { orderId: string; buyerEvidencePaths: string[]; sellerEvidencePaths: string[] } | null
}

interface AfterSalesRepository {
  findDisputeForAuthCheck(actorId: string, disputeId: string): Promise<EvidenceAccessContext>
}

// server/modules/after-sales/dispute.service.ts（對外公開入口，SignedUrlResult 由 Shared Infra 提供）
export interface IDisputeService {
  raiseDispute(actor: AuthContext, input: z.infer<typeof CreateDisputeSchema>, receivedAt: Date): Promise<DisputeDetailDto>
  submitSellerResponse(
    actor: AuthContext,
    disputeId: string,
    input: z.infer<typeof SellerDisputeResponseSchema>,
  ): Promise<DisputeDetailDto>
  getDisputeById(actor: AuthContext, event: H3Event, disputeId: string): Promise<DisputeDetailDto>
  getDisputeByOrderId(actor: AuthContext, event: H3Event, orderId: string): Promise<DisputeDetailDto>
  // 後台及證據簽章路由的公開用例
  listDisputesForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminDisputeSummary>>
  getDisputeForAdmin(actor: AuthContext, id: string): Promise<AdminDisputeDetail>
  adjudicateDispute(
    adminActor: AuthContext,
    disputeId: string,
    input: z.infer<typeof AdjudicateDisputeSchema>,
  ): Promise<DisputeDetailDto>
  getEvidenceSignedUrl(actor: AuthContext, disputeId: string, path: string): Promise<SignedUrlResult>
  hasOpenDisputesForUser(userId: string): Promise<boolean>
}

// server/modules/after-sales/review.service.ts（對外公開入口）
export interface IReviewService {
  submitReview(actor: AuthContext, input: z.infer<typeof CreateReviewSchema>, receivedAt: Date): Promise<ReviewDto>
  listReviewsForOrder(actor: AuthContext, event: H3Event, orderId: string): Promise<ReviewDto[]>
  listReviewsForUser(
    event: H3Event,
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<PublicReviewListDto>
}
```

後台列表與詳情的投影依 [Admin §4.2](../admin/SDS_admin.md#42-adminservice-公開方法與回應型別)，由 Nitro Route Handler 依請求組裝之有效管理員 `User Client`（`SupabaseClientProvider.getUserClient(event)`）讀取。參與者及管理員的證據引用均為該案路徑，前端開啟附件時才透過簽章路由委派 After-Sales。`hasOpenDisputesForUser` 供 UI 預檢等非關鍵路徑使用，帳號刪除交易內之最終檢核仍由 Account `delete_user_account_data` RPC 原子執行。

### 4.4 錯誤碼與訊息清單（對齊 `SDS_shared_infra.md` 註冊表）

| 錯誤碼（`ErrorCode`） | HTTP Status | 觸發條件與對應需求 | 對外回應訊息 |
| :--- | :---: | :--- | :--- |
| `UNAUTHORIZED` | `401` | 未登入或 JWT 無效 | `請先登入後再操作` |
| `ACCOUNT_SUSPENDED` | `403` | 帳號遭管理員停用（`isActive === false`） | `您的帳號已被停用，無法執行此操作` |
| `FORBIDDEN` | `403` | 賣家／第三人試圖代提爭議、非該筆賣家試圖回應爭議、第三人查閱爭議或證據簽章 URL、引用他人上傳圖片路徑、非管理員試圖裁決 | `您無權限執行此操作` |
| `VALIDATION_ERROR` | `400` | 爭議缺證據圖片（0 張）／說明為空／原因非書況不符、星等非 1～5 整數、評價超過 500 字、圖片路徑格式不合法或含重複路徑 | 對應欄位驗證錯誤說明（由 Zod 或 `ImageUploadService` 生成） |
| `NOT_FOUND` | `404` | 指定之訂單 ID 或爭議 ID 不存在 | `找不到指定的訂單或爭議案件` |
| `INVALID_STATE_TRANSITION` | `409` | 非 `PENDING_CONFIRMATION` 狀態提出爭議（`BR-006`）、已裁決爭議重複回應或重複裁決（`NFR-002`）、對非 `COMPLETED`（含 `CANCELLED`／`DISPUTED`）訂單提交評價（`BR-009`） | `目前訂單或爭議狀態不允許執行此操作` |
| `CONFLICT` | `409` | 該訂單已存在爭議案件，或同一評價者對同一筆訂單重複提交評價（`UNIQUE(order_id, reviewer_id)`，`FR-019`） | `不可重複提出爭議或重複評價` |
| `DEADLINE_EXPIRED` | `422` | `receivedAt >= confirmDeadline` 時提出爭議（`BR-004`），或 `receivedAt >= reviewDeadline` 時提交評價（`BR-009`, `BR-012`） | `已超過操作期限，無法執行此操作` |
| `IMAGE_TOO_LARGE` / `IMAGE_UNSUPPORTED_FORMAT` / `IMAGE_CORRUPTED` | `413` / `422` | `POST /api/uploads/images` 檢核圖片超過 5 MB、真實格式非 JPEG/PNG/WebP 或像素解碼損毀（`NFR-007`） | 由 `shared-infra` `ImageUploadService` 回傳明確拒絕原因 |
| `IMAGE_NOT_FOUND` | `422` | 兩階段送出爭議／回應時，指定之圖片路徑不存在於 `dispute-evidence` 私有桶（`NFR-007`） | `指定的圖片不存在或已失效，請重新上傳` |
| `EXTERNAL_SERVICE_UNAVAILABLE` | `503` | Storage 服務暫時無法查驗或簽發 URL | `圖片服務暫時無法使用，請稍後再試` |

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

### 5.1 雙 Supabase Client 最小權限分層（對齊架構 `v0.1.1`）

| 存取情境 | 使用 Client | 受 RLS 約束 | 安全設計與防繞過保護 |
| :--- | :--- | :---: | :--- |
| **買賣雙方查詢自己參與之爭議／公開評價列表** | `User Client`（`getUserClient(event)`） | **是** | 帶入使用者 JWT，由 `disputes_participant_or_admin_select` 與 `reviews_participant_select` RLS 約束關聯資料。公開評價經 `public_reviews` 查詢且回傳公開 DTO；所有表對 `anon`/`authenticated` 撤銷寫入權限 |
| **建立爭議、賣家回應、管理員裁決（含寫入稽核）、提交評價（含重算平均星等）** | `Service Role Client`（`getServiceRoleClient()`） | 否（繞過 RLS） | 呼叫前必經 Nitro `ServerGuards` 並於 RPC 內重驗參與者／管理員身分、前置狀態與 `p_received_at < deadline`；所有寫入 RPC 一律對 `PUBLIC, anon, authenticated` 撤銷執行權 |
| **簽章 URL 授權查驗與私有桶影像簽發** | `Service Role Client`（`getServiceRoleClient()`） | 否（繞過 RLS） | `DisputeService.getEvidenceSignedUrl` 重驗帳號有效性、關聯訂單參與者或目前管理員身分，以及 `buyer_evidence_paths` 或 `seller_evidence_paths` 白名單，全部通過後才呼叫 Storage 簽發 300 秒短效 URL |

### 5.2 爭議私有證據隔離與防兩階段 IDOR（`FR-018`, `NFR-007`）

- **私有儲存桶與短效簽章**：所有爭議照片與外部對話截圖一律由 `shared-infra` `ImageUploadService` 存於**私有 Bucket `dispute-evidence`**（`publicUrl = null`），禁止瀏覽器直傳或公開匿名讀取。
- **路徑歸屬強制綁定**：買家提出爭議或賣家提交回應時，除通過 `sharp` 解碼外，後端一律呼叫 `ImageUploadService.verifyOwnedImages({ actorId, purpose: 'dispute_evidence', paths })` 驗證每條路徑前綴確為 `dispute_evidence/<actorId>/...` 且檔案存在，徹底阻絕攻擊者將他人私有證據路徑掛進自己爭議中偷窺圖片（IDOR）。
- **證據範圍白名單**：`getEvidenceSignedUrl(actor, disputeId, path)` 只為指定案件證據陣列內的路徑簽發網址。

### 5.3 評價不可竄改與去識別化保護（`FR-019`, `FR-024`, `BR-009`）

- **防重複與防竄改**：資料庫以 `UNIQUE (order_id, reviewer_id)` 防重複評價；應用層不提供編輯／刪除 API，資料庫亦建立 `trg_reviews_immutable` Trigger（`BEFORE UPDATE OR DELETE` 即 `RAISE EXCEPTION`），確保任何角色皆無法竄改或刪除既有評價。
- **刪帳去識別化整合（`FR-024`）**：對齊 [SDS_account.md](../account/SDS_account.md)，使用者於無未結訂單與 `PENDING` 爭議後刪帳時，`public.users` 保留 UUID 主鍵但清除 `email` 並改 `nickname = '已刪除使用者'`。評價查詢直接連結 `public.public_user_profiles` 即可呈現「已刪除使用者」，既不破壞外鍵也不暴露被刪帳者原身分。

### 5.4 非適用標準聲明

- 醫療器材軟體安全與風險管理標準（IEC 81001-5-1、ISO 14971）依課程 HW5 規範標註為 **`N/A`**；本模組安全設計規格已對齊 [SRS.md](../../../SRS.md) 之 `NFR-002`、`NFR-005`、`NFR-006`、`NFR-007`，實際資料庫與執行期行為須於 `#35`／`#36` 實作驗證。

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

> **跨模組欄位設計對齊**：`public.disputes` 之 `order_id` 與 `ruling`（`'PENDING'` / `'BUYER_FAVORED'` / `'SELLER_FAVORED'`）設計規格已對齊 [SDS_account.md](../account/SDS_account.md) `delete_user_account_data()` 刪帳阻擋查詢；`public.reviews` 更新 `public.users.average_rating` 亦已對齊 `numeric(2, 1)` 欄位約束與 [SDS_browse.md](../browse/SDS_browse.md) 無評價為 `NULL` 之契約（實際 Migration 執行與跨模組查詢須於 `#35`／`#36` 實作階段驗證）。

### 6.1 資料表、約束、索引與 RLS 定義（`supabase/migrations/0008_disputes_and_reviews.sql`）

```sql
-- 1. 書況不符爭議案件表（FR-017, FR-018, BR-006 ~ BR-008）
CREATE TABLE public.disputes (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id              uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  initiator_id          uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reason                text NOT NULL DEFAULT 'CONDITION_MISMATCH' CHECK (reason = 'CONDITION_MISMATCH'),
  buyer_description     text NOT NULL CHECK (char_length(btrim(buyer_description)) BETWEEN 1 AND 2000),
  buyer_evidence_paths  text[] NOT NULL CHECK (cardinality(buyer_evidence_paths) BETWEEN 1 AND 10),
  seller_response       text CHECK (seller_response IS NULL OR char_length(btrim(seller_response)) BETWEEN 1 AND 2000),
  seller_evidence_paths text[] NOT NULL DEFAULT '{}'::text[] CHECK (cardinality(seller_evidence_paths) <= 10),
  ruling                text NOT NULL DEFAULT 'PENDING' CHECK (ruling IN ('PENDING', 'BUYER_FAVORED', 'SELLER_FAVORED')),
  ruled_by_admin_id     uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  ruled_at              timestamptz,
  created_at            timestamptz NOT NULL DEFAULT NOW(),
  updated_at            timestamptz NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_disputes_adjudication_consistency CHECK (
    (ruling = 'PENDING' AND ruled_by_admin_id IS NULL AND ruled_at IS NULL)
    OR (ruling IN ('BUYER_FAVORED', 'SELLER_FAVORED') AND ruled_by_admin_id IS NOT NULL AND ruled_at IS NOT NULL)
  )
);

CREATE INDEX idx_disputes_pending_created ON public.disputes (created_at DESC) WHERE ruling = 'PENDING';
CREATE INDEX idx_disputes_initiator ON public.disputes (initiator_id);

-- 2. 雙向交易評價表（FR-019, BR-009）
CREATE TABLE public.reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  reviewer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewee_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  rating      smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     text CHECK (comment IS NULL OR char_length(btrim(comment)) <= 500),
  created_at  timestamptz NOT NULL DEFAULT NOW(),

  CONSTRAINT uq_reviews_order_reviewer UNIQUE (order_id, reviewer_id),
  CONSTRAINT chk_reviews_distinct_parties CHECK (reviewer_id <> reviewee_id)
);

CREATE INDEX idx_reviews_reviewee_created ON public.reviews (reviewee_id, created_at DESC);
CREATE INDEX idx_reviews_order ON public.reviews (order_id);

-- 評價不可修改／不可刪除硬防護（即使 service_role 亦禁止 UPDATE / DELETE，落實 FR-019）
CREATE OR REPLACE FUNCTION public.prevent_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'reviews are immutable once submitted (FR-019)';
END;
$$;

CREATE TRIGGER trg_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_review_mutation();

-- 3. RLS 縱深防禦（對齊架構 v0.1.1：禁止前端直寫，僅開對應 SELECT Policy）
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.disputes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.disputes TO authenticated;
GRANT ALL ON public.disputes TO service_role;

REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.reviews TO authenticated;
GRANT SELECT, INSERT ON public.reviews TO service_role;

-- 私有爭議及評價只對有效參與者或授權管理員開放
CREATE POLICY disputes_participant_or_admin_select
  ON public.disputes FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR (
      EXISTS (
        SELECT 1
        FROM public.users AS actor
        WHERE actor.id = (SELECT auth.uid()) AND actor.is_active AND actor.deleted_at IS NULL
      )
      AND EXISTS (
        SELECT 1
        FROM public.orders AS orders
        WHERE orders.id = disputes.order_id
          AND (orders.buyer_id = (SELECT auth.uid()) OR orders.seller_id = (SELECT auth.uid()))
      )
    )
  );

CREATE POLICY reviews_participant_select
  ON public.reviews FOR SELECT TO authenticated
  USING (
    ((SELECT auth.uid()) = reviewer_id OR (SELECT auth.uid()) = reviewee_id)
    AND EXISTS (
      SELECT 1
      FROM public.users AS actor
      WHERE actor.id = (SELECT auth.uid()) AND actor.is_active AND actor.deleted_at IS NULL
    )
  );

-- 由受控 owner 暴露公開欄位，reviewee_id 用於公開查詢的篩選
CREATE VIEW public.public_reviews AS
SELECT r.id, r.reviewee_id, p.nickname AS reviewer_nickname, r.rating, r.comment, r.created_at
FROM public.reviews r JOIN public.public_user_profiles p ON p.id = r.reviewer_id;
REVOKE ALL ON public.public_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_reviews TO anon, authenticated;
```

正式 `0008` 的爭議與私有評價政策同時重驗參與者仍有效且未刪除，公開評價仍由固定欄位的 `public_reviews` 提供。

### 6.2 核心原子寫入 PostgreSQL RPC Functions（`supabase/migrations/0009_after_sales_rpcs.sql`）

```sql
-- 1. 買家於待確認收貨期間提出書況不符爭議（FR-017, BR-006, NFR-002）
CREATE OR REPLACE FUNCTION public.create_dispute_atomic(
  p_buyer_id uuid,
  p_order_id uuid,
  p_description text,
  p_evidence_paths text[],
  p_received_at timestamptz
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_dispute public.disputes;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_buyer_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:ONLY_BUYER_CAN_RAISE_DISPUTE';
  END IF;
  IF v_order.status <> 'PENDING_CONFIRMATION' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_CONFIRMATION';
  END IF;
  IF p_received_at IS NULL OR v_order.confirm_deadline IS NULL OR p_received_at >= v_order.confirm_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:CONFIRM_DEADLINE_PASSED';
  END IF;

  INSERT INTO public.disputes (
    order_id, initiator_id, reason, buyer_description, buyer_evidence_paths
  )
  VALUES (
    v_order.id, p_buyer_id, 'CONDITION_MISMATCH', btrim(p_description), p_evidence_paths
  )
  RETURNING * INTO v_dispute;

  UPDATE public.orders
     SET status = 'DISPUTED',
         updated_at = NOW()
   WHERE id = v_order.id;

  RETURN v_dispute;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'CONFLICT:DISPUTE_ALREADY_EXISTS';
END;
$$;

-- 2. 賣家提交爭議回應與外部對話截圖證據（FR-018, BR-007）
CREATE OR REPLACE FUNCTION public.respond_dispute_atomic(
  p_seller_id uuid,
  p_dispute_id uuid,
  p_response text,
  p_evidence_paths text[] DEFAULT '{}'::text[]
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dispute public.disputes;
  v_order_id uuid;
  v_order public.orders;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_seller_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT order_id INTO v_order_id FROM public.disputes WHERE id = p_dispute_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_order_id FOR UPDATE;
  SELECT * INTO v_dispute FROM public.disputes WHERE id = p_dispute_id FOR UPDATE;
  IF v_order.seller_id <> p_seller_id THEN
    RAISE EXCEPTION 'FORBIDDEN:ONLY_SELLER_CAN_RESPOND';
  END IF;
  IF v_dispute.ruling <> 'PENDING' OR v_order.status <> 'DISPUTED' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:DISPUTE_NOT_OPEN';
  END IF;

  UPDATE public.disputes
     SET seller_response = btrim(p_response),
         seller_evidence_paths = COALESCE(p_evidence_paths, '{}'::text[]),
         updated_at = NOW()
   WHERE id = v_dispute.id
  RETURNING * INTO v_dispute;

  RETURN v_dispute;
END;
$$;

-- 3. 管理員二元裁決原子更新（聯動訂單／刊登狀態並寫入永久稽核日誌）（FR-018, FR-023, BR-008, BR-012, BR-013, NFR-006）
CREATE OR REPLACE FUNCTION public.adjudicate_dispute_atomic(
  p_admin_id uuid,
  p_dispute_id uuid,
  p_ruling text
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dispute public.disputes;
  v_order_id uuid;
  v_order public.orders;
  v_review_hours integer;
  v_new_order_status text;
  v_new_listing_status public.listing_status;
  v_review_deadline timestamptz := NULL;
  v_stage_started_at timestamptz;
BEGIN
  IF p_ruling IS NULL OR p_ruling NOT IN ('BUYER_FAVORED', 'SELLER_FAVORED') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_DISPUTE_RULING';
  END IF;

  PERFORM 1 FROM public.users WHERE id = p_admin_id AND is_active AND deleted_at IS NULL AND role = 'ADMIN' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  SELECT order_id INTO v_order_id FROM public.disputes WHERE id = p_dispute_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_order_id FOR UPDATE;
  SELECT * INTO v_dispute FROM public.disputes WHERE id = p_dispute_id FOR UPDATE;
  IF v_dispute.ruling <> 'PENDING' OR v_order.status <> 'DISPUTED' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:DISPUTE_NOT_OPEN';
  END IF;

  PERFORM 1 FROM public.listings WHERE id = v_order.listing_id AND status = 'LOCKED' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;
  v_stage_started_at := clock_timestamp();

  IF p_ruling = 'BUYER_FAVORED' THEN
    v_new_order_status := 'CANCELLED';
    v_new_listing_status := 'INACTIVE';
  ELSE
    SELECT review_deadline_hours INTO v_review_hours FROM public.system_settings LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
    END IF;
    v_new_order_status := 'COMPLETED';
    v_new_listing_status := 'SOLD';
    v_review_deadline := v_stage_started_at + make_interval(hours => v_review_hours);
  END IF;

  UPDATE public.listings
     SET status = v_new_listing_status,
         updated_at = v_stage_started_at
   WHERE id = v_order.listing_id;

  UPDATE public.orders
     SET status = v_new_order_status,
         review_deadline = v_review_deadline,
         updated_at = v_stage_started_at
   WHERE id = v_order.id;

  UPDATE public.disputes
     SET ruling = p_ruling,
         ruled_by_admin_id = p_admin_id,
         ruled_at = v_stage_started_at,
         updated_at = v_stage_started_at
   WHERE id = v_dispute.id
  RETURNING * INTO v_dispute;

  PERFORM public.append_audit_log(
    p_admin_id, 'DISPUTE_ADJUDICATE', 'DISPUTE', v_dispute.id,
    jsonb_build_object('ruling', 'PENDING', 'orderStatus', v_order.status, 'listingStatus', 'LOCKED'),
    jsonb_build_object('ruling', p_ruling, 'orderStatus', v_new_order_status, 'listingStatus', v_new_listing_status),
    CASE p_ruling WHEN 'BUYER_FAVORED' THEN '買家有理' ELSE '賣家有理' END
  );

  RETURN v_dispute;
END;
$$;

-- 4. 雙向提交評價並原子重算算術平均（四捨五入至小數一位）（FR-019, BR-009）
CREATE OR REPLACE FUNCTION public.submit_review_atomic(
  p_order_id uuid,
  p_reviewer_id uuid,
  p_rating smallint,
  p_received_at timestamptz,
  p_comment text DEFAULT NULL
)
RETURNS TABLE (
  review_id uuid,
  order_id uuid,
  reviewer_id uuid,
  reviewee_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  updated_average_rating numeric(2, 1)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_reviewee_id uuid;
  v_review public.reviews;
  v_avg numeric(2, 1);
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;

  IF p_reviewer_id = v_order.buyer_id THEN
    v_reviewee_id := v_order.seller_id;
  ELSIF p_reviewer_id = v_order.seller_id THEN
    v_reviewee_id := v_order.buyer_id;
  ELSE
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_PARTICIPANT';
  END IF;

  PERFORM id FROM public.users
  WHERE id IN (p_reviewer_id, v_reviewee_id)
  ORDER BY id
  FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = p_reviewer_id AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF v_order.status <> 'COMPLETED' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:ONLY_COMPLETED_ORDER_REVIEWABLE';
  END IF;
  IF p_received_at IS NULL OR v_order.review_deadline IS NULL OR p_received_at >= v_order.review_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:REVIEW_DEADLINE_PASSED';
  END IF;

  INSERT INTO public.reviews (order_id, reviewer_id, reviewee_id, rating, comment)
  VALUES (v_order.id, p_reviewer_id, v_reviewee_id, p_rating, NULLIF(btrim(p_comment), ''))
  RETURNING * INTO v_review;

  SELECT ROUND(AVG(r.rating)::numeric, 1)
    INTO v_avg
    FROM public.reviews r
   WHERE r.reviewee_id = v_reviewee_id;

  UPDATE public.users
     SET average_rating = v_avg,
         updated_at = NOW()
   WHERE id = v_reviewee_id;

  RETURN QUERY
  SELECT v_review.id, v_review.order_id, v_review.reviewer_id, v_review.reviewee_id,
         v_review.rating, v_review.comment, v_review.created_at, v_avg;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'CONFLICT:ALREADY_REVIEWED';
END;
$$;

-- 強制撤銷公開與前端角色執行權，僅限 Nitro service_role 呼叫（對齊架構 v0.1.1）
REVOKE EXECUTE ON FUNCTION public.create_dispute_atomic(uuid, uuid, text, text[], timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_dispute_atomic(uuid, uuid, text, text[], timestamptz) TO service_role;

REVOKE EXECUTE ON FUNCTION public.respond_dispute_atomic(uuid, uuid, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_dispute_atomic(uuid, uuid, text, text[]) TO service_role;

REVOKE EXECUTE ON FUNCTION public.adjudicate_dispute_atomic(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjudicate_dispute_atomic(uuid, uuid, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.submit_review_atomic(uuid, uuid, smallint, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_review_atomic(uuid, uuid, smallint, timestamptz, text) TO service_role;
```

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面／SQL | 驗證方式／備註 |
| :--- | :--- | :--- |
| **`FR-017`** | `POST /api/disputes`, `CreateDisputeSchema`, `DisputeService.raiseDispute`, `ImageUploadService.verifyOwnedImages`, `create_dispute_atomic` | 驗證買家於 `PENDING_CONFIRMATION` 且 `now < confirmDeadline` 附 1～10 張證據圖片與說明提出爭議、轉 `DISPUTED`、暫停自動完成並隱藏賣家收件個資（`UT-AFS-01`～`UT-AFS-04`） |
| **`FR-018`** | `POST /api/disputes/:id/respond`, `GET /api/disputes/:id`, `DisputeService.submitSellerResponse`, `DisputeService.adjudicateDispute`、`getEvidenceSignedUrl`, `adjudicate_dispute_atomic`, `/api/uploads/signed-url` | 驗證賣家上傳照片／外部對話截圖回應、買賣雙方與管理員透過私有桶簽章檢視證據、管理員裁決寫入 `audit_logs` 並正確聯動訂單／刊登狀態（`UT-AFS-05`～`UT-AFS-09`） |
| **`FR-019`** | `POST /api/reviews`, `GET /api/reviews`, `CreateReviewSchema`, `ReviewService.submitReview`, `submit_review_atomic`, `trg_reviews_immutable` | 驗證 1～5 整數星等、文字 ≤500 字、限評 1 次（`UNIQUE(order_id, reviewer_id)`）、不可修改刪除、算術平均四捨五入至小數一位及已刪帳顯示「已刪除使用者」（`UT-AFS-10`～`UT-AFS-15`、`INT-AFS-01`） |
| **`BR-006`** | `AfterSalesPolicy.assertCanRaiseDispute`, `create_dispute_atomic` 前置狀態檢核 | 驗證 `PENDING_SHIPMENT`、`SHIPPING`、`COMPLETED`、`CANCELLED`、`DISPUTED` 皆拒提爭議並回 `409`（`UT-AFS-01`） |
| **`BR-007`** | `CreateDisputeSchema`（`reason === 'CONDITION_MISMATCH'`）, `SellerDisputeResponseSchema`, `disputes.reason` CHECK 約束 | 驗證非「書況不符」原因遭拒，且雙方均可附加照片與外部對話截圖（`UT-AFS-03`, `UT-AFS-05`） |
| **`BR-008`** | `AdjudicateDisputeSchema`, `AfterSalesPolicy.assertCanAdjudicate`, `adjudicate_dispute_atomic` 二元分支 | 驗證僅接受 `BUYER_FAVORED`（→ `CANCELLED` / `INACTIVE`）與 `SELLER_FAVORED`（→ `COMPLETED` / `SOLD`），並拒絕二次裁決（`UT-AFS-07`～`UT-AFS-09`） |
| **`BR-009`** | `AfterSalesPolicy.assertCanSubmitReview`, `DeadlineClock.isBeforeDeadline`, `submit_review_atomic` | 驗證已取消訂單拒評（`409`）、`now === reviewDeadline` 滿期限拒評（`422`）（`UT-AFS-10`, `UT-AFS-11`、`INT-AFS-01`） |
| **`NFR-002`** | Order §3.3 狀態轉移契約與 `create_dispute_atomic` / `adjudicate_dispute_atomic` 列鎖及狀態檢查 | 驗證所有爭議與裁決嚴格遵循合法訂單狀態轉移（`UT-AFS-01`, `UT-AFS-08`, `UT-AFS-09`） |
| **`NFR-005`** | `getEvidenceSignedUrl`、伺服器帳號有效性與白名單檢核 | 非關聯身分、停用或跨案路徑均不簽章（`UT-AFS-06`、Admin `INT-ADM-05`） |
| **`NFR-007`** | `shared-infra` `ImageUploadService.verifyOwnedImages` & `POST /api/uploads/images`（`sharp` 解碼與 5 MB 檢查） | 驗證拒絕未驗證、他人歸屬或不存在之圖片路徑；檔案解碼／格式／大小由 `shared-infra` 單元測試覆蓋（`UT-AFS-04`, `UT-AFS-06`） |

---

## 8. 單元測試規劃（Unit Test Plan）

所有測試置於 `tests/unit/after-sales/*.spec.ts`，以 Vitest 搭配純函式直測及 Fake `AfterSalesRepository`／Fake `OrderService`／Fake `ImageUploadService`／Fake `StorageGateway`／Fake `DeadlineClock` 執行，無須連線真實 Supabase（直接銜接 HW5 Part B）：

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| **`UT-AFS-01`** | `DisputeService` / `AfterSalesPolicy` | 對 `PENDING_SHIPMENT`、`SHIPPING`、`COMPLETED`、`CANCELLED` 或已 `DISPUTED` 訂單呼叫 `raiseDispute()` | 拒絕提出爭議並拋出 `AppError(409, 'INVALID_STATE_TRANSITION')`（`BR-006`） |
| **`UT-AFS-02`** | `DisputeService` / `AfterSalesPolicy` | 買家於 `now === confirmDeadline`（剛好滿確認期限）與 `now > confirmDeadline` 提出爭議 | 拋出 `AppError(422, 'DEADLINE_EXPIRED')`，不建立爭議亦不寫入資料庫 |
| **`UT-AFS-03`** | `CreateDisputeSchema` | 匯入 Zod 4 Schema。買家附件張數 0、1、10、11；重複／trim 後重複路徑、錯誤原因及空白或過長說明；賣家省略附件、10／11 張及重複路徑 | 買家接受 1～10 張單一陣列，賣家省略得 `[]`，非法輸入映射 `400 VALIDATION_ERROR`。 |
| **`UT-AFS-04`** | `DisputeService` | 賣家／第三人呼叫 `raiseDispute()`；以及買家傳入他人 `actorId` 或不存在的 `evidencePhotoPaths` | 非買家或他人圖片拋出 `403 FORBIDDEN`；不存在路徑由 Fake `ImageUploadService` 拋出 `422 IMAGE_NOT_FOUND` |
| **`UT-AFS-05`** | `DisputeService` | 該筆訂單賣家於 `PENDING` 爭議提交文字回應與對話截圖；以及在已裁決爭議上再次提交回應 | 未裁決時成功呼叫 `respondDisputeAtomic`；已裁決時拋出 `409 INVALID_STATE_TRANSITION` |
| **`UT-AFS-06`** | `DisputeService` | 分別以本案買家、賣家、有效管理員、無關會員及停用／刪除帳號請求；另測不存在案件、別案路徑、類似前綴及 Storage 故障 | 合法時只以固定桶名及 300 秒呼叫一次並回傳原簽章結果；任何授權拒絕或案件不存在均完全不呼叫簽章器；Storage 暫時失敗回 `503` |
| **`UT-AFS-07`** | `AdjudicateDisputeSchema` / `DisputeService` | 非管理員（`role: 'MEMBER'`）呼叫 `adjudicateDispute()`；或傳入無效 `ruling` 值 | 非管理員拋出 `403 FORBIDDEN`；無效裁決結果遭 Zod 拒絕 |
| **`UT-AFS-08`** | `DisputeService` | 管理員對 `PENDING` 爭議執行 `BUYER_FAVORED` 裁決 | `adjudicateDisputeAtomic` 將訂單轉 `CANCELLED`、刊登轉 `INACTIVE`、寫入 `DISPUTE_ADJUDICATE` 稽核紀錄 |
| **`UT-AFS-09`** | `DisputeService` | 管理員對 `PENDING` 爭議執行 `SELLER_FAVORED` 裁決；以及對已裁決爭議重複裁決 | 首次成功轉 `COMPLETED`／刊登 `SOLD` 並開啟 `review_deadline`；重複裁決拋出 `409 INVALID_STATE_TRANSITION` |
| **`UT-AFS-10`** | `ReviewService` / `AfterSalesPolicy` | 對 `CANCELLED`（含買家有理裁決後）或未完成訂單呼叫 `submitReview()` | 拋出 `AppError(409, 'INVALID_STATE_TRANSITION')`（已取消訂單不可評價，`BR-009`） |
| **`UT-AFS-11`** | `ReviewService` / `AfterSalesPolicy` | 於 `now === reviewDeadline`（剛好滿 336h）與 `now < reviewDeadline` 提交評價 | `now < reviewDeadline` 成功建評；`now === reviewDeadline` 拋出 `AppError(422, 'DEADLINE_EXPIRED')` |
| **`UT-AFS-12`** | `ReviewService` | 同一評價者對同一已完成訂單第二次呼叫 `submitReview()`（Fake Repository 拋出 `CONFLICT`） | 拋出 `AppError(409, 'CONFLICT')`，維持每方每筆限評 1 次 |
| **`UT-AFS-13`** | `CreateReviewSchema` | 測試漏填 `rating`、星等為 `0`、`6`、`4.5`（非整數）、`1`、`5`，以及 `comment` 500 字 vs 501 字與夾帶多餘欄位 `reviewerId` | 非法星等、超過 500 字或多餘欄位遭拒；漏填映射 `400 VALIDATION_ERROR`、`rating` 欄位「請選擇 1～5 顆星等」；合法範圍通過 |
| **`UT-AFS-14`** | `ReviewService`／Repository 映射 | Fake Repository 回傳持久化平均值 `4.8`，當頁只含一筆 5 星；另測該頁為空但仍有歷史評價，以及無評價時回 `null` | Service 保留 `4.8` 或 `null`，與當頁星等或筆數無關；Repository 將 `average_rating` 投影為 `number \| null` |
| **`UT-AFS-15`** | `ReviewService` | 查詢含已刪除帳號評分之評價清單（`reviewerNickname: '已刪除使用者'`） | 既有星等與內容完整保留公開顯示，評價者署名呈現「已刪除使用者」（`FR-024`） |
| **`UT-AFS-16`** | `DisputeService` | 呼叫 `hasOpenDisputesForUser(userId)` 測試使用者存在 `PENDING` 爭議 vs 僅有已裁決爭議 | 存在 `PENDING` 爭議回傳 `true`（阻擋刪帳）；僅已裁決爭議回傳 `false` |

## 9. 實作整合驗證規劃

`INT-AFS-01`（`FR-019`、`BR-009`）納入 #35 STS，在 #36 建立的獨立 PostgreSQL 本地／CI 環境套用實際 migration 及可重現的資料。以不同筆已完成且未逾期的訂單經 `submit_review_atomic` 寫入同一被評價者的 `[4, 5, 5, 5]`，斷言最後一次 RPC 及 `users.average_rating` 都為 `4.8`，並驗證無評價者資料仍是 SQL `NULL`。公開評價 API、Account 公開檔案及 Browse 賣家資料都應沿用保存值，包含評價分頁只回傳一筆 5 星的情境。
