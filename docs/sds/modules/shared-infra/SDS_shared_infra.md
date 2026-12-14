# SDS-MOD-07：跨模組共用基礎設施模組（Shared Infrastructure Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-07` |
| 文件版本 | `v1.1` |
| 所屬模組 | 跨模組共用基礎設施模組（`shared-infra`） |
| 制定日期 | 2026-12-10 |
| 文件狀態 | **實作前設計基線候選（v1.1，依 #34 最終整合檢查更新）** |
| 負責組員 | `Achang0611` |
| 對應程式碼目錄 | `app/layouts/`, `app/components/common/`, `app/middleware/`, `server/middleware/`, `server/utils/`, `server/modules/shared-infra/`, `shared/`, `supabase/`, `tests/unit/shared-infra/` |
| 同資料夾圖檔清單 | [shared_infra_class_diagram.mmd](./shared_infra_class_diagram.mmd)、[image_upload_sequence.mmd](./image_upload_sequence.mmd)、[cron_expiry_sequence.mmd](./cron_expiry_sequence.mmd) |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md)（v0.1.1） ｜ [設計決策](../../architecture/03_design_decisions.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組封裝所有跨業務模組共用之技術基礎設施、安全守衛與外部服務 Adapter（遵循 `DD-03` DIP 依賴反轉原則），向其餘 6 個業務模組（`account`、`listing`、`browse`、`order`、`after-sales`、`admin`）提供穩定、可替換且易於執行 Vitest 單元測試的共用契約。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 責任歸屬 |
| :--- | :--- | :--- |
| **`NFR-001`** | 全域響應式版型（`@nuxt/ui` v4 + Tailwind CSS）、共用 UI 元件與 `Asia/Taipei` 時間顯示格式化 | 共用層主責 |
| **`NFR-004`** | Supabase Auth（GoTrue bcrypt cost = 10）伺服器端連線封裝與 Session 解析中介層 | 共用層主責 |
| **`NFR-005`** | 統一 Auth / Verified / RBAC 伺服器守衛（`requireAuth`, `requireVerifiedUser`, `requireAdmin`）、雙 Supabase Client 分流與基準 RLS／`REVOKE EXECUTE` 框架 | 共用層主責 |
| **`NFR-006`** | 共用 `AuditLogService` 永久寫入介面與不可竄改 `audit_logs` 資料表（操作時間、操作者 ID、操作類型、對象 ID、前後狀態、備註） | 共用層主責 |
| **`NFR-007`** | 共用 `ImageUploadService`：檢核大小 `≤ 5 MB` 與 `sharp` 實際解碼驗證（僅接受 JPEG / PNG / WebP）後寫入 Supabase Storage | 主責（供 `listing`、`after-sales` 呼叫） |
| **`NFR-010`** | TypeScript + Nuxt 4 + Supabase 核心專案組態、共用 `shared/` 契約與統一 `AppError` 錯誤處理 | 共用層主責 |
| **`BR-003` / `BR-005`** | `pg_cron` 每 30 秒逾期自動取消／自動完成原子結轉排程函式與共用 `DeadlineClock` 時間邊界判斷工具 | 排程與時間工具主責 |
| **`FR-003`** | `EmailGateway` 抽象介面與 `Resend`（主選）／`Nodemailer`（備選）註冊驗證信 Adapter | 基礎設施 Adapter |
| **`FR-006`** | `ExternalBookClient` 抽象介面與 Google Books API / Open Library API 查詢與逾時降級 Adapter | 基礎設施 Adapter |

### 1.2 全系統資料表擁有權與跨模組協作邊界

下表列出各資料表的主責模組與跨模組存取契約。

| 負責模組 | 擁有之資料表／資料庫資產 | 跨模組存取規範 |
| :--- | :--- | :--- |
| **`shared-infra`** | `public.audit_logs`、基準安全 Migration（`ALTER DEFAULT PRIVILEGES`、`public.is_admin()`）、`pg_cron` 排程與 `public.process_expired_orders()` | 後台異動 RPC 透過 `append_audit_log` 交易內寫入。顯式收件資料查閱由 Order 在同一個原子 RPC 內透過 `append_audit_log` 記錄。 |
| **`account`** | `public.users`、`public.email_verification_tokens`、`auth.users` `BEFORE UPDATE` Trigger | `shared-infra` 守衛唯讀查詢 `public.users` 之 `role`, `is_email_verified`, `is_active` |
| **`listing`** | `public.books`、`public.listings`、`public.listing_photos` | `browse` 透過 `User Client` 與 Listing 的 `browse_active_listings` 投影唯讀查詢；`order` 經原子 RPC 更新刊登狀態 |
| **`browse`** | （無獨立寫入表，可對 `books`/`listings` 提出檢索索引需求） | 純唯讀模組 |
| **`order`** | `public.orders`、`public.shipments` | `pg_cron` 與 `after-sales` 透過受控原子 RPC 更新狀態 |
| **`after-sales`** | `public.disputes`、`public.reviews` | 證據上傳使用 `ImageUploadService`，After-Sales 授權後呼叫 `StorageGateway.createSignedUrl` |
| **`admin`** | `public.system_settings`（出貨／確認／評價三種期限設定） | `order`、`after-sales` 與 `pg_cron` 讀取同一筆有效設定，僅 `admin` 可調整 |

---

## 2. 元件設計說明（Component Design Description）

### 2.1 內部元件職責與依賴表

| 元件／介面名稱 | 檔案路徑 | 職責說明 | 依賴介面／SOUP |
| :--- | :--- | :--- | :--- |
| **`SupabaseClientProvider` / `NuxtSupabaseClientProvider`** | `server/modules/shared-infra/supabase.client.ts` | 明確區分 `getUserClient(event)`（`serverSupabaseClient`，帶使用者 JWT 受 RLS 約束）與 `getServiceRoleClient()`（`serverSupabaseServiceRole`，僅限受控 RPC 與系統特權操作） | `@nuxtjs/supabase`, `@supabase/supabase-js` |
| **`ServerGuards`** | `server/utils/guards.ts` | 提供 `resolveAuthContext`、`requireAuth`（含停用帳號檢查）、`requireVerifiedUser` 與 `requireAdmin`，統一回傳強型別 `AuthContext` 或拋出標準 `AppError` | `SupabaseClientProvider`, `AppError` |
| **`AppError` / `toHttpError`** | `shared/constants/error-codes.ts`, `server/utils/http-error.ts` | 定義跨模組領域錯誤類別與統一 HTTP 錯誤轉換器（屏蔽資料庫堆疊與內部例外，附加 `requestId`） | Nitro `createError`, Zod |
| **`ImageValidator` / `SharpImageValidator`** | `server/modules/shared-infra/image-validator.adapter.ts` | 先驗證檔案位元組 `≤ 5 MB`，再透過 `sharp` 實際解碼影像並比對真實格式白名單（`jpeg`/`png`/`webp`），阻擋偽造副檔名或損毀檔 | `sharp` |
| **`StorageGateway` / `SupabaseStorageAdapter`** | `server/modules/shared-infra/storage.adapter.ts` | 封裝 Supabase Storage 上傳、物件存在性查驗（`exists()`）、刪除與依傳入桶名、物件路徑及秒數執行 Storage 簽章 | `SupabaseClientProvider` |
| **`ImageUploadService`** | `server/modules/shared-infra/image-upload.service.ts` | 組合 `ImageValidator` 與 `StorageGateway`，依用途（`listing_photo` / `dispute_evidence`）分流至公開或私有 Bucket、生成 UUID 路徑，並提供兩階段上傳之路徑擁有權與存在性查驗（`verifyOwnedImages()`） | `ImageValidator`, `StorageGateway`, `AppError` |
| **`EmailGateway` / `ResendEmailAdapter` / `NodemailerEmailAdapter`** | `server/modules/shared-infra/email.gateway.ts` | 封裝註冊 Email 驗證信寄送（`FR-003`），預設走 Resend，支援透過環境變數無痛切換至 Nodemailer SMTP | `resend`, `nodemailer` |
| **`ExternalBookClient` / `GoogleBooksAdapter` / `OpenLibraryAdapter` / `FallbackBookClient`** | `server/modules/shared-infra/external-book.client.ts` | 封裝 ISBN 外部書目查詢（`FR-006`），以組合器實現 Google Books 優先、逾時或查無自動降級 Open Library，兩者皆無時回傳 `null` | Nitro `$fetch` |
| **`AuditLogService` / `SupabaseAuditLogService`** | `server/modules/shared-infra/audit-log.service.ts` | 使用 `service_role` 將後台管理異動與收件個資查閱寫入永久不可變之 `public.audit_logs`（`NFR-006`, `NFR-009`） | `SupabaseClientProvider` |
| **`DeadlineClock` / `SystemDeadlineClock`** | `server/modules/shared-infra/deadline-clock.ts` | 提供可注入／可 Mock 的 UTC 時間基準、小時加減、`now < deadline` 嚴格邊界判定與 `Asia/Taipei` 顯示格式化 | 標準 JS `Date` / `Intl.DateTimeFormat` |
| **`InfraContainer`** | `server/modules/shared-infra/container.ts` | 依賴組合根（Composition Root），依環境變數組裝各 Adapter 單例並供業務模組 Service 與測試覆寫注入 | 上述各 Adapter |

### 2.2 模組類別與介面結構圖

原始圖檔（Diagrams as Code）：[shared_infra_class_diagram.mmd](./shared_infra_class_diagram.mmd)

```mermaid
classDiagram
    direction TB

    class SupabaseClientProvider {
        <<interface>>
        +getUserClient(event) SupabaseClient
        +getServiceRoleClient() SupabaseClient
    }

    class NuxtSupabaseClientProvider {
        +getUserClient(event) SupabaseClient
        +getServiceRoleClient() SupabaseClient
    }

    class AuthContext {
        +UUID userId
        +String email
        +SystemRole role
        +Boolean isEmailVerified
        +Boolean isActive
    }

    class ServerGuards {
        +resolveAuthContext(event) AuthContext?
        +requireAuth(event) AuthContext
        +requireVerifiedUser(event) AuthContext
        +requireAdmin(event) AuthContext
    }

    class AppError {
        +ErrorCode code
        +Integer httpStatus
        +String message
        +Object details
    }

    class HttpErrorMapper {
        <<server/utils/http-error.ts>>
        +toHttpError(err, requestId) HttpErrorResponse
    }

    class ImageValidator {
        <<interface>>
        +validateAndDecode(buffer, declaredMime) ValidatedImage
    }

    class SharpImageValidator {
        -Integer maxBytes
        -String[] allowedFormats
        +validateAndDecode(buffer, declaredMime) ValidatedImage
    }

    class StorageGateway {
        <<interface>>
        +uploadObject(params) StorageUploadResult
        +exists(bucket, path) Boolean
        +createSignedUrl(bucket, path, expiresInSec) SignedUrlResult
        +deleteObject(bucket, path) void
    }

    class SupabaseStorageAdapter {
        -SupabaseClientProvider clientProvider
        +uploadObject(params) StorageUploadResult
        +exists(bucket, path) Boolean
        +createSignedUrl(bucket, path, expiresInSec) SignedUrlResult
        +deleteObject(bucket, path) void
    }

    class VerifiedImageRef {
        +StorageBucket bucket
        +String path
        +String publicUrl
    }

    class ImageUploadService {
        -ImageValidator validator
        -StorageGateway storage
        +uploadImage(actorId, purpose, file) UploadedImageDto
        +verifyOwnedImages(params) VerifiedImageRef[]
    }

    class EmailGateway {
        <<interface>>
        +sendVerificationEmail(payload) void
    }

    class ResendEmailAdapter {
        -String apiKey
        -String fromAddress
        +sendVerificationEmail(payload) void
    }

    class NodemailerEmailAdapter {
        -String smtpUrl
        -String fromAddress
        +sendVerificationEmail(payload) void
    }

    class ExternalBookClient {
        <<interface>>
        +lookupByIsbn(isbn13) ExternalBookMetadata
    }
    note for ExternalBookClient "Receives validated ISBN-13 from Listing"

    class GoogleBooksAdapter {
        -String apiKey
        -Integer timeoutMs
        +lookupByIsbn(isbn13) ExternalBookMetadata
    }

    class OpenLibraryAdapter {
        -Integer timeoutMs
        +lookupByIsbn(isbn13) ExternalBookMetadata
    }

    class FallbackBookClient {
        -ExternalBookClient primary
        -ExternalBookClient fallback
        +lookupByIsbn(isbn13) ExternalBookMetadata
    }

    class AuditLogService {
        <<interface>>
        +record(entry) void
    }

    class SupabaseAuditLogService {
        -SupabaseClientProvider clientProvider
        +record(entry) void
    }

    class DeadlineClock {
        <<interface>>
        +nowUtc() Date
        +addHours(base, hours) Date
        +isBeforeDeadline(now, deadline) Boolean
        +formatTaipei(utcDate) String
    }

    class SystemDeadlineClock {
        +nowUtc() Date
        +addHours(base, hours) Date
        +isBeforeDeadline(now, deadline) Boolean
        +formatTaipei(utcDate) String
    }

    SupabaseClientProvider <|.. NuxtSupabaseClientProvider
    ServerGuards ..> SupabaseClientProvider : uses
    ServerGuards ..> AuthContext : returns
    ServerGuards ..> AppError : throws
    HttpErrorMapper ..> AppError : converts

    ImageValidator <|.. SharpImageValidator
    StorageGateway <|.. SupabaseStorageAdapter
    SupabaseStorageAdapter --> SupabaseClientProvider
    ImageUploadService --> ImageValidator
    ImageUploadService --> StorageGateway
    ImageUploadService ..> VerifiedImageRef : returns
    ImageUploadService ..> AppError : throws

    EmailGateway <|.. ResendEmailAdapter
    EmailGateway <|.. NodemailerEmailAdapter

    ExternalBookClient <|.. GoogleBooksAdapter
    ExternalBookClient <|.. OpenLibraryAdapter
    ExternalBookClient <|.. FallbackBookClient
    FallbackBookClient o-- ExternalBookClient : primary / fallback

    AuditLogService <|.. SupabaseAuditLogService
    SupabaseAuditLogService --> SupabaseClientProvider

    DeadlineClock <|.. SystemDeadlineClock
```

### 2.3 全域 RWD 版型與時區顯示規範（`NFR-001`）

- **前端版型分工**：
  - `app/layouts/default.vue`：前台共用響應式版型（採用 `@nuxt/ui` v4 `UHeader`、`UContainer`、`UFooter` 與 Tailwind 斷點 `sm/md/lg`），手機版收合導覽列為抽屜選單，確保主要表單、卡片與按鈕無錯位遮擋。
  - 前台桌面導覽與行動抽屜共用 `SiteNav` 的 Session 查詢結果。SSR 以當前請求 Cookie 呼叫 `GET /api/auth/me`，由 Nuxt 將結果交給瀏覽器。跨頁及瀏覽器 Auth 狀態變更後重新查詢。回 `200` 時顯示會員項目，回 `401` 或 `403` 時顯示訪客項目，查詢暫時失敗時沿用最近一次確認的狀態。受保護操作由 §3.4 的伺服器守衛授權。
  - `app/layouts/admin.vue`：管理後台專屬版型，結合 `app/middleware/admin.ts` 前端路由守衛（僅改善 UX，實際存取控制一律以伺服器端 `requireAdmin` 為準），表格區塊於行動裝置支援水平捲動（`overflow-x-auto`）。
- **時間顯示統一規範**：所有前後端傳輸一律使用 ISO-8601 UTC 字串，前端透過 `shared/utils/date.ts` 之 `formatTaipeiDateTime(isoUtc)` 統一以 `Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })` 呈現台灣時間。

---

## 3. 核心流程與演算法（Workflows and Algorithms）

### 3.1 圖片上傳與 `sharp` 實圖解碼驗證流程（`NFR-007`）

原始圖檔（Diagrams as Code）：[image_upload_sequence.mmd](./image_upload_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor User as 使用者瀏覽器 (Nuxt App)
    participant API as Nitro API (/api/uploads/images)
    participant Guard as ServerGuards
    participant Svc as ImageUploadService
    participant Val as SharpImageValidator (sharp)
    participant Store as SupabaseStorageAdapter
    participant Bucket as Supabase Storage

    User->>API: POST multipart/form-data (file, purpose)
    alt purpose == listing_photo
        API->>Guard: requireVerifiedUser(event)
    else purpose == dispute_evidence
        API->>Guard: requireAuth(event)
    end
    Guard-->>API: AuthContext (或拋出 401 / 403)

    API->>Svc: uploadImage(actorId, purpose, fileBuffer)
    Svc->>Val: validateAndDecode(fileBuffer, declaredMime)

    alt fileBuffer.byteLength == 0 或超過 5 MB
        Val-->>API: 拋出 AppError (400 / 413 IMAGE_TOO_LARGE)
        API-->>User: 回傳統一錯誤 JSON（含原因）
    else 檔案大小合法
        Val->>Val: sharp(buffer, failOn=error).metadata()
        alt 真實格式不屬於 jpeg / png / webp
            Val-->>API: 拋出 AppError (422 IMAGE_UNSUPPORTED_FORMAT)
            API-->>User: 回傳統一錯誤 JSON（格式不符）
        else 格式合法，執行完整像素解碼
            Val->>Val: sharp(buffer, failOn=error).stats()
            alt 影像截斷或損毀無法解碼
                Val-->>API: 拋出 AppError (422 IMAGE_CORRUPTED)
                API-->>User: 回傳統一錯誤 JSON（無法解讀為圖片）
            else 解碼驗證通過
                Val-->>Svc: ValidatedImage (format, mimeType, sizeBytes)
                Svc->>Svc: 決定目標桶 (listing-photos / dispute-evidence) 與 UUID 路徑
                Svc->>Store: uploadObject(bucket, path, buffer, mimeType)
                Store->>Bucket: 透過 service_role 上傳物件
                Bucket-->>Store: 上傳成功
                Store-->>Svc: StorageUploadResult
                Svc-->>API: UploadedImageDto
                API-->>User: 201 Created (bucket, path, mimeType, sizeBytes, publicUrl)
            end
        end
    end
```

#### 圖片驗證演算法步驟
1. **解碼前大小閘門**：先檢查 `buffer.byteLength > 0` 且 `buffer.byteLength <= 5 * 1024 * 1024`（5 MB）；超限立即回 `413 IMAGE_TOO_LARGE`，避免惡意大檔造成記憶體耗盡（OOM）。
2. **真實格式檢查**：以 `sharp(buffer, { failOn: 'error', limitInputPixels: 268_402_689 })` 讀取 `metadata()`；不信任瀏覽器提供的檔名或 `Content-Type`，嚴格檢查 `metadata.format` 是否屬於 `{'jpeg', 'png', 'webp'}`，否則回 `422 IMAGE_UNSUPPORTED_FORMAT`。
3. **完整像素解碼檢核**：執行 `await sharp(buffer, { failOn: 'error' }).stats()` 強迫 libvips 實際解碼整張影像；凡截斷、毀損或內含異常區塊者，捕捉例外並回 `422 IMAGE_CORRUPTED`。
4. **路徑正規化與分桶**：忽略原始檔名，由伺服器產生 `<purpose>/<actorId>/<crypto.randomUUID()>.<ext>` 路徑（副檔名統一正規化：`jpeg → jpg`、`png → png`、`webp → webp`）；`listing_photo` 寫入公開讀桶 `listing-photos`，`dispute_evidence` 寫入私有桶 `dispute-evidence`。

#### 兩階段上傳路徑擁有權與存在性查驗演算法（供 `Listing` / `After-Sales` 呼叫）
當業務模組於兩階段上傳的第二階段（例如 `Listing` 送出建立／編輯／重新上架之 `photoPaths`，或 `After-Sales` 送出爭議證據路徑）呼叫 `ImageUploadService.verifyOwnedImages({ actorId, purpose, paths })` 時，依序執行以下檢核：
1. **非空與去重檢核**：確認 `paths` 至少 1 筆且不含重複路徑，違者拋出 `400 VALIDATION_ERROR`。
2. **嚴格格式與擁有權檢核（防路徑穿越與 IDOR）**：
   - 逐筆以正規表示式 `^(listing_photo|dispute_evidence)/([0-9a-f-]{36})/[0-9a-f-]{36}\.(jpg|png|webp)$` 檢核，嚴格禁止 `..`、前導 `/` 或查詢字串；格式不符拋出 `400 VALIDATION_ERROR`。
   - 驗證擷取出的前綴 `<purpose>` 與 `<ownerId>` 必須**完全等於**呼叫端傳入之 `purpose` 與 `actorId`；若意圖引用他人已上傳照片或跨用途混用（例如拿 `dispute_evidence` 充當刊登照），一律拋出 `403 FORBIDDEN`。
3. **Storage 存在性查驗**：依 `purpose` 對應目標 Bucket（`listing_photo` → `listing-photos`、`dispute_evidence` → `dispute-evidence`），透過 `Promise.all` 並行呼叫 `StorageGateway.exists(bucket, path)`（底層以 `service_role` 呼叫 `supabase.storage.from(bucket).exists(path)` 僅讀 metadata、不下載檔本體）；任一物件不存在即拋出 `422 IMAGE_NOT_FOUND`。
4. **回傳權威參考**：全數通過後回傳 `VerifiedImageRef[]`，對 `listing-photos` 由伺服器端依 `NUXT_PUBLIC_SUPABASE_URL` 組裝權威 `publicUrl`，業務模組無須信任前端傳來之 URL。

---

### 3.2 `pg_cron` 每 30 秒逾期結轉與 API 即時時間閘門（`BR-003`, `BR-005`, `BR-012`）

原始圖檔（Diagrams as Code）：[cron_expiry_sequence.mmd](./cron_expiry_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor User as 買家／賣家
    participant API as Nitro API (Order / Dispute / Review)
    participant Clock as DeadlineClock
    participant Cron as Supabase pg_cron (每 30 秒)
    participant PG as PostgreSQL (process_expired_orders RPC)

    Note over User,Clock: 【路徑 A：API 層即時時間閘門（防範排程空窗期）】
    User->>API: 請求出貨 / 取消 / 確認收貨 / 提出爭議 / 評價
    API->>Clock: 擷取 receivedAt 並比較 order.stageDeadline
    alt receivedAt >= stageDeadline（剛好滿期限或逾期）
        Clock-->>API: false
        API-->>User: 422 DEADLINE_EXPIRED（即時拒絕逾期操作）
    else receivedAt < stageDeadline
        Clock-->>API: true
        API-->>User: 以同一 receivedAt 委派 Service 並傳入 RPC
    end

    Note over Cron,PG: 【路徑 B：pg_cron 每 30 秒原子結轉（確保到期後 60 秒內完成）】
    Cron->>PG: SELECT public.process_expired_orders()
    PG->>PG: BEGIN TRANSACTION
    PG->>PG: 鎖定逾出貨期限之 PENDING_SHIPMENT 訂單 (ship_deadline <= NOW(), FOR UPDATE SKIP LOCKED)
    PG->>PG: 批次更新 orders.status = CANCELLED，聯動 listings.status = INACTIVE (BR-003, BR-013)
    PG->>PG: 讀取 system_settings.review_deadline_hours (BR-012)
    PG->>PG: 鎖定逾確認期限且非 DISPUTED 之 PENDING_CONFIRMATION 訂單 (confirm_deadline <= NOW(), FOR UPDATE SKIP LOCKED)
    PG->>PG: 批次更新 orders.status = COMPLETED、寫入 review_deadline，聯動 listings.status = SOLD (BR-005)
    PG->>PG: COMMIT
    PG-->>Cron: 回傳處理筆數摘要
```

#### 時間邊界與並發安全原則
- **請求時間**。Nitro 於入口透過 `DeadlineClock.nowUtc()` 保存一次 `receivedAt`。出貨、取消、確認、提出爭議與評價使用 `isBeforeDeadline(receivedAt, deadline)`，滿期限即拒絕。RPC 用相同的伺服器時間複驗，並在鎖定後核對當前狀態。排程另依資料庫時鐘辨識到期。
- **批次更新**。`public.process_expired_orders()` 以 `FOR UPDATE SKIP LOCKED` 與互斥狀態處理到期訂單，先鎖訂單、再聯動 `LOCKED` 刊登。鎖定中略過的訂單由後續排程處理。實作階段須驗證有併發和短暫鎖等待時，仍能符合 SRS 的 60 秒期限。

---

### 3.3 外部 ISBN 書目查詢與降級演算法（`FR-006`）

1. **輸入契約**。Listing 的 `IsbnLookupSchema` 以共用 `normalizeIsbn` 驗證完整 ISBN，錯誤時由 Nitro 回 `400 VALIDATION_ERROR`。`ExternalBookClient` 接收已驗證的 13 位 ISBN 字串，各 Adapter 僅依供應商契約組裝及編碼查詢參數。
2. **主供應商查詢（Google Books API）**。`GoogleBooksAdapter` 使用 `volumes` 的 `q=isbn:<isbn13>`，設定 `timeout = 4000ms`。若成功取得 `volumeInfo` 且至少含書名，正規化欄位（`title`、`author`、`publisher` 各 trim 並截斷至 ≤ 200 字對齊 SRS 6.1）後回傳 `ExternalBookMetadata`（`source: 'GOOGLE_BOOKS'`）。[Google Books API 查詢格式](https://developers.google.com/books/docs/v1/using#PerformingSearch)
3. **自動降級（Open Library API）**。若 Google Books 回傳空結果、HTTP 429／5xx 或逾時，`FallbackBookClient` 將同一 ISBN-13 交給 `OpenLibraryAdapter`（`timeout = 4000ms`）。Adapter 使用 `/api/books` 的 `bibkeys=ISBN:<isbn13>`、`format=json`、`jscmd=data` 取得書目欄位，成功則回傳 `source: 'OPEN_LIBRARY'`。[Open Library Books API 查詢格式](https://openlibrary.org/dev/docs/api/books)
4. **查無資料處理**：若兩者皆查無資料或外部網路暫時異常，`lookupByIsbn()` 一律回傳 `null`（不回 500 阻斷上架），由 `listing` 模組回應前端顯示「查無資料，請手動填寫」。

---

### 3.4 Nitro 請求守衛管線與雙 Client 解析流程（`FR-003`, `NFR-004`, `NFR-005`）

1. **`resolveAuthContext(event)`**：透過 `serverSupabaseUser(event)` 驗證請求 Cookie 內之 Supabase Auth JWT；若有效則以 `getUserClient(event)`（受 RLS 約束）讀取 `public.users` 之 `{ role, is_email_verified, is_active }` 組裝 `AuthContext` 並快取於 `event.context.auth`（單一請求內不重複查 DB）。
2. **`requireAuth(event)`**：驗證 `AuthContext` 存在（否則拋 `401 UNAUTHORIZED`）且 `isActive === true`（若已被管理員停用則拋 `403 ACCOUNT_SUSPENDED`）。
3. **`requireVerifiedUser(event)`**：先執行 `requireAuth(event)`，再檢核 `isEmailVerified === true`（否則拋 `403 EMAIL_NOT_VERIFIED`），強制套用於所有「建立刊登、上架、下單」與刊登圖片上傳端點（落實 `FR-003`）。
4. **`requireAdmin(event)`**：先執行 `requireAuth(event)`，再檢核 `role === 'ADMIN'`（否則拋 `403 FORBIDDEN`），強制套用於所有 `/api/admin/*` 端點（落實 `NFR-005`）。
5. **雙 Client 分流守則**：一般讀取經 `getUserClient(event)` 走 PostgreSQL RLS；特權寫入與原子 RPC 僅於通過上述對應守衛後呼叫 `getServiceRoleClient()` 並顯式傳入 `auth.userId` 作為 `actorId`。

---

## 4. 模組介面規格（Component Interfaces）

本節定義之 REST Endpoints、TypeScript Port Interfaces 與全域錯誤碼為**全系統 6 大業務模組的共用契約基準**。

### 4.1 共用 REST API Endpoints（`server/api/uploads/`）

| Method | Path | 權限守衛 | Input | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`POST`** | `/api/uploads/images` | `listing_photo`：`requireVerifiedUser`<br>`dispute_evidence`：`requireAuth` | `multipart/form-data`：<br>- `file`: 單一圖片檔（≤ 5 MB，JPEG/PNG/WebP）<br>- `purpose`: `'listing_photo' \| 'dispute_evidence'` | **`201 Created`**：`UploadedImageDto`<br>**錯誤**：`400`, `401`, `403`, `413`, `422`, `500`, `503` | `NFR-007`, `FR-008`, `FR-017`, `FR-018` |
| **`GET`** | `/api/uploads/signed-url` | `requireAuth`（後續授權由 After-Sales 處理） | Query Params：<br>- `path`: Storage 物件路徑<br>- `disputeId`: 關聯爭議 UUID | **`200 OK`**：`{ signedUrl: string, expiresAt: string }`<br>**錯誤**：`400`, `401`, `403`, `404`, `503` | `FR-018`, `NFR-005` |

#### `POST /api/uploads/images` 回應 DTO 範例（`201 Created`）

```json
{
  "bucket": "listing-photos",
  "path": "listing_photo/8c4f1d2e-.../a1b2c3d4-....webp",
  "mimeType": "image/webp",
  "sizeBytes": 428910,
  "publicUrl": "https://<project>.supabase.co/storage/v1/object/public/listing-photos/listing_photo/..."
}
```

> 若 `purpose === 'dispute_evidence'`，圖片存於私有桶 `dispute-evidence`，回應中 `publicUrl` 為 `null`，前端開啟證據時透過 `GET /api/uploads/signed-url` 取得 300 秒效期簽章網址。查詢參數以 `SignedUrlQuerySchema`（`path: z.string().trim().min(1).max(300)`、`disputeId: z.string().uuid()`，`.strict()`）驗證；路由驗證 Session 與查詢參數後委派 After-Sales 的 `getEvidenceSignedUrl(actor, disputeId, path)`。After-Sales 完成有效身分、案件關聯與路徑白名單查驗後，呼叫注入的 `StorageGateway`。Shared Infra 只執行 Storage 操作，無 After-Sales 執行期依賴。Storage 服務暫不可用時回 `503 EXTERNAL_SERVICE_UNAVAILABLE`。

### 4.2 跨模組 TypeScript Port 介面（供其餘 6 模組依賴注入）

```ts
// shared/types/auth.ts
export type SystemRole = 'MEMBER' | 'ADMIN'

export interface AuthContext {
  userId: string
  email: string
  role: SystemRole
  isEmailVerified: boolean
  isActive: boolean
}

// server/modules/shared-infra/supabase.client.ts
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface SupabaseClientProvider {
  /** 帶入當前請求使用者 JWT，受 PostgreSQL RLS 約束（一般讀取優先使用；內部封裝 serverSupabaseClient(event)） */
  getUserClient(event: H3Event): Promise<SupabaseClient>
  /** 使用 service_role Key，繞過 RLS（僅限通過 Nitro Guard 之原子 RPC 與系統特權操作；由請求範圍 Adapter 封裝 serverSupabaseServiceRole(event)） */
  getServiceRoleClient(): SupabaseClient
}

// server/modules/shared-infra/image-validator.adapter.ts
export type AllowedImageFormat = 'jpeg' | 'png' | 'webp'

export interface ValidatedImage {
  format: AllowedImageFormat
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  sizeBytes: number
  width: number
  height: number
  buffer: Buffer
}

// 依 ADR-0001（寬鬆 Hexagonal）：目前僅有 SharpImageValidator 單一實作，實作期可直接依賴具體實作或函式，
// 待出現第二個影像解碼實作時再啟用此介面抽象。
export interface ImageValidator {
  validateAndDecode(buffer: Buffer, declaredMime?: string): Promise<ValidatedImage>
}

// server/modules/shared-infra/storage.adapter.ts
export type StorageBucket = 'listing-photos' | 'dispute-evidence'

export interface SignedUrlResult {
  signedUrl: string
  expiresAt: string // UTC ISO-8601
}

export interface StorageGateway {
  uploadObject(params: {
    bucket: StorageBucket
    path: string
    buffer: Buffer
    contentType: string
  }): Promise<{ path: string; publicUrl: string | null }>
  /** 以 metadata 檢查物件是否仍存在於指定 Bucket（不下載檔案本體） */
  exists(bucket: StorageBucket, path: string): Promise<boolean>
  createSignedUrl(bucket: StorageBucket, path: string, expiresInSec: number): Promise<SignedUrlResult>
  deleteObject(bucket: StorageBucket, path: string): Promise<void>
}

// server/modules/shared-infra/image-upload.service.ts
export type UploadPurpose = 'listing_photo' | 'dispute_evidence'

export interface UploadedImageDto {
  bucket: StorageBucket
  path: string
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  sizeBytes: number
  publicUrl: string | null
}

export interface VerifiedImageRef {
  bucket: StorageBucket
  path: string
  publicUrl: string | null
}

export interface ImageUploadService {
  uploadImage(
    actorId: string,
    purpose: UploadPurpose,
    file: { buffer: Buffer; declaredMime?: string },
  ): Promise<UploadedImageDto>
  /** 查驗兩階段上傳之 paths 皆符合格式、歸屬 actorId 且仍存在於對應 Bucket */
  verifyOwnedImages(params: {
    actorId: string
    purpose: UploadPurpose
    paths: string[]
  }): Promise<VerifiedImageRef[]>
}

// server/modules/shared-infra/email.gateway.ts
export interface VerificationEmailPayload {
  toEmail: string
  nickname: string
  verificationUrl: string
  expiresAtIso: string
}

export interface EmailGateway {
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>
}

// server/modules/shared-infra/external-book.client.ts
export interface ExternalBookMetadata {
  isbn: string
  title: string
  author: string
  publisher: string | null
  coverUrl: string | null
  source: 'GOOGLE_BOOKS' | 'OPEN_LIBRARY'
}

export interface ExternalBookClient {
  /** 接收 Listing 已驗證並正規化的 ISBN-13。查無資料或外部服務失敗時回傳 null。 */
  lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null>
}

// server/modules/shared-infra/audit-log.service.ts
export type AuditActionType =
  | 'USER_SUSPEND'
  | 'USER_RESTORE'
  | 'USER_ADMIN_GRANT'
  | 'LISTING_FORCE_DELIST'
  | 'DISPUTE_ADJUDICATE'
  | 'DEADLINE_SETTING_UPDATE'
  | 'RECIPIENT_PII_VIEW'

export interface AuditLogInput {
  operatorId: string
  actionType: AuditActionType
  targetEntity: 'USER' | 'LISTING' | 'ORDER' | 'DISPUTE' | 'SYSTEM_SETTING'
  targetId: string
  previousState: Record<string, unknown> | null
  newState: Record<string, unknown> | null
  note?: string | null
}

export interface AuditLogService {
  record(entry: AuditLogInput): Promise<void>
}

// server/modules/shared-infra/deadline-clock.ts
export interface DeadlineClock {
  nowUtc(): Date
  addHours(base: Date, hours: number): Date
  /** 嚴格小於：now < deadline 為 true；now >= deadline（滿期限）即回傳 false */
  isBeforeDeadline(now: Date, deadline: Date): boolean
  formatTaipei(utcDate: Date): string
}
```

### 4.3 全域統一錯誤格式與跨模組錯誤碼註冊表

所有 `/api/*` 錯誤回應一律經由 `server/utils/http-error.ts` 之 `toHttpError()` 轉換為統一結構，**嚴禁外洩原始 SQL 錯誤訊息或堆疊資訊**：

```json
{
  "error": {
    "code": "DEADLINE_EXPIRED",
    "message": "已超過操作期限，無法執行此操作",
    "details": { "deadline": "2026-12-10T10:00:00.000Z" },
    "requestId": "req_01JEV..."
  }
}
```

| 錯誤碼（`ErrorCode`） | HTTP Status | 適用情境 | 主要使用模組 |
| :--- | :---: | :--- | :--- |
| `UNAUTHORIZED` | `401` | 未登入、JWT 過期或無效 | 全模組 |
| `FORBIDDEN` | `403` | 非管理員存取後台、非資源擁有者／訂單參與者操作 | 全模組 |
| `ACCOUNT_SUSPENDED` | `403` | 帳號已被管理員停用（`isActive === false`），禁止執行操作 | `shared-infra`, `account`, `listing`, `order`, `after-sales`, `admin` |
| `EMAIL_NOT_VERIFIED` | `403` | 尚未完成註冊 Email 驗證，禁止建立刊登、上架或下單（`FR-003`） | `shared-infra`, `listing`, `order` |
| `VALIDATION_ERROR` | `400` | Zod Schema 檢核失敗（欄位缺失、字數／價格／期限範圍不符） | 全模組 |
| `NOT_FOUND` | `404` | 指定之書目、刊登、訂單、爭議或使用者不存在 | 全模組 |
| `CONFLICT` | `409` | Email 重複註冊、重複評價、有未結訂單／爭議不可刪帳、違反管理員停用或指定條件 | `account`, `after-sales`, `admin` |
| `LISTING_ALREADY_ORDERED` | `409` | 並發下單競爭失敗，回應「此刊登已被下單，無法購買」（`FR-012`, `NFR-003`） | `order` |
| `INVALID_STATE_TRANSITION` | `409` | 違反訂單 6 狀態機或刊登狀態轉移規則（`NFR-002`） | `order`, `listing`, `after-sales`, `admin` |
| `DEADLINE_EXPIRED` | `422` | 系統收到請求時間 `now >= deadline`（出貨／確認／爭議／評價已滿期限） | `order`, `after-sales` |
| `IMAGE_TOO_LARGE` | `413` | 單張圖片超過 5 MiB，或整份 multipart 請求本文超過 5 MiB + 64 KiB（`NFR-007`，見 §5.4） | `shared-infra` |
| `IMAGE_UNSUPPORTED_FORMAT` | `422` | `sharp` 解碼後真實格式非 JPEG / PNG / WebP（`NFR-007`） | `shared-infra` |
| `IMAGE_CORRUPTED` | `422` | 檔案無法正常解讀為有效圖片或影像資料損毀（`NFR-007`） | `shared-infra` |
| `IMAGE_NOT_FOUND` | `422` | 兩階段送出之圖片路徑已不存在於對應 Storage Bucket（可能已刪除或為偽造路徑） | `shared-infra`, `listing`, `after-sales` |
| `EXTERNAL_SERVICE_UNAVAILABLE` | `503` | 寄信服務暫時失敗或 Storage 服務暫不可用 | `shared-infra`, `account`, `listing`, `after-sales` |
| `INTERNAL_ERROR` | `500` | 未預期系統例外（僅記伺服器 Log，對外回傳通用訊息） | 全模組 |

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

### 5.1 金鑰與環境變數隔離（`nuxt.config.ts` `runtimeConfig`）

| 環境變數／設定鍵 | 作用域 | 是否暴露至瀏覽器 | 用途 |
| :--- | :--- | :---: | :--- |
| `NUXT_PUBLIC_SUPABASE_URL` | `runtimeConfig.public` | 是 | Supabase 專案 URL（`@nuxtjs/supabase` 初始化） |
| `NUXT_PUBLIC_SUPABASE_KEY` | `runtimeConfig.public` | 是 | Supabase Publishable / Anon Key（僅搭配 RLS 使用） |
| `NUXT_PUBLIC_APP_BASE_URL` | `runtimeConfig.public` | 是 | 前端網站基底網址（組合註冊驗證連結） |
| `NUXT_SUPABASE_SECRET_KEY` | Server-only `runtimeConfig`（`supabase.secretKey`） | **否** | `getServiceRoleClient()` 專用密鑰，絕不納入前端 Bundle |
| `NUXT_EMAIL_PROVIDER` / `NUXT_RESEND_API_KEY` / `NUXT_EMAIL_FROM` / `NUXT_SMTP_URL` | Server-only `runtimeConfig` | **否** | `EmailGateway` 寄信憑證與寄件者設定（`FR-003`） |
| `NUXT_GOOGLE_BOOKS_API_KEY` | Server-only `runtimeConfig` | **否** | `GoogleBooksAdapter` 伺服器端查詢配額金鑰（`FR-006`） |

> **實作修訂註記（Issue #36 / PR #44）**：原 `v1.1` 草案列出未加前綴之 `SUPABASE_SERVICE_ROLE_KEY`、`EMAIL_PROVIDER`、`RESEND_API_KEY`、`SMTP_URL`、`GOOGLE_BOOKS_API_KEY`。為支援 CI 建置 Docker Image 並於部署階段動態注入環境變數，`nuxt.config.ts` 之 `runtimeConfig` 僅保留預設值，統一改採 Nuxt 原生 `NUXT_` / `NUXT_PUBLIC_` 前綴於 Runtime 覆寫，避免 Build Time 寫死設定，同時維持原有伺服器端密鑰隔離原則；另新增 `NUXT_EMAIL_FROM` 供 `EmailGateway` 設定寄件者地址（`FR-003`），以及選用之 `NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE`（預設 `true`，僅於本地 HTTP Docker 預覽時覆寫為 `false`）。

### 5.2 雙 Supabase Client 最小權限守則（對齊架構 `v0.1.1`）

- **`User Client`（`getUserClient(event)`）**：所有公開與本人唯讀查詢一律優先使用，受 PostgreSQL RLS 強制約束，作為防止查詢條件遺漏的第二層防線。
- **`Service Role Client`（`getServiceRoleClient()`）**：因會繞過 RLS，僅允許於通過 `ServerGuards` 之後呼叫，用於：(1) 寫入 `audit_logs`、(2) 上傳／簽發 Supabase Storage 物件、(3) 執行已撤銷 `PUBLIC/anon/authenticated` 權限之跨實體原子 RPC、(4) `account` 刪帳與驗證 Token 操作及 `admin` 後台操作。

### 5.3 Storage Bucket 存取控制矩陣

| Bucket 名稱 | 適用用途 | 讀取權限 | 寫入／刪除權限 | 安全設計 |
| :--- | :--- | :--- | :--- | :--- |
| **`listing-photos`** | `listing_photo`（刊登實拍照片） | 公開唯讀（Public Read） | **僅限 `service_role`**（禁止瀏覽器直傳） | 強制經過 `POST /api/uploads/images` 與 `sharp` 實圖解碼驗證後才寫入 |
| **`dispute-evidence`** | `dispute_evidence`（爭議照片與外部對話截圖） | **私有（Private）**，僅透過 `GET /api/uploads/signed-url` 取得 300 秒簽章 URL | **僅限 `service_role`**（禁止瀏覽器直傳） | After-Sales 驗證目前身分、案件關聯與該案路徑後，委派固定桶名與 300 秒效期（`FR-018`） |

### 5.4 圖片防偽與記憶體 DoS 防護

- 為避免 H3 在檢查圖片前緩衝整份請求，`POST /api/uploads/images` 在確認登入後先檢查 `Content-Length`，並在讀取時累計實際位元組數。**整份請求本文上限為 5 MiB + 64 KiB**，額外空間供 multipart 邊界、欄位標頭與 `purpose` 使用。任一檢查超限就停止讀取並回傳 `413 IMAGE_TOO_LARGE`，不進行 multipart 解析或寫入 Storage。單張圖片仍以 5 MiB 為上限。
- **解碼前大小攔截**：於呼叫 `sharp` 前先行檢核 `byteLength ≤ 5 MB`，並設定 `limitInputPixels` 防止解壓縮炸彈（Image Bomb）。
- **UUID 路徑防穿越**：完全捨棄使用者原始檔名，避免路徑穿越（`../`）、特殊字元注入或覆蓋他人檔案。
- **格式白名單與真實解碼**：僅接受經 `sharp` 解碼確認之 `jpeg`、`png`、`webp`；SVG（含 XSS 風險）、GIF、偽造副檔名純文字檔與截斷損毀檔一律拒絕並回傳明確錯誤碼與原因。
- **兩階段上傳 IDOR 與路徑穿越防護**：業務模組接收前端送出之 `photoPaths` 時，強制經 `ImageUploadService.verifyOwnedImages()` 驗證嚴格路徑格式（防 `../`）、`actorId` 擁有權前綴、`purpose` 桶隔離與 `StorageGateway.exists()` 存在性，杜絕偽造路徑與盜用他人已上傳照片。

### 5.5 非適用標準聲明

- 醫療器材網路安全與風險標準（IEC 81001-5-1、ISO 14971）依課程 HW5 規範標註為 **`N/A`**；本模組資安設計規格已對齊 [SRS.md](../../../SRS.md) 之 `NFR-004`～`NFR-009`，實際執行期與部署環境行為須於 `#35`／`#36` 實作驗證。

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

基準安全與稽核先建立，排程於所有相依資料表與期限設定就緒後啟用。見 [架構 §4.6](../../architecture/04_module_organization.md#46-migration-相依順序)。

### 6.1 基準安全與 RPC 權限撤銷（`supabase/migrations/0001_baseline_security.sql`）

```sql
-- 1. 防止未來於 public schema 新增的 RPC 預設開放給 PUBLIC / anon / authenticated
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- 2. 管理員角色判斷輔助函式（供各表 RLS SELECT Policy 共用）
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = auth.uid()
      AND role = 'ADMIN'
      AND is_active = true
      AND deleted_at IS NULL
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- 3. 全系統特權／寫入 RPC 標準權限範本（供各業務模組 Migration 遵循）：
-- REVOKE EXECUTE ON FUNCTION public.<rpc_name>(...) FROM PUBLIC, anon, authenticated;
-- GRANT EXECUTE ON FUNCTION public.<rpc_name>(...) TO service_role;
```

### 6.2 永久不可變稽核日誌（`supabase/migrations/0002_audit_logs.sql`，對應 `NFR-006`, `NFR-009`）

```sql
CREATE TABLE public.audit_logs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  operator_id    uuid NOT NULL REFERENCES public.users(id),
  action_type    text NOT NULL CHECK (action_type IN (
                   'USER_SUSPEND',
                   'USER_RESTORE',
                   'USER_ADMIN_GRANT',
                   'LISTING_FORCE_DELIST',
                   'DISPUTE_ADJUDICATE',
                   'DEADLINE_SETTING_UPDATE',
                   'RECIPIENT_PII_VIEW'
                 )),
  target_entity  text NOT NULL CHECK (target_entity IN (
                   'USER', 'LISTING', 'ORDER', 'DISPUTE', 'SYSTEM_SETTING'
                 )),
  target_id      uuid NOT NULL,
  previous_state jsonb,
  new_state      jsonb,
  note           text
);

CREATE INDEX idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_operator_id ON public.audit_logs (operator_id);
CREATE INDEX idx_audit_logs_target ON public.audit_logs (target_entity, target_id);

-- 敏感表由後台專用 RPC 受控查詢；service_role 只需直接追加
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON public.audit_logs TO service_role;

-- 永久保留與不可竄改保護：即使使用 service_role 亦禁止 UPDATE 或 DELETE
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and immutable (NFR-006)';
END;
$$;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();
```

交易內寫入依下列共用簽章。同交易的業務 RPC 呼叫此函式，任何錯誤一併回滾。顯式收件資訊查閱同樣使用此函式。Order 在交易內完成授權重驗、個資讀取與追加後，才回傳結果。

```sql
CREATE FUNCTION public.append_audit_log(
  p_operator_id uuid, p_action_type text, p_target_entity text, p_target_id uuid,
  p_previous_state jsonb, p_new_state jsonb, p_note text
) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  INSERT INTO public.audit_logs (
    operator_id, action_type, target_entity, target_id, previous_state, new_state, note
  ) VALUES (
    p_operator_id, p_action_type, p_target_entity, p_target_id, p_previous_state, p_new_state, p_note
  );
$$;

REVOKE EXECUTE ON FUNCTION public.append_audit_log(uuid, text, text, uuid, jsonb, jsonb, text)
  FROM PUBLIC, anon, authenticated;
```

受控業務 RPC 的資料庫擁有者有執行與 INSERT 權限。`append_audit_log` 也明確授予 `service_role` 執行。稽核列表由 Shared Infra 的 `list_audit_logs_for_admin(p_actor_id uuid, p_page integer, p_page_size integer)` 提供。Admin 在 `requireAdmin` 後以 Service Role Client 呼叫；函式由受控 owner 持有、採 `SECURITY DEFINER`，以傳入 ID 重驗有效管理員，依 `created_at DESC, id DESC` 排序。`p_page` 受 PostgreSQL `integer` 上限約束，`p_page_size` 為 1～50，位移以 `bigint` 計算。Repository 應先將超界頁碼轉為欄位驗證錯誤。RPC 回傳 `jsonb` 的 `{ items, total }`，包含空頁時依然有效的總數，使用 [Admin §4.2](../admin/SDS_admin.md#42-adminservice-公開方法與回應型別) 的分頁 DTO。此讀取 RPC 明確撤銷 `PUBLIC, anon, authenticated` 執行權，僅授予 `service_role`。資料表權限維持無 UPDATE、DELETE 及 TRUNCATE，並保留不可變 Trigger。

### 6.3 逾期訂單自動結轉排程（`supabase/migrations/0011_cron_expiry.sql`，對應 `BR-003`, `BR-005`, `BR-012`）

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.process_expired_orders()
RETURNS TABLE (auto_cancelled_count integer, auto_completed_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review_hours integer;
  v_review_started_at timestamptz;
  v_listing_count integer;
  v_cancelled integer := 0;
  v_completed integer := 0;
BEGIN
  -- 1. BR-003 & BR-013：逾出貨期限自動取消並將刊登轉為 INACTIVE
  WITH expired_ship AS (
    SELECT id, listing_id
    FROM public.orders
    WHERE status = 'PENDING_SHIPMENT'
      AND ship_deadline <= NOW()
    FOR UPDATE SKIP LOCKED
  ),
  upd_orders AS (
    UPDATE public.orders o
    SET status = 'CANCELLED',
        updated_at = NOW()
    FROM expired_ship e
    WHERE o.id = e.id
    RETURNING e.listing_id
  ),
  upd_listings AS (
    UPDATE public.listings l
    SET status = 'INACTIVE',
        updated_at = NOW()
    FROM upd_orders u
    WHERE l.id = u.listing_id AND l.status = 'LOCKED'
    RETURNING l.id
  )
  SELECT (SELECT count(*) FROM upd_orders), (SELECT count(*) FROM upd_listings)
    INTO v_cancelled, v_listing_count;
  IF v_cancelled <> v_listing_count THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  -- 2. BR-005 & BR-012：逾確認期限且未進入爭議之訂單自動完成，並讀取現行評價期限
  SELECT review_deadline_hours INTO v_review_hours
  FROM public.system_settings
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_review_started_at := clock_timestamp();

  WITH expired_confirm AS (
    SELECT id, listing_id
    FROM public.orders
    WHERE status = 'PENDING_CONFIRMATION'
      AND confirm_deadline <= NOW()
    FOR UPDATE SKIP LOCKED
  ),
  upd_done_orders AS (
    UPDATE public.orders o
    SET status = 'COMPLETED',
        review_deadline = v_review_started_at + make_interval(hours => v_review_hours),
        updated_at = v_review_started_at
    FROM expired_confirm e
    WHERE o.id = e.id
    RETURNING e.listing_id
  ),
  upd_sold_listings AS (
    UPDATE public.listings l
    SET status = 'SOLD',
        updated_at = v_review_started_at
    FROM upd_done_orders u
    WHERE l.id = u.listing_id AND l.status = 'LOCKED'
    RETURNING l.id
  )
  SELECT (SELECT count(*) FROM upd_done_orders), (SELECT count(*) FROM upd_sold_listings)
    INTO v_completed, v_listing_count;
  IF v_completed <> v_listing_count THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  RETURN QUERY SELECT v_cancelled, v_completed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_expired_orders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_expired_orders() TO service_role;

-- 每 30 秒執行一次，確保所有到期訂單於 60 秒內完成狀態收斂
SELECT cron.schedule(
  'process-expired-orders',
  '30 seconds',
  $$SELECT public.process_expired_orders();$$
);
```

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面／SQL | 驗證方式與測試編號 |
| :--- | :--- | :--- |
| **`NFR-001`** | `app/layouts/default.vue`, `app/layouts/admin.vue`, `shared/utils/date.ts` (`formatTaipeiDateTime`) | 專題展示手機與電腦 RWD 檢視＋`UT-INF-09` |
| **`NFR-004`** | `NuxtSupabaseClientProvider`, `ServerGuards.resolveAuthContext`（GoTrue bcrypt cost = 10） | `UT-INF-11`＋抽查 `auth.users.encrypted_password` 前綴 |
| **`NFR-005`** | `ServerGuards`（`requireAuth`, `requireVerifiedUser`, `requireAdmin`）、`ImageUploadService.verifyOwnedImages`、`0001_baseline_security.sql`（`is_admin()`, `REVOKE EXECUTE`） | `UT-INF-11`～`UT-INF-13`, `UT-INF-15`～`UT-INF-16`＋前端直呼 RPC 被拒整合測試 |
| **`NFR-006`** | `SupabaseAuditLogService`, `0002_audit_logs.sql`（`audit_logs` + `trg_audit_logs_immutable` + 受控後台讀取 RPC） | `UT-INF-14`＋資料庫 `UPDATE`/`DELETE` 遭 Trigger 拒絕測試 |
| **`NFR-007`** | `POST /api/uploads/images`, `ImageUploadService`（含 `verifyOwnedImages` 支援 `FR-008` 刊登照片查驗）, `SharpImageValidator`, `SupabaseStorageAdapter` | `UT-INF-01`～`UT-INF-06`, `UT-INF-15`～`UT-INF-16` |
| **`NFR-010`** | `nuxt.config.ts`, `InfraContainer`, `AppError`, `toHttpError`, `shared/` 契約 | 專案建置檢查＋`UT-INF-14` |
| **`BR-003`** | `DeadlineClock.isBeforeDeadline`, `0011_cron_expiry.sql`（逾出貨自動取消與刊登轉 `INACTIVE`） | `UT-INF-07`～`UT-INF-08`＋`process_expired_orders()` 整合測試 |
| **`BR-005`** | `DeadlineClock.isBeforeDeadline`, `0011_cron_expiry.sql`（逾確認自動完成與寫入 `review_deadline`） | `UT-INF-07`～`UT-INF-08`＋`process_expired_orders()` 整合測試 |
| **`FR-003`** | `EmailGateway`, `ResendEmailAdapter`, `NodemailerEmailAdapter`, `requireVerifiedUser` | `UT-INF-12`＋Fake `EmailGateway` 單元測試 |
| **`FR-006`** | `ExternalBookClient`, `GoogleBooksAdapter`, `OpenLibraryAdapter`, `FallbackBookClient` | `UT-INF-10` |

---

## 8. 單元測試規劃（Unit Test Plan）

所有測試置於 `tests/unit/shared-infra/`，透過 Vitest（`pnpm test`）搭配 Fake/Stub 執行，無須連線真實 Supabase 或外部網路（可直接銜接 HW5 Part B）：

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| **`UT-INF-01`** | `SharpImageValidator` | 傳入合法之 JPEG、PNG、WebP 影像 Buffer（均 < 5 MB） | 回傳 `ValidatedImage`，`format`、`mimeType` 與 `sizeBytes` 正確 |
| **`UT-INF-02`** | `SharpImageValidator` | 傳入超過 5 MB（`5 * 1024 * 1024 + 1` bytes）之 Buffer | 未呼叫 `sharp` 即拋出 `AppError(413, 'IMAGE_TOO_LARGE')` |
| **`UT-INF-03`** | `SharpImageValidator` | 傳入空檔案（0 bytes） | 拋出 `AppError(400, 'VALIDATION_ERROR')` |
| **`UT-INF-04`** | `SharpImageValidator` | 傳入偽造為 `photo.jpg` 之純文字檔或 SVG／GIF 檔案 | 拋出 `AppError(422, 'IMAGE_UNSUPPORTED_FORMAT')` 或 `IMAGE_CORRUPTED` |
| **`UT-INF-05`** | `SharpImageValidator` | 傳入標頭為 JPEG 但後半部遭截斷損毀之影像 Buffer | `stats()` 解碼失敗，拋出 `AppError(422, 'IMAGE_CORRUPTED')` |
| **`UT-INF-06`** | `ImageUploadService` | 分別以 `purpose = 'listing_photo'` 與 `'dispute_evidence'` 上傳合法圖檔（注入 Fake `StorageGateway`） | 前者寫入 `listing-photos` 並回傳 `publicUrl`；後者寫入 `dispute-evidence` 且 `publicUrl === null`，路徑均採 UUID 格式 |
| **`UT-INF-07`** | `SystemDeadlineClock` | 呼叫 `isBeforeDeadline(now, deadline)`，測試 `now < deadline`（早 1 毫秒） | 回傳 `true`（允許操作） |
| **`UT-INF-08`** | `SystemDeadlineClock` | 呼叫 `isBeforeDeadline(now, deadline)`，測試 `now === deadline`（剛好滿期限）與 `now > deadline` | 兩者皆回傳 `false`（滿期限即拒絕，符合 `BR-003`～`BR-005`） |
| **`UT-INF-09`** | `SystemDeadlineClock` | 呼叫 `formatTaipei(new Date('2026-12-07T16:00:00Z'))` | 正確輸出 `Asia/Taipei` 翌日 `2026/12/08 00:00:00` 格式 |
| **`UT-INF-10`** | `FallbackBookClient` | Primary（Google Books Stub）逾時或回傳 `null`，Fallback（Open Library Stub）命中書目 | 自動降級並回傳 `source: 'OPEN_LIBRARY'` 之正規化書目；兩者皆查無時回傳 `null` |
| **`UT-INF-11`** | `ServerGuards` | 未攜帶有效 Session 呼叫 `requireAuth`；以及已停用帳號（`isActive: false`）呼叫 `requireAuth` | 分別拋出 `AppError(401, 'UNAUTHORIZED')` 與 `AppError(403, 'ACCOUNT_SUSPENDED')` |
| **`UT-INF-12`** | `ServerGuards` | 未驗證 Email 帳號（`isEmailVerified: false`）呼叫 `requireVerifiedUser` | 拋出 `AppError(403, 'EMAIL_NOT_VERIFIED')` |
| **`UT-INF-13`** | `ServerGuards` | 一般會員（`role: 'MEMBER'`）呼叫 `requireAdmin` | 拋出 `AppError(403, 'FORBIDDEN')` |
| **`UT-INF-14`** | `toHttpError` & `SupabaseAuditLogService` | 傳入未知原生 `Error` 測試錯誤遮蔽；呼叫 `AuditLogService.record()` 驗證透過 `service_role` 寫入必要 6 欄位 | `toHttpError` 回傳 `500 INTERNAL_ERROR` 且不洩漏內部堆疊；`record()` 寫入完整稽核欄位 |
| **`UT-INF-15`** | `ImageUploadService` | 呼叫 `verifyOwnedImages`：傳入屬於 `actorId` 且存在的 1～5 筆 `listing_photo` 路徑；以及空陣列、重複路徑或含 `../` 路徑穿越 | 合法路徑回傳對應 `VerifiedImageRef[]` 與權威 `publicUrl`；空陣列、重複或非法路徑格式拋出 `AppError(400, 'VALIDATION_ERROR')` |
| **`UT-INF-16`** | `ImageUploadService` | 呼叫 `verifyOwnedImages`：傳入他人 `actorId` 路徑、跨 `purpose` 路徑（如 `dispute_evidence/...`），或 `StorageGateway.exists()` 回傳 `false` 的不存在路徑 | 他人路徑或跨用途拋出 `AppError(403, 'FORBIDDEN')`；物件不存在拋出 `AppError(422, 'IMAGE_NOT_FOUND')` |
