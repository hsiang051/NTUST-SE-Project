# 4. Code Module Organization（Nuxt 4 程式模組組織規範）

> 上一節：[3. Design Decisions and Rationale](./03_design_decisions.md) ｜ 返回總覽：[SDS README](../README.md) ｜ 下一節：[5. SOUP & Critical Requirements](./05_soup_and_critical_reqs.md)

本節定義未來進入實作階段時，**Nuxt 4（TypeScript）+ Supabase** 專案之程式碼目錄結構、模組內部切分、依賴規則、與 UML／SDS 的一對一對應方式，以及測試組織規範。

---

## 4.1 Nuxt 4 專案目錄結構總覽

遵循 Nuxt 4 預設之 `app/`、`server/`、`shared/` 三分結構，搭配 `supabase/` 與 `tests/`，並以 **7 大垂直模組**作為貫穿前後端與測試的組織主軸：

```text
.
├── app/                                   # Nuxt 4 前端應用程式（Browser / SSR）
│   ├── layouts/                           # 全域 RWD 版型（default.vue, admin.vue）
│   ├── middleware/                        # 前端路由守衛（auth.ts, verified.ts, admin.ts）
│   ├── pages/                             # 檔案路由頁面（依模組分組）
│   │   ├── index.vue                      # 首頁與瀏覽搜尋入口（browse）
│   │   ├── auth/                          # 註冊、登入、Email 驗證頁（account）
│   │   ├── profile/                       # 個人檔案、編輯暱稱密碼、刪帳（account）
│   │   ├── books/[id].vue                 # 書籍頁與上架中刊登清單（browse）
│   │   ├── listings/                      # 建立刊登、我的刊登管理（listing）
│   │   ├── orders/                        # 下單、買賣家訂單詳情、物流、爭議、評價（order / after-sales）
│   │   └── admin/                         # 後台：使用者、刊登、訂單、爭議、期限、稽核日誌（admin）
│   ├── components/                        # UI 元件（@nuxt/ui v4 + Tailwind）
│   │   ├── common/                        # 共用元件（Header, Pagination, ConfirmModal, ImageUploader）
│   │   ├── account/
│   │   ├── listing/
│   │   ├── browse/
│   │   ├── order/
│   │   ├── after-sales/
│   │   └── admin/
│   ├── composables/                       # 封裝 $fetch / useFetch API 呼叫與表單邏輯
│   └── stores/                            # Pinia 狀態管理（useAuthStore, useBrowseFilterStore 等）
│
├── shared/                                # 前後端共用契約（零框架／零 DB 依賴）
│   ├── types/                             # 核心領域型別與枚舉（對齊 UML 02_class_diagram.mmd）
│   ├── schemas/                           # Zod 輸入與回應 DTO 驗證 Schema（依模組拆檔）
│   ├── utils/                             # 共用純函式（例如 ISBN 正規化）
│   └── constants/                         # 12 大書目分類、狀態枚舉、價格/字數/期限常數、錯誤碼
│
├── server/                                # Nuxt 4 Nitro 伺服器端（Trusted BFF）
│   ├── api/                               # 輕量 HTTP Route Handlers（僅做參數解析與轉發）
│   │   ├── auth/                          # 帳號註冊、登入、驗證、個人檔案、刪帳
│   │   ├── books/                         # ISBN 外部查詢、搜尋、書籍詳情
│   │   ├── listings/                      # 刊登 CRUD、下架、手動重上架
│   │   ├── orders/                        # 下單、出貨、取消、取貨、確認收貨、收件資訊查詢
│   │   ├── disputes/                      # 提出爭議、賣家回應、證據檢視
│   │   ├── reviews/                       # 提交雙向評價
│   │   ├── admin/                         # 使用者、刊登、訂單、爭議裁決、期限調整、稽核查詢
│   │   └── uploads/                       # 圖片安全上傳端點（委派 shared-infra）
│   ├── middleware/                        # 全域 Nitro 中介層（Session 解析、請求時間基準）
│   ├── utils/                             # 共用守衛與錯誤工具（requireAuth, requireVerifiedUser, requireAdmin, toHttpError）
│   └── modules/                           # 7 大核心模組（Modular Monolith 實作本體）
│       ├── account/                       # account.service.ts, account.policy.ts, account.repository.ts
│       ├── listing/                       # listing.service.ts, listing.policy.ts, listing.repository.ts
│       ├── browse/                        # browse.service.ts, browse.repository.ts
│       ├── order/                         # order.service.ts, order.state-machine.ts, order.policy.ts, order.repository.ts
│       ├── after-sales/                   # dispute.service.ts, review.service.ts, after-sales.policy.ts, after-sales.repository.ts
│       ├── admin/                         # admin.service.ts, admin.policy.ts, admin.repository.ts
│       └── shared-infra/                  # supabase.client.ts, image-validator.adapter.ts, email.gateway.ts,
│                                          # external-book.client.ts, audit-log.service.ts, deadline-clock.ts
│
├── supabase/                              # Supabase 資料庫版控資產
│   ├── migrations/                        # SQL Migrations（資料表、索引、RLS Policy、Atomic RPC、pg_cron）
│   └── seed.sql                           # 本地測試資料與首位管理員部署流程說明（NFR-005）
│
├── tests/                                 # Vitest 自動化測試（對接 #35 STS 與正式實作驗證）
│   ├── unit/                              # 依 7 模組拆分之高速單元測試（使用 Fake/Stub，不依賴外部網路或 DB）
│   │   ├── account/
│   │   ├── listing/
│   │   ├── browse/
│   │   ├── order/
│   │   ├── after-sales/
│   │   ├── admin/
│   │   └── shared-infra/
│   └── integration/                       # @nuxt/test-utils API 整合測試
│
├── nuxt.config.ts
├── vitest.config.ts
├── eslint.config.mjs
└── package.json
```

### 目錄與模組相依結構圖

原始圖檔（Diagrams as Code）：[code_module_structure.mmd](./code_module_structure.mmd)

```mermaid
flowchart LR
    subgraph AppDir["app/（Nuxt 4 前端介面層）"]
        AppPages["pages/ (auth / books / listings / orders / admin / profile)"]
        AppComps["components/ (依模組分組 + common RWD)"]
        AppCompStore["composables/ & stores/ (Pinia)"]
        AppMW["middleware/ & layouts/"]
    end

    subgraph SharedDir["shared/（前後端共用契約層）"]
        SharedTypes["types/ (領域實體與枚舉)"]
        SharedSchemas["schemas/ (Zod DTO 驗證)"]
        SharedIsbn["utils/isbn.ts (ISBN 正規化)"]
        SharedConst["constants/ (12 分類 / 狀態 / 錯誤碼)"]
    end

    subgraph ServerDir["server/（Nuxt 4 Nitro 後端層）"]
        ServerAPI["api/ (輕量 Route Handlers)"]
        ServerMW["middleware/ & utils/guards/ (Auth / Verified / RBAC)"]
        subgraph ServerMods["modules/（7 大垂直功能模組）"]
            ModAcc["account/ (service / policy / repository)"]
            ModList["listing/ (service / policy / repository / adapter)"]
            ModBrowse["browse/ (service / repository)"]
            ModOrder["order/ (service / state-machine / repository)"]
            ModAfter["after-sales/ (service / policy / repository)"]
            ModAdmin["admin/ (service / policy / repository)"]
            ModInfra["shared-infra/ (db / storage / sharp / email / book-api / audit / clock)"]
        end
    end

    subgraph SupaDir["supabase/（資料庫資產層）"]
        SupaMig["migrations/ (Schema / RLS / RPC / pg_cron)"]
        SupaSeed["seed.sql (預設管理員與系統期限)"]
    end

    subgraph TestDir["tests/（Vitest 測試層）"]
        UnitTests["unit/ (依 7 模組分組：純 Policy 與 Service Fake 測試)"]
        IntTests["integration/ (@nuxt/test-utils API 路由測試)"]
    end

    AppDir -->|"HTTP API 呼叫"| ServerAPI
    AppDir -->|"共用型別與 Zod"| SharedDir
    ServerAPI --> ServerMW
    ServerMW -->|"僅呼叫公開 Service"| ServerMods
    ServerDir --> SharedDir
    SharedSchemas -->|"Listing ISBN 欄位"| SharedIsbn
    ModBrowse -->|"完整 ISBN 查詢"| SharedIsbn
    ModAcc --> ModInfra
    ModList --> ModInfra
    ModBrowse --> ModInfra
    ModOrder --> ModInfra
    ModAfter --> ModInfra
    ModAdmin --> ModInfra
    ModInfra -->|"SQL / RPC"| SupaDir
    UnitTests --> ServerMods
    UnitTests --> SharedDir
    IntTests --> ServerAPI
```

---

## 4.2 模組內部標準四分結構與依賴規則

每個後端業務模組（`server/modules/<module>/`）內部統一遵循以下職責分工：

| 內部檔案角色 | 職責 | 允許依賴 | 禁止依賴 |
| :--- | :--- | :--- | :--- |
| **`*.service.ts`** | 應用流程編排、權限上下文驗證與交易呼叫；**對外唯一公開入口** | 同模組 `policy` / `repository` 介面、他模組公開 `Service`、`shared-infra` 介面、`shared/` | 他模組 `repository` 或 `policy`。使用 `H3Event` 的既有讀取簽章僅將它傳遞給 User Client 或請求範圍的 Adapter |
| **`*.policy.ts` / `*.state-machine.ts`** | 純函式業務規則（如狀態轉移矩陣、期限邊界 `now < deadline`、收件個資可見性判定、刪帳條件） | 僅 `shared/types`、`shared/constants` | Supabase SDK、Nuxt/Nitro Runtime、檔案系統、網路請求 |
| **`*.repository.ts`** | 定義 `*Repository` 介面與對應之 Supabase PostgreSQL / RPC 實作 | `shared-infra` DB Client、`shared/types`、查詢值轉換所需的 `shared/utils` 純函式 | 商業規則判斷、其他模組 Service |
| **`*.adapter.ts`** | （按需）封裝外部第三方服務（Google Books / Open Library、Resend / Nodemailer、`sharp`） | 對應外部 SDK、`shared/types` | 業務模組 Service |

> **寬鬆 Hexagonal 實作註記（[ADR-0001](../../decisions/0001-pragmatic-hexagonal-vsa.md)）**：上述四分結構與依賴方向為各模組實作基準；其中介面隔離採按需放寬（Rule of Two）——僅在多實作或單元測試須抽換 Fake 的邊界強制抽出介面，單一實作之內部元件／Adapter 不強制建立額外 `IFoo` 空殼介面，但純領域規則（`*.policy.ts`、`*.state-machine.ts`、`shared/utils/*`）不得依賴框架或外部 SDK 之規範仍嚴格遵守。

### 嚴格依賴規則矩陣（防止循環依賴與耦合腐化）

1. **`app/` 禁止 `import` 任何 `server/` 檔案**：前端僅透過 HTTP 呼叫 `/api/*`，可共用 `shared/` 內的純型別、常數、Zod Schema 與純函式。
2. **`server/api/` 禁止直接呼叫 `*.repository.ts` 或直接執行 SQL**：Route Handler 僅負責驗證 Zod DTO、執行守衛（`requireAuth` / `requireVerifiedUser` / `requireAdmin`）、呼叫對應 `Service` 並轉換 HTTP 狀態碼。
3. **跨模組遵循 Law of Demeter**：模組可使用他模組公開 Service、具明確欄位授權的唯讀投影及 Shared Infra 介面。跨模組 Repository 和內部 Policy 維持封裝。共同業務交易僅由主責 RPC 協調相關資料表。
4. **跨實體強一致性統一收斂至 PostgreSQL RPC**：如「下單鎖定刊登（`order` + `listing`）」或「爭議裁決更新訂單與刊登（`after-sales` + `order` + `listing`）」，由主責模組 Repository 透過單一 RPC Transaction 原子執行。
5. **Supabase Client 最小權限與 RPC 權限撤銷規範**：各模組 `*.repository.ts` 一般讀取查詢須注入 `User Client`（`serverSupabaseClient`，受 RLS 約束），禁止隨意使用 `Service Role Client`；僅跨實體原子寫入 RPC 與系統特權操作允許注入 `Service Role Client`（`serverSupabaseServiceRole`），且呼叫前必經 Nitro Guard 並傳入已驗證之 `actorId`。所有寫入與特權 RPC Migration 一律須附 `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`。

---

## 4.3 SDS 文件、UML 模型與程式碼目錄對照表

| SDS 模組文件 | 對應 UML 模型（[UML_DIAGRAMS.md](../../uml/UML_DIAGRAMS.md)） | 前端目錄（`app/`） | 後端模組（`server/modules/`） | 測試目錄（`tests/unit/`） |
| :--- | :--- | :--- | :--- | :--- |
| [SDS_account.md](../modules/account/SDS_account.md) | `User`, `SystemRole`, UC01～UC05 | `pages/auth/`, `pages/profile/`, `components/account/` | `server/modules/account/` | `tests/unit/account/` |
| [SDS_listing.md](../modules/listing/SDS_listing.md) | `Book`, `Listing`, `ListingStatus`, `BookCategory`, 刊登狀態機, UC08～UC11 | `pages/listings/`, `components/listing/` | `server/modules/listing/` | `tests/unit/listing/` |
| [SDS_browse.md](../modules/browse/SDS_browse.md) | `Book`, `Listing`, UC06～UC07 | `pages/index.vue`, `pages/books/`, `components/browse/` | `server/modules/browse/` | `tests/unit/browse/` |
| [SDS_order.md](../modules/order/SDS_order.md) | `Order`, `Shipment`, `OrderStatus`, `DeliveryType`, `ShipmentStatus`, 訂單狀態機, 循序圖階段一二, UC12～UC16 | `pages/orders/`, `components/order/` | `server/modules/order/` | `tests/unit/order/` |
| [SDS_after_sales.md](../modules/after-sales/SDS_after_sales.md) | `Dispute`, `Review`, `DisputeRuling`, 循序圖階段三, UC17～UC19 | `pages/orders/`, `components/after-sales/` | `server/modules/after-sales/` | `tests/unit/after-sales/` |
| [SDS_admin.md](../modules/admin/SDS_admin.md) | `AuditLog`, `SystemRole.ADMIN`, UC20～UC25 | `pages/admin/`, `components/admin/` | `server/modules/admin/` | `tests/unit/admin/` |
| [SDS_shared_infra.md](../modules/shared-infra/SDS_shared_infra.md) | 外部書籍 API 介面、`AuditLog`、跨模組安全與排程約束 | `layouts/`, `components/common/`, `middleware/` | `server/modules/shared-infra/` | `tests/unit/shared-infra/` |

---

## 4.4 領域模型落地方式（從 UML 類別圖到 TypeScript）

[02_class_diagram.mmd](../../uml/02_class_diagram.mmd) 中的概念類別（如 `User`、`Order`、`Listing`）同時描繪了屬性與概念方法。在 TypeScript + Nuxt 4 全端架構落地時，避免將資料庫查詢、權限驗證與業務規則全部塞進單一 Active Record 類別（會違反 SRP 與造成高耦合），統一採以下拆分映射：

- **資料結構與枚舉** → `shared/types/*.ts`（例如 `Order`, `OrderStatus`, `DeliveryType`, `BookSnapshot`）
- **輸入格式驗證** → `shared/schemas/*.schema.ts`（Zod 驗證價格 NT$1～100,000、物流自由文字 1～50 字、單號 1～100 字元、評價 1～5 星與 ≤500 字、期限 1～720 整數小時）
- **跨模組純函式** → `shared/utils/isbn.ts` 提供完整 ISBN 正規化與校驗。Listing Schema 使用其結果作為書目儲存鍵及外部查詢輸入，Browse Repository 使用同一結果擴充完整 ISBN 查詢，並保留 Browse 的片段與字面比對。[DR-10 人工決議](https://github.com/hsiang051/NTUST-SE-Project/issues/31#issuecomment-7490362351)
- **純業務規則與狀態機** → `server/modules/<mod>/*.policy.ts` / `*.state-machine.ts`（例如 `canTransitionOrder()`, `canViewRecipientPii()`, `isBeforeDeadline()`）
- **使用案例編排** → `server/modules/<mod>/*.service.ts`（對應 UML 類別上的操作，如 `OrderService.createOrder()`, `OrderService.markShipped()`）
- **資料庫存取與原子交易** → `server/modules/<mod>/*.repository.ts` + `supabase/migrations/*.sql`

---

## 4.5 命名慣例與測試組織規範

- **檔案命名**：後端與共用檔一律採用 `kebab-case` 加職責後綴（`order.service.ts`、`order.state-machine.ts`、`order.repository.ts`、`order.schema.ts`）；Vue 元件採 `PascalCase`（`OrderStatusBadge.vue`）；Composable 採 `use<Name>.ts`。
- **統一錯誤結構**：所有 `/api/*` 錯誤均經 `toHttpError` 轉為一致格式 `{ error: { code, message, details, requestId } }`，避免外洩資料庫堆疊或內部實作細節。
- **單元測試慣例（對接 #35 STS 與 `AGENTS.md` 第 5 節）**：
  - 設計階段暫以 `<target>.spec.ts` 表示目標模組測試規格，置於 `tests/unit/<module>/`；正式實作階段依 [AGENTS.md](../../../AGENTS.md) 第 5 節於相同目錄結構下區分人工測試與 AI 測試檔名：`<target>.human.spec.ts` 與 `<target>.ai.spec.ts`。
  - 每個單元測試案例維持單一責任，優先覆蓋純函式 `*.policy.ts` / `*.state-machine.ts` 以及注入 Fake Repository / Fake Adapter 的 `*.service.ts`，確保無須連線真實 Supabase 即可透過 `pnpm test`（`vitest run`）快速驗證回歸。

---

## 4.6 Migration 相依順序

以下為 Migration 執行順序。各模組可以平行撰寫、測試及審查，並集中於單一 PR 交付。套用時先建立被參照的資料表，再部署依賴其他模組的 RPC 和排程。

| 順序 | 主責與相依契約 |
| :--- | :--- |
| `0000_account_schema.sql` | Account 建立 `users`、驗證 Token、公開檔案投影與基礎撤權／授權。 |
| `0001_baseline_security.sql` | Shared Infra 建立 `is_admin()` 與基準預設函式權限；Account 隨即套用依賴 `public.is_admin()` 之 `users_select_own_or_admin` RLS Policy。 |
| `0002_audit_logs.sql` | Shared Infra 建立 `audit_logs`、交易內追加函式及後台讀取 RPC，參照 Account 帳號列。 |
| `0003_system_settings.sql` | Admin 建立並初始化唯一設定列，預設為 72／72／336 小時。期限更新 RPC 使用共用稽核函式。 |
| `0004_immutable_auth_email.sql` | Account 部署 Email 不可修改的 Auth Trigger。 |
| `0005_listing.sql` | Listing 建立書目、刊登、照片、公開投影及寫入 RPC。 |
| `0006_orders_and_shipments.sql` → `0007_order_rpcs.sql` | Order 建表後部署履約與管理員個資查閱 RPC。履約讀取既有 Listing 和期限設定，個資查閱在爭議情境呼叫時查驗 `0008` 的案件關聯。 |
| `0008_disputes_and_reviews.sql` → `0009_after_sales_rpcs.sql` | After-Sales 建表及公開評價投影，之後部署依賴 Order、Listing、Account、設定及稽核的 RPC。 |
| `0010_account_lifecycle.sql` | Account 部署使用者生命週期 RPC，包括驗證 Token 消耗與重寄換發、刪帳及後台帳號管理。自助刪帳、停用／恢復與指定管理員沿用 Admin §6.3 的同一集合鎖。 |
| `0011_cron_expiry.sql` | Shared Infra 在平台 `pg_cron` 擴充套件、刊登、訂單與期限設定就緒後部署並啟用排程。 |
| `0012_account_registration.sql` | Account 部署註冊交易 RPC，在同一交易寫入會員列及首枚驗證 Token 摘要。 |

全系統寫入 RPC 對每個實際簽章明確撤銷瀏覽器角色權限。共用期限列缺失視為初始化失敗。
