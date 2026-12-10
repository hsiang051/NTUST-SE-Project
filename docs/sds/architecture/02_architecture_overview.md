# 2. Software Architecture Overview（系統架構總覽）

> 上一節：[1. Introduction](./01_introduction.md) ｜ 返回總覽：[SDS README](../README.md) ｜ 下一節：[3. Design Decisions and Rationale](./03_design_decisions.md)

---

## 2.1 架構風格與執行環境（Architecture Style & Operating Environment）

本系統採用 **Modular Monolith（模組化單體架構）＋ Nuxt 4 全端 BFF ＋ Supabase BaaS**。所有前端頁面、Nitro 伺服器 API 與 7 大業務／共用模組共存於同一份 TypeScript 專案中，可重用 `shared/` 的型別、Zod 驗證規則與純函式。資料持久化、密碼雜湊認證、物件儲存與到期排程由 Supabase 託管服務支撐。

| 層級／元件 | 運行環境與技術棧 | 說明與需求對應 |
| :--- | :--- | :--- |
| **Client（使用者端）** | 現代桌面與行動裝置瀏覽器（Vue 3 + `@nuxt/ui` v4 + Tailwind CSS + Pinia） | 響應式介面（`NFR-001`），支援手機與電腦主要操作流程。 |
| **Application Server（BFF）** | Node.js LTS + Nuxt 4（Nitro Server Engine，TypeScript） | 提供 SSR 渲染與 `/api/*` REST API，負責輸入驗證、權限守衛、業務規則編排與敏感資料遮罩（`NFR-010`）。 |
| **Database（關聯式資料庫）** | Supabase Managed PostgreSQL 15+ | 保存核心實體、RLS 縱深防禦規則與跨表原子 RPC Transactions（`NFR-002`、`NFR-003`）。 |
| **Authentication（身份認證）** | Supabase Auth（GoTrue） | 提供密碼 bcrypt（cost factor = 10）雜湊與 JWT Session（`NFR-004`）；搭配應用層驗證狀態實作 `FR-003`。 |
| **Object Storage（圖片儲存）** | Supabase Storage | 儲存刊登實拍照片與爭議證據圖片，經伺服器端 `sharp` 實際解碼驗證後方可寫入（`NFR-007`）。 |
| **Scheduler（排程引擎）** | Supabase PostgreSQL `pg_cron` 擴充 | 每 30 秒執行原子資料庫函式，目標為到期後 60 秒內完成自動取消或自動確認（`BR-003`、`BR-005`）。 |
| **時區與時間基準** | 資料庫一律儲存 UTC `timestamptz`；前端顯示與業務說明統一為 `Asia/Taipei` | 期限依經過小時計算（預設 72h / 72h / 336h），所有截止判定均以伺服器收到請求之當下時間為準（`BR-003`～`BR-005`、`BR-012`）。 |

---

## 2.2 系統部署拓樸與信任邊界（Deployment & Trust Boundaries）

原始圖檔（Diagrams as Code）：[system_context_architecture.mmd](./system_context_architecture.mmd)

```mermaid
flowchart TB
    subgraph ClientZone["信任邊界 1：使用者端（Public Client）"]
        Browser["桌面與行動裝置瀏覽器 (RWD / NFR-001)"]
        NuxtApp["Nuxt 4 前端應用 (Vue 3 / @nuxt/ui v4 / Pinia)"]
        Browser --> NuxtApp
    end

    subgraph ServerZone["信任邊界 2：Nuxt 4 Nitro BFF（Trusted Server）"]
        NitroAPI["Nitro API 路由層 (server/api/*)"]
        GuardMW["認證／已驗證／RBAC 守衛與 Zod 檢核"]
        DomainMods["領域與應用模組層 (account / listing / browse / order / after-sales / admin)"]
        SharedInfra["共用基礎設施層 (shared-infra: ImageValidator / EmailGateway / ExternalBookClient / AuditLog)"]
        NitroAPI --> GuardMW --> DomainMods --> SharedInfra
    end

    subgraph SupabaseZone["信任邊界 3：Supabase 託管後端平台（Managed BaaS）"]
        PG["PostgreSQL 15+ (業務資料表 / RLS 縱深防禦 / Atomic RPC)"]
        PgCron["pg_cron 排程器 (每 30 秒到期自動取消與自動完成)"]
        SupaAuth["Supabase Auth (GoTrue / bcrypt cost=10 / JWT Session)"]
        SupaStorage["Supabase Storage (刊登實拍與爭議證據 Buckets)"]
        PgCron -->|"原子結轉到期訂單"| PG
    end

    subgraph ExternalZone["信任邊界 4：外部第三方服務（External Services）"]
        BookAPI["外部書目 API (Google Books API / Open Library API)"]
        MailProvider["交易型寄信服務 (Resend / Nodemailer SMTP)"]
    end

    NuxtApp -->|"HTTPS REST JSON / Multipart"| NitroAPI
    SharedInfra -->|"supabase-js / PostgreSQL RPC"| PG
    SharedInfra -->|"驗證與工作階段管理"| SupaAuth
    SharedInfra -->|"sharp 解碼驗證後上傳"| SupaStorage
    SharedInfra -->|"ISBN 書目查詢 (FR-006)"| BookAPI
    SharedInfra -->|"註冊 Email 驗證信 (FR-003)"| MailProvider
```

### 信任邊界責任劃分

| 信任邊界 | 邊界跨越對象 | 強制執行之安全與完整性檢核 |
| :--- | :--- | :--- |
| **邊界 1 → 邊界 2** | 瀏覽器 → Nuxt Nitro BFF | 全數請求視為不可信輸入：執行 Zod Schema 驗證、Session Cookie／JWT 驗證、`is_email_verified` 與 `is_active` 狀態檢核、管理員 RBAC 驗證、圖片檔案大小與 `sharp` 實際解碼驗證。 |
| **邊界 2 → 邊界 3** | Nitro BFF → Supabase | 區分 `User Client`（`serverSupabaseClient`，帶使用者 JWT 並受 PostgreSQL RLS 約束）與 `Service Role Client`（`serverSupabaseServiceRole`，繞過 RLS，僅限經 Nitro Guard 授權之原子寫入 RPC 與系統特權操作）；同時於資料庫層以 RLS 禁寫、敏感表禁讀與 RPC `REVOKE EXECUTE` 封鎖前端直連繞過。 |
| **邊界 2 → 邊界 4** | Nitro BFF → 外部書目／寄信 API | API Key 與 SMTP 憑證僅存於伺服器環境變數，絕不暴露至瀏覽器；外部書目查詢實作逾時與查無資料降級提示（「查無資料，請手動填寫」）。 |

### Supabase Client 權限分層與防前端繞過規範

為避免各模組混用金鑰導致 RLS 失效或前端繞過 Nitro 直接操作資料庫，系統嚴格定義三類存取角色之權限邊界：

| 存取角色／Client | 允許使用範圍 | 是否受 RLS 約束 | 安全防護機制 |
| :--- | :--- | :---: | :--- |
| **Browser Client**（`anon` / `authenticated` JWT） | 僅用於 `@nuxtjs/supabase` 維護登入 Session 狀態；**禁止**直接寫入業務資料表或呼叫寫入／特權 RPC | 是 | 全業務表啟用 RLS 且不授予任何寫入 Policy；敏感表與欄位（`audit_logs`、`email_verification_tokens`、買家收件個資）禁止前端直讀；寫入／特權 RPC 全面 `REVOKE EXECUTE` |
| **Nitro `User Client`**（`serverSupabaseClient(event)`） | 一般公開與本人低風險讀取（`browse` 搜尋、本人檔案、本人刊登與訂單非敏感欄位） | **是** | 帶入當前使用者 JWT，使 PostgreSQL RLS 實質作為後端一般讀取的第二層防護（防止漏寫查詢條件時越權讀取） |
| **Nitro `Service Role Client`**（`serverSupabaseServiceRole(event)`） | **僅限**跨實體原子寫入 RPC（下單鎖定、訂單狀態機轉移、爭議裁決）與系統特權作業（驗證 Token 管理、稽核追加與經角色重驗的後台查詢、刪帳 `auth.admin.deleteUser`） | **否（繞過 RLS）** | 強制於呼叫前通過 Nitro Guard（`requireAuth` / `requireVerifiedUser` / `requireAdmin`），並將已驗證之 `actorId` 傳入領域 Policy 與 RPC 內部執行擁有權及前置狀態檢核 |

**PostgreSQL 層防繞過強制原則**：
1. **資料表層**：所有業務表一律 `ENABLE ROW LEVEL SECURITY`，對 `anon` / `authenticated` 不開任何 `INSERT / UPDATE / DELETE` Policy；高敏感資料表（`audit_logs`、`email_verification_tokens`）與買家收件個資禁止 `anon` / `authenticated` 直接 `SELECT`。
2. **RPC 函式層**：因 PostgreSQL 預設將新建 Function 的 `EXECUTE` 權限授予 `PUBLIC`（含 `anon` 與 `authenticated`），所有核心寫入與特權 RPC Migration 均須明確執行：
   ```sql
   REVOKE EXECUTE ON FUNCTION public.<rpc_name>(...) FROM PUBLIC, anon, authenticated;
   GRANT EXECUTE ON FUNCTION public.<rpc_name>(...) TO service_role;
   ```
   並於基準 Migration 設定 `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;` 防止日後新增 RPC 遺漏撤權。

---

## 2.3 軟體邏輯分層與 7 大模組職責總覽

原始圖檔（Diagrams as Code）：[layered_package_diagram.mmd](./layered_package_diagram.mmd)

```mermaid
flowchart TB
    subgraph L1["Presentation Layer（app/）"]
        Pages["Pages & Layouts (@nuxt/ui v4 RWD)"]
        Components["Module UI Components"]
        Composables["Composables & Pinia Stores"]
        Pages --> Components --> Composables
    end

    subgraph L2["API & Transport Layer（server/api/ & middleware/）"]
        Routes["Nitro Route Handlers (HTTP DTO)"]
        Guards["Auth / Verified / RBAC Guards & Error Mapper"]
        Routes --> Guards
    end

    subgraph L3["Domain & Application Layer（server/modules/）"]
        M_Account["account (Service / Policy / Repo)"]
        M_Listing["listing (Service / Policy / Repo)"]
        M_Browse["browse (Service / Repo)"]
        M_Order["order (Service / StateMachine / Repo)"]
        M_AfterSales["after-sales (Service / Policy / Repo)"]
        M_Admin["admin (Service / Policy / Repo)"]
    end

    subgraph L4["Shared Infrastructure & Adapters（server/modules/shared-infra/）"]
        Infra_DB["SupabaseClient & PostgreSQL RPC Adapter"]
        Infra_Img["ImageValidator (sharp) & Storage Adapter"]
        Infra_Mail["EmailGateway (Resend / Nodemailer)"]
        Infra_Book["ExternalBookClient (Google Books / Open Library)"]
        Infra_Audit["AuditLogService (永久稽核寫入)"]
        Infra_Clock["DeadlineClock & pg_cron Jobs"]
    end

    subgraph SharedKernel["Shared Contracts（shared/）"]
        Types["Domain Types & Enums (shared/types)"]
        Schemas["Zod Schemas (shared/schemas)"]
        Isbn["ISBN 正規化 (shared/utils/isbn.ts)"]
        Constants["Categories / Error Codes / Constants"]
    end

    Composables -->|"HTTP $fetch / useFetch"| Routes
    Guards --> M_Account
    Guards --> M_Listing
    Guards --> M_Browse
    Guards --> M_Order
    Guards --> M_AfterSales
    Guards --> M_Admin

    M_Order -.->|"公開 Service 介面"| M_Listing
    M_AfterSales -.->|"公開 Service 介面"| M_Order
    M_Admin -.->|"公開 Service 介面"| M_Account
    M_Admin -.->|"公開 Service 介面"| M_Listing
    M_Admin -.->|"公開 Service 介面"| M_Order
    M_Admin -.->|"公開 Service 介面"| M_AfterSales

    M_Account --> Infra_DB
    M_Account --> Infra_Mail
    M_Account --> Infra_Clock
    M_Listing --> Infra_DB
    M_Listing --> Infra_Img
    M_Listing --> Infra_Book
    M_Browse --> Infra_DB
    Schemas -->|"Listing ISBN 欄位"| Isbn
    M_Browse -->|"完整 ISBN 查詢"| Isbn
    M_Order --> Infra_DB
    M_Order --> Infra_Clock
    M_Order --> Infra_Audit
    M_AfterSales --> Infra_DB
    M_AfterSales --> Infra_Img
    M_AfterSales --> Infra_Clock
    M_Admin --> Infra_DB
    M_Admin --> Infra_Audit

    L1 -.-> SharedKernel
    L2 -.-> SharedKernel
    L3 -.-> SharedKernel
    L4 -.-> SharedKernel
```

### 7 大模組職責與文件索引

| 模組 | 職責摘要 | 核心領域實體（對齊 UML v1.2） | 模組 SDS |
| :--- | :--- | :--- | :--- |
| **`account`** | 註冊、登入、註冊 Email 驗證、個人檔案維護（暱稱與密碼，Email 唯讀）、申請刪帳與既有評價去識別署名 | `User` | [SDS_account.md](../modules/account/SDS_account.md) |
| **`listing`** | ISBN 外部書目查詢、手動建檔與 ISBN 去重、刊登 CRUD、1～5 張實拍聲明檢核、下架與取消後手動重新上架 | `Book`, `Listing` | [SDS_listing.md](../modules/listing/SDS_listing.md) |
| **`browse`** | 書名／作者／ISBN 不分大小寫模糊搜尋、12 分類與價格區間交集篩選、書籍頁與在售刊登清單 | `Book`, `Listing`, `User`（公開欄位） | [SDS_browse.md](../modules/browse/SDS_browse.md) |
| **`order`** | 下單並原子鎖定刊登、凍結成交價與 7 項書目／書況快照、模擬物流出貨與取貨、確認收貨、主動與逾期取消、收件個資動態遮罩 | `Order`, `Shipment`, `Listing` | [SDS_order.md](../modules/order/SDS_order.md) |
| **`after-sales`** | 待確認收貨提出「書況不符」爭議、雙方照片與外部對話截圖舉證、管理員二元裁決串接、案件證據授權與簽章編排、訂單完成後雙向互評（平均值由 PostgreSQL 持久化） | `Dispute`, `Review`, `Order` | [SDS_after_sales.md](../modules/after-sales/SDS_after_sales.md) |
| **`admin`** | 使用者停用／恢復、違規刊登強制下架、訂單查閱（嚴禁跳過流程）、爭議審閱與裁決、交易與評價期限調整（1～720 整數小時）、稽核日誌查詢 | `AuditLog`, `SystemSettings`（期限設定） | [SDS_admin.md](../modules/admin/SDS_admin.md) |
| **`shared-infra`** | 全域 RWD Layout、Auth/Verified/RBAC Middleware、PostgreSQL Client/RPC 封裝、`sharp` 圖片解碼驗證與 Storage 上傳、`EmailGateway`、`ExternalBookClient`、`AuditLogService`、`pg_cron` 到期排程 | 橫切基礎設施介面與 Adapter | [SDS_shared_infra.md](../modules/shared-infra/SDS_shared_infra.md) |

---

## 2.4 關鍵跨模組架構機制（High-Level Mechanisms）

### 1. 防重複售出與交易快照一致性（`FR-012`, `BR-002`, `NFR-002`, `NFR-003`）
- 買家送出下單請求時，Nitro API 驗證買家「已登入、Email 已驗證、帳號未停用、非刊登賣家本人」且收件資料符合 `NFR-008`（宅配：姓名／電話／地址；超商取貨：姓名／電話／超商名稱／門市名稱）後，呼叫 PostgreSQL RPC Transaction。
- RPC 內以 `SELECT ... FROM listings WHERE id = $1 FOR UPDATE` 取得列鎖，確認 `status = 'ACTIVE'` 後於**單一資料庫交易**中：
  1. 將刊登更新為 `LOCKED`；
  2. 讀取現行出貨期限設定計算 `ship_deadline`；
  3. 建立 `PENDING_SHIPMENT` 訂單，同時凍結成交價（`closing_price`，NT$1～100,000 整數）、**完整 7 項書目快照**（書名、作者、ISBN、出版社、版次、分類、封面 URL）與書況快照（`snapshot_condition`）。
- 若並發下單時刊登已轉 `LOCKED` 或 `SOLD`，交易立即中止並回傳明確錯誤訊息：「此刊登已被下單，無法購買」，不產生任何重複訂單。

### 2. 混合式帳號認證與未驗證權限隔離（`FR-001`～`FR-004`, `FR-024`, `NFR-004`）
- Supabase Auth（GoTrue）預設以 bcrypt（cost factor = 10）雜湊儲存密碼並簽發 Session JWT，天然滿足 `NFR-004`。
- 為解決 Supabase 內建 Confirm Email 會阻擋未驗證使用者登入而與 `FR-003`（「未驗證帳號可登入與瀏覽，但不可建立刊登與下單」）衝突之限制，本架構關閉 GoTrue 登入前強制驗證開關，改由應用層維護 `users.is_email_verified`（預設 `false`）與單次驗證 Token（經 `EmailGateway` 寄送驗證連結）。
- 所有「建立刊登、上架、下單」API 皆強制套用 `requireVerifiedUser` 伺服器守衛與 RPC 內部前置狀態檢核。
- **Email 註冊後不可修改（對齊 Q-010）之防繞過機制**：除 Nitro 不提供修改 Email 端點外，考量 Supabase Auth（GoTrue）無內建停用 `PUT /auth/v1/user` 修改 Email 的設定開關，本架構於 PostgreSQL `auth.users` 建立 **`BEFORE UPDATE` Trigger**，一旦偵測 `OLD.email IS DISTINCT FROM NEW.email` 或 `NEW.email_change` 有異動／非空值即 `RAISE EXCEPTION` 中止交易（不影響註冊 `INSERT`、修改密碼與刪帳 `DELETE`）。實作階段須於託管 Supabase 實測繞過 Nitro 直呼 `PUT /auth/v1/user` 確認被拒；若託管平台未來限制 `auth` schema trigger 權限，則啟用「純 Server-Only HttpOnly BFF Session（前端不持有 Supabase JWT）」作為降級備案。

### 3. 雙重時間邊界與 60 秒內自動結轉（`FR-015`, `FR-016`, `FR-028`, `BR-003`～`BR-005`, `BR-012`）
- **階段快照期限**：每當訂單進入待出貨、待確認收貨或訂單完成時，立即讀取當時有效的系統期限設定（預設 72h／72h／336h；管理員可調整為 1～720 整數小時）寫入該訂單之截止時間欄位；已開始計時之階段不受後續調整影響（`BR-012`）。
- **第一重保障（API 即時時間閘門）**：所有受期限約束之操作（出貨、待出貨取消、確認收貨、提出爭議、提交評價）進入狀態轉移前，皆以伺服器接收請求時擷取的 `receivedAt` 嚴格檢核 `receivedAt < deadline`，並由 RPC 鎖列後用同一時間複驗。凡 `receivedAt >= deadline` 立即拒絕，確保在自動排程尚未執行時拒絕逾期操作。
- **第二重保障（`pg_cron` 週期結轉）**：Supabase `pg_cron` 每 30 秒執行一次原子 PostgreSQL Function，批次將逾出貨期限之 `PENDING_SHIPMENT` 訂單轉為 `CANCELLED`（刊登轉 `INACTIVE`）、將逾確認期限且未提爭議之 `PENDING_CONFIRMATION` 訂單轉為 `COMPLETED`（刊登轉 `SOLD` 並寫入 `review_deadline`），以到期後 60 秒內完成狀態更新為實作驗證條件。

### 4. 收件個資動態遮罩與永久稽核日誌（`BR-011`, `NFR-005`, `NFR-006`, `NFR-008`, `NFR-009`）
- 買家收件資訊（姓名、電話、地址／超商門市）僅由伺服器端依「呼叫者角色 × 訂單狀態」動態組裝輸出：
  - **買家本人**：可查看自己訂單之收件資訊。
  - **該筆訂單賣家**：僅在 `PENDING_SHIPMENT`、`SHIPPING`、`PENDING_CONFIRMATION` 三狀態下可見；進入 `DISPUTED`、`COMPLETED` 或 `CANCELLED` 後立即由 Server DTO 遮蔽隱藏（`BR-011`）。
  - **管理員**：普通訂單詳情只查安全欄位並固定遮罩。顯式查閱透過既有專用 POST 傳入伺服器核對的訂單或爭議情境，由 Order 獨立回傳收件 DTO，並在回傳前寫入 `audit_logs`（`NFR-006`, `NFR-009`）。
  - **其他使用者**：一律不可存取。
- 後台異動由主責 RPC 呼叫 Shared Infra 的 `append_audit_log` 在同一交易寫入。顯式查閱收件個資由 Order 在回應前透過 `AuditLogService.record` 寫入。永久保存的 `audit_logs` 由有效管理員透過後台受限 RPC 查閱（`NFR-006`）。

公開評價、Account 公開檔案與 Browse 賣家投影均讀取 PostgreSQL 的 `users.average_rating`。平均值由 After-Sales 提交評價交易計算並保存。

### 5. 圖片上傳安全驗證管線（`FR-008`, `FR-017`, `FR-018`, `NFR-007`）
- 所有刊登實拍照片（1～5 張，且賣家須勾選實拍聲明）與爭議證據圖片（照片與外部對話截圖）皆須經由 Nitro 上傳端點交由 `shared-infra` 之 `ImageUploadService` 處理：
  1. 檢核檔案大小 `≤ 5 MB` 與請求標頭；
  2. 以 `sharp` 實際解碼影像資料並讀取真實格式（`metadata().format`），確認可正常解讀且嚴格屬於 `jpeg`、`png` 或 `webp`（防範副檔名竄改或損毀檔案）；
  3. 通過檢核後以 UUID 路徑寫入 Supabase Storage 並回傳安全存取路徑；不符規則時立即拒絕並回傳明確原因。
- 證據讀取沿用 `GET /api/uploads/signed-url`。Nitro 委派 After-Sales 檢查查閱者有效性、案件關聯及路徑白名單，再由 Shared Infra 的 Storage Adapter 簽發私有桶 300 秒網址。
