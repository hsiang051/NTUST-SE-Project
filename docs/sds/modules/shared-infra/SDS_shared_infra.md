# SDS-MOD-07：跨模組共用基礎設施模組（Shared Infrastructure Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-07` |
| 文件版本 | `v1.0` |
| 所屬模組 | 跨模組共用基礎設施模組（`shared-infra`） |
| 制定日期 | 2026-12-07 |
| 文件狀態 | **初版完成（待審查）** |
| 負責組員 | `Achang0611` |
| 對應程式碼目錄 | `app/layouts/`, `app/components/common/`, `app/middleware/`, `server/middleware/`, `server/utils/`, `server/modules/shared-infra/`, `shared/`, `supabase/`, `tests/unit/shared-infra/` |
| 同資料夾圖檔清單 | [shared_infra_class_diagram.mmd](./shared_infra_class_diagram.mmd)、[image_upload_sequence.mmd](./image_upload_sequence.mmd)、[cron_expiry_sequence.mmd](./cron_expiry_sequence.mmd) |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md)（v0.1.1） ｜ [設計決策](../../architecture/03_design_decisions.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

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

為避免 3 人團隊於細部 SDS 與 Migration 設計階段對同一資料表重複定義或產生欄位衝突，本模組明確鎖定全系統資料表擁有權：

| 負責模組 | 擁有之資料表／資料庫資產 | 跨模組存取規範 |
| :--- | :--- | :--- |
| **`shared-infra`** | `public.audit_logs`、基準安全 Migration（`ALTER DEFAULT PRIVILEGES`、`public.is_admin()`）、`pg_cron` 排程與 `public.process_expired_orders()` | 業務模組透過 `AuditLogService` 寫入稽核，不得直接對 `audit_logs` 執行 `UPDATE`/`DELETE` |
| **`account`** | `public.users`、`public.email_verification_tokens`、`auth.users` `BEFORE UPDATE` Trigger | `shared-infra` 守衛唯讀查詢 `public.users` 之 `role`, `is_email_verified`, `is_active` |
| **`listing`** | `public.books`、`public.listings`、`public.listing_photos` | `browse` 僅透過 `User Client` + RLS 唯讀查詢；`order` 經原子 RPC 更新刊登狀態 |
| **`browse`** | （無獨立寫入表，可對 `books`/`listings` 提出檢索索引需求） | 純唯讀模組 |
| **`order`** | `public.orders`、`public.shipments` | `pg_cron` 與 `after-sales` 透過受控原子 RPC 更新狀態 |
| **`after-sales`** | `public.disputes`、`public.reviews` | 圖片證據上傳委派 `shared-infra` 之 `ImageUploadService` |
| **`admin`** | `public.system_settings`（出貨／確認／評價三種期限設定） | `order` 與 `pg_cron` 讀取有效期限設定，僅 `admin` 可調整 |

---

## 2. 元件設計說明（Component Design Description）

### 2.1 內部元件職責與依賴表

| 元件／介面名稱 | 檔案路徑 | 職責說明 | 依賴介面／SOUP |
| :--- | :--- | :--- | :--- |
| **`SupabaseClientProvider` / `NuxtSupabaseClientProvider`** | `server/modules/shared-infra/supabase.client.ts` | 明確區分 `getUserClient(event)`（`serverSupabaseClient`，帶使用者 JWT 受 RLS 約束）與 `getServiceRoleClient()`（`serverSupabaseServiceRole`，僅限受控 RPC 與系統特權操作） | `@nuxtjs/supabase`, `@supabase/supabase-js` |
| **`ServerGuards`** | `server/utils/guards.ts` | 提供 `resolveAuthContext`、`requireAuth`（含停用帳號檢查）、`requireVerifiedUser` 與 `requireAdmin`，統一回傳強型別 `AuthContext` 或拋出標準 `AppError` | `SupabaseClientProvider`, `AppError` |
| **`AppError` / `toHttpError`** | `shared/constants/error-codes.ts`, `server/utils/http-error.ts` | 定義跨模組領域錯誤類別與統一 HTTP 錯誤轉換器（屏蔽資料庫堆疊與內部例外，附加 `requestId`） | Nitro `createError`, Zod |
| **`ImageValidator` / `SharpImageValidator`** | `server/modules/shared-infra/image-validator.adapter.ts` | 先驗證檔案位元組 `≤ 5 MB`，再透過 `sharp` 實際解碼影像並比對真實格式白名單（`jpeg`/`png`/`webp`），阻擋偽造副檔名或損毀檔 | `sharp` |
| **`StorageGateway` / `SupabaseStorageAdapter`** | `server/modules/shared-infra/storage.adapter.ts` | 封裝 Supabase Storage 上傳、刪除與私有桶短效簽章 URL（300 秒）簽發 | `SupabaseClientProvider` |
| **`ImageUploadService`** | `server/modules/shared-infra/image-upload.service.ts` | 組合 `ImageValidator` 與 `StorageGateway`，依用途（`listing_photo` / `dispute_evidence`）分流至公開或私有 Bucket 並生成 UUID 物件路徑 | `ImageValidator`, `StorageGateway`, `AppError` |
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
        +resolveAuthContext(event) AuthContext
        +requireAuth(event) AuthContext
        +requireVerifiedUser(event) AuthContext
        +requireAdmin(event) AuthContext
    }

    class AppError {
        +ErrorCode code
        +Integer httpStatus
        +String message
        +Object details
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
        +uploadObject(bucket, path, buffer, contentType) StorageUploadResult
        +createSignedUrl(bucket, path, expiresInSec) SignedUrlResult
        +deleteObject(bucket, path) void
    }

    class SupabaseStorageAdapter {
        -SupabaseClientProvider clientProvider
        +uploadObject(bucket, path, buffer, contentType) StorageUploadResult
        +createSignedUrl(bucket, path, expiresInSec) SignedUrlResult
        +deleteObject(bucket, path) void
    }

    class ImageUploadService {
        -ImageValidator validator
        -StorageGateway storage
        +uploadImage(actorId, purpose, file) UploadedImageDto
        +getEvidenceSignedUrl(actor, path, disputeId) SignedUrlResult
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
        +lookupByIsbn(isbn) ExternalBookMetadata
    }

    class GoogleBooksAdapter {
        -String apiKey
        -Integer timeoutMs
        +lookupByIsbn(isbn) ExternalBookMetadata
    }

    class OpenLibraryAdapter {
        -Integer timeoutMs
        +lookupByIsbn(isbn) ExternalBookMetadata
    }

    class FallbackBookClient {
        -ExternalBookClient primary
        -ExternalBookClient fallback
        +lookupByIsbn(isbn) ExternalBookMetadata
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

    ImageValidator <|.. SharpImageValidator
    StorageGateway <|.. SupabaseStorageAdapter
    SupabaseStorageAdapter --> SupabaseClientProvider
    ImageUploadService --> ImageValidator
    ImageUploadService --> StorageGateway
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
4. **路徑正規化與分桶**：忽略原始檔名，由伺服器產生 `<purpose>/<actorId>/<crypto.randomUUID()>.<ext>` 路徑；`listing_photo` 寫入公開讀桶 `listing-photos`，`dispute_evidence` 寫入私有桶 `dispute-evidence`。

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
    API->>Clock: isBeforeDeadline(nowUtc, order.stageDeadline)
    alt nowUtc >= stageDeadline（剛好滿期限或逾期）
        Clock-->>API: false
        API-->>User: 422 DEADLINE_EXPIRED（即時拒絕逾期操作）
    else nowUtc < stageDeadline
        Clock-->>API: true
        API-->>User: 允許進入領域狀態機執行操作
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
- **嚴格半開區間**：`DeadlineClock.isBeforeDeadline(now, deadline)` 以 `now.getTime() < deadline.getTime()` 判定；凡 `now >= deadline`（剛好滿 72h／336h 或設定值）即時拒絕操作，與資料庫 `deadline <= NOW()` 條件精確互補，零重疊亦零漏洞。
- **無鎖死批次更新**：`public.process_expired_orders()` 使用 `FOR UPDATE SKIP LOCKED`，避免與同時進行的買賣家 API 交易互相死鎖；即使單筆訂單正被鎖定，30 秒後的下一次排程亦能於 60 秒 SLA 內完成收斂。

---

### 3.3 外部 ISBN 書目查詢、正規化與降級演算法（`FR-006`）

1. **輸入正規化**：移除連字號與空白（`isbn.replace(/[-\s]/g, '').toUpperCase()`），依 ISBN-10（含末碼 `X`）或 ISBN-13 校驗碼公式檢核；格式不合法直接拋出 `400 VALIDATION_ERROR`，不消耗外部 API 配額。
2. **主供應商查詢（Google Books API）**：`GoogleBooksAdapter` 呼叫 `volumes?q=isbn:<normalized>`，設定 `timeout = 4000ms`；若成功取得 `volumeInfo` 且至少含書名，正規化欄位（`title`、`author`、`publisher` 各 trim 並截斷至 ≤ 200 字對齊 SRS 6.1）後回傳 `ExternalBookMetadata`（`source: 'GOOGLE_BOOKS'`）。
3. **自動降級（Open Library API）**：若 Google Books 回傳空結果、HTTP 429／5xx 或逾時，`FallbackBookClient` 自動改呼叫 `OpenLibraryAdapter`（`timeout = 4000ms`），成功則回傳 `source: 'OPEN_LIBRARY'`。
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
| **`POST`** | `/api/uploads/images` | `listing_photo`：`requireVerifiedUser`<br>`dispute_evidence`：`requireAuth` | `multipart/form-data`：<br>- `file`: 單一圖片檔（≤ 5 MB，JPEG/PNG/WebP）<br>- `purpose`: `'listing_photo' \| 'dispute_evidence'` | **`201 Created`**：`UploadedImageDto`<br>**錯誤**：`400`, `401`, `403`, `413`, `422`, `500` | `NFR-007`, `FR-008`, `FR-017`, `FR-018` |
| **`GET`** | `/api/uploads/signed-url` | `requireAuth`（並檢核為關聯訂單之買家／賣家或 `ADMIN`） | Query Params：<br>- `path`: Storage 物件路徑<br>- `disputeId`: 關聯爭議 UUID | **`200 OK`**：`{ signedUrl: string, expiresAt: string }`<br>**錯誤**：`400`, `401`, `403`, `404` | `FR-018`, `NFR-005` |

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

> 若 `purpose === 'dispute_evidence'`，圖片存於私有桶 `dispute-evidence`，回應中 `publicUrl` 為 `null`，前端須透過 `GET /api/uploads/signed-url` 取得 300 秒效期簽章網址。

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
  /** 帶入當前請求使用者 JWT，受 PostgreSQL RLS 約束（一般讀取優先使用） */
  getUserClient(event: H3Event): Promise<SupabaseClient>
  /** 使用 service_role Key，繞過 RLS（僅限通過 Nitro Guard 之原子 RPC 與系統特權操作） */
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

export interface ImageValidator {
  validateAndDecode(buffer: Buffer, declaredMime?: string): Promise<ValidatedImage>
}

// server/modules/shared-infra/storage.adapter.ts
export type StorageBucket = 'listing-photos' | 'dispute-evidence'

export interface StorageGateway {
  uploadObject(params: {
    bucket: StorageBucket
    path: string
    buffer: Buffer
    contentType: string
  }): Promise<{ path: string; publicUrl: string | null }>
  createSignedUrl(bucket: StorageBucket, path: string, expiresInSec: number): Promise<{
    signedUrl: string
    expiresAt: string
  }>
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
  /** 依 ISBN 查詢書目；查無資料或外部服務失敗時回傳 null，由呼叫端提示手動填寫 */
  lookupByIsbn(isbn: string): Promise<ExternalBookMetadata | null>
}

// server/modules/shared-infra/audit-log.service.ts
export type AuditActionType =
  | 'USER_SUSPEND'
  | 'USER_RESTORE'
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
| `ACCOUNT_SUSPENDED` | `403` | 帳號已被管理員停用（`isActive === false`），禁止執行操作 | `shared-infra`, `account`, `listing`, `order` |
| `EMAIL_NOT_VERIFIED` | `403` | 尚未完成註冊 Email 驗證，禁止建立刊登、上架或下單（`FR-003`） | `shared-infra`, `listing`, `order` |
| `VALIDATION_ERROR` | `400` | Zod Schema 檢核失敗（欄位缺失、字數／價格／期限範圍不符） | 全模組 |
| `NOT_FOUND` | `404` | 指定之書目、刊登、訂單、爭議或使用者不存在 | 全模組 |
| `CONFLICT` | `409` | Email 重複註冊、重複評價、有未結訂單／爭議不可刪帳 | `account`, `after-sales` |
| `LISTING_ALREADY_ORDERED` | `409` | 並發下單競爭失敗，回應「此刊登已被下單，無法購買」（`FR-012`, `NFR-003`） | `order` |
| `INVALID_STATE_TRANSITION` | `409` | 違反訂單 6 狀態機或刊登狀態轉移規則（`NFR-002`） | `order`, `listing`, `after-sales` |
| `DEADLINE_EXPIRED` | `422` | 系統收到請求時間 `now >= deadline`（出貨／確認／爭議／評價已滿期限） | `order`, `after-sales` |
| `IMAGE_TOO_LARGE` | `413` | 上傳圖片超過單張 5 MB 上限（`NFR-007`） | `shared-infra` |
| `IMAGE_UNSUPPORTED_FORMAT` | `422` | `sharp` 解碼後真實格式非 JPEG / PNG / WebP（`NFR-007`） | `shared-infra` |
| `IMAGE_CORRUPTED` | `422` | 檔案無法正常解讀為有效圖片或影像資料損毀（`NFR-007`） | `shared-infra` |
| `EXTERNAL_SERVICE_UNAVAILABLE` | `503` | 寄信服務暫時失敗等外部非預期錯誤 | `shared-infra` |
| `INTERNAL_ERROR` | `500` | 未預期系統例外（僅記伺服器 Log，對外回傳通用訊息） | 全模組 |

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: Commit 3 補齊環境變數隔離、雙 Client 規則、Storage Bucket 權限與圖片防偽防護 -->

`TBD`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: Commit 3 補齊 0001_baseline_security.sql、0002_audit_logs.sql、0003_cron_expiry.sql -->

`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

<!-- TODO: Commit 3 補齊完整追溯矩陣 -->

`TBD`

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: Commit 3 補齊 UT-INF-01 ~ UT-INF-14 測試案例 -->

`TBD`
