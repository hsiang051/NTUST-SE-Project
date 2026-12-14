# NTUST-SE-Project — 二手書交易平台

臺科大軟體工程專題專案：面向台灣個人賣家與買家的 C2C 二手書交易響應式網站（MVP），涵蓋帳號驗證、書目與刊登、瀏覽搜尋、下單鎖定與模擬物流、書況爭議裁決、雙向評價及後台管理完整流程。

---

## 軟體架構走向：寬鬆 Hexagonal Architecture + VSA

本專案採用 **寬鬆 Hexagonal Architecture（Pragmatic Ports & Adapters）＋ Vertical Slice Architecture（VSA）**（完整決策理由見 [ADR-0001](./docs/decisions/0001-pragmatic-hexagonal-vsa.md) 與 [SDS 設計決策](./docs/sds/architecture/03_design_decisions.md)）：

- **Vertical Slice Architecture（VSA）**：以 7 大業務／共用領域垂直切分（`account`、`listing`、`browse`、`order`、`after-sales`、`admin`、`shared-infra`），各模組高內聚整合自身的前端頁面／元件、後端 Service／Policy／Repository 與單元測試；跨模組僅透過公開 Service、授權唯讀投影或主責 PostgreSQL 原子 RPC 協作。
- **寬鬆 Hexagonal（不追求形式化嚴格隔離，依需要按需放寬）**：
  - **必須守住的邊界**：純領域規則（`*.policy.ts`、`*.state-machine.ts`、`shared/utils/*`）保持純函式，**不依賴** Nuxt/Nitro Runtime、Supabase SDK 或外部 I/O；`app/` 禁止 `import` 任何 `server/` 檔案；`server/api/` 保持輕量轉發。
  - **介面隔離採 Rule of Two（多實作才抽介面）**：

| 情境 | 原則 | 範例 |
| :--- | :--- | :--- |
| **存在多個實作** | **必須抽出明確 Interface（Port）** | `EmailGateway`（`Resend` / `Nodemailer`）、`ExternalBookClient`（`Google Books` / `Open Library` / `Fallback`） |
| **跨 I/O 或非決定性邊界（時間、亂數）且單元測試須抽換 Fake** | **使用精簡介面或 TS 結構型別／函式注入** | `*Repository`、`StorageGateway`、`AuditLogService`、`DeadlineClock`（Production + Test Fake） |
| **僅有單一實作且無抽換需求** | **直接使用具體實作或純函式，不強制多包一層介面** | 單一影像解碼實作、單一 Client 取得工具、模組內部 Helper；待出現第二個實作時再抽介面 |

---

## 技術選型摘要

- **前端與全端框架**：TypeScript `5.9` + Nuxt `4`（`app/`、`server/`、`shared/`）
- **UI 與樣式**：`@nuxt/ui` v4 + Tailwind CSS v4
- **驗證與狀態管理**：Zod `4`（前後端共用 Schema）+ Pinia `4`（`@pinia/nuxt` v1）
- **後端服務與資料存取**：Supabase（PostgreSQL 15+ / GoTrue Auth / Storage / `pg_cron`）+ `@nuxtjs/supabase` v2 + `sharp` + Resend（主選）／Nodemailer（備選）
- **測試與品質把關**：Vitest `5`（`@nuxt/test-utils` v4 + `@vitest/coverage-v8`）+ StrykerJS `10`（Mutation Testing）+ `@nuxt/eslint`

---

## 目錄結構與 HW5 驗證程式關係

```text
.
├── app/                   # Nuxt 4 前端（layouts, pages, components, composables, stores, middleware）
├── shared/                # 前後端共用契約（types, schemas, utils, constants；零框架／零 DB 依賴）
├── server/                # Nuxt 4 Nitro BFF（api, middleware, utils, modules/<7 大模組>）
├── supabase/              # 本地 Supabase 設定（config.jsonc）、migrations/ 與 seed.sql
├── tests/                 # Vitest 測試（unit/<7 大模組> 與 integration/，區分 .human / .ai）
├── docs/                  # SRS、UML、SDS、ADR 架構決策文件
├── validation/            # HW5 Design Review 原始獨立驗證程式與測試證據（保留不更動）
├── .github/workflows/     # GitHub Actions CI（ci.yml）
├── nuxt.config.ts
├── vitest.config.ts       # 完整測試組態（unit + Nuxt integration）
├── vitest.unit.config.ts  # 純 Node 單元測試組態（供高速單測與 StrykerJS 使用）
├── stryker.config.mjs     # StrykerJS Mutation Testing 組態
└── eslint.config.mjs
```

### HW5 驗證程式與正式產品程式的關係
- `validation/design-review/` 為 HW5 AI Design Review（DR-10）之**原始獨立驗證證據**，**原封不動保留**（根目錄 ESLint、TypeScript、Vitest 與 StrykerJS 皆已排除該目錄以避免衝突）。
- 其中經驗證的純函式 `compactIsbn` / `normalizeIsbn` 已正式收編至產品共用層 [`shared/utils/isbn.ts`](./shared/utils/isbn.ts)，並搭配 [`shared/schemas/isbn.schema.ts`](./shared/schemas/isbn.schema.ts)（Zod 4）作為專案初始化之端到端驗證範例。

---

## 環境需求與快速開始

### 環境需求
- **Node.js**：`^22.22.3 || ^24.15.0 || >=26.0.0`（建議使用 Node 24 LTS，與 CI 一致）
- **pnpm**：`11.x`（專案 `packageManager` 鎖定為 `pnpm@11.0.5`，可用 `corepack enable` 或 Homebrew 安裝）
- **Docker**：啟動本地 Supabase 或執行含 Account 資料庫整合測試的指令時，須先啟動 Docker（如 Docker Desktop / OrbStack / Colima）

### 從乾淨 Checkout 啟動開發環境

```bash
# 1. 安裝依賴（鎖定 pnpm-lock.yaml 並自動執行 nuxt prepare）
pnpm install

# 2. 建立本地環境變數檔（切勿提交 .env 或任何真實金鑰／個資）
cp .env.example .env

# 3. 啟動本地 Supabase（需先啟動 Docker）並查看本地 URL 與金鑰
pnpm db:start
pnpm db:status
# 將 pnpm db:status 顯示的 API URL、Publishable/Anon Key、Secret/Service Role Key
# 對應填入 .env 的 NUXT_PUBLIC_SUPABASE_URL、NUXT_PUBLIC_SUPABASE_KEY、NUXT_SUPABASE_SECRET_KEY

# 4. 使用本機 Mailpit 並啟動 Nuxt 4 開發伺服器（預設 http://localhost:3000）
NUXT_EMAIL_PROVIDER=nodemailer NUXT_SMTP_URL=smtp://127.0.0.1:54325 pnpm dev
# 本機驗證信可在 http://127.0.0.1:54324 查看
```

> **安全提醒（AGENTS.md §6）**：`.env` 已列入 `.gitignore`，嚴禁在程式碼、Commit、PR 或 AI 對話中提交任何真實密碼、API Key、憑證或真實個資。

---

## 常用指令一覽

| 指令 | 說明 |
| :--- | :--- |
| `pnpm dev` | 啟動 Nuxt 4 開發伺服器（`http://localhost:3000`） |
| `pnpm build` | 執行生產環境建置（Client + Server + Nitro） |
| `pnpm preview` | 預覽 `pnpm build` 產物 |
| `pnpm lint` / `pnpm lint:fix` | 執行 ESLint（`@nuxt/eslint`）檢查／自動修正 |
| `pnpm typecheck` | 執行 `nuxt typecheck`（`vue-tsc` 嚴格型別檢查） |
| `pnpm test` | 執行全部自動化測試（`unit` + `integration`） |
| `pnpm test:unit` | 僅執行 `tests/unit/` 純 Node 單元測試 |
| `pnpm test:integration` | 僅執行 `tests/integration/` Nuxt Runtime 整合測試 |
| `pnpm test:human` | 僅執行人工撰寫測試（`*.human.spec.ts`） |
| `pnpm test:ai` | 僅執行 AI 產生測試（`*.ai.spec.ts`） |
| `pnpm test:coverage` | 執行單元測試並輸出 v8 Coverage 報告至 `coverage/` |
| `pnpm test:coverage:human` | 僅以人工測試計算 Coverage（輸出至 `coverage/human/`，可加目標測試檔路徑） |
| `pnpm test:coverage:ai` | 僅以 AI 測試計算 Coverage（輸出至 `coverage/ai/`，可加目標測試檔路徑） |
| `pnpm test:mutation` | 執行 StrykerJS Mutation Testing（輸出至 `reports/mutation/`） |
| `pnpm test:mutation:human` | 僅以人工單元測試執行 StrykerJS（輸出至 `reports/mutation/human/`） |
| `pnpm test:mutation:ai` | 僅以 AI 單元測試執行 StrykerJS（輸出至 `reports/mutation/ai/`） |
| `pnpm db:start` / `pnpm db:stop` | 啟動／停止本地 Supabase 容器群組 |
| `pnpm db:status` | 檢視本地 Supabase URL、Studio、Mailpit 與本機金鑰 |
| `pnpm db:migration:new <name>` | 於 `supabase/migrations/` 建立新 Migration 檔 |
| `pnpm db:reset` | 重設本地資料庫並依序套用 Migrations + `supabase/seed.sql` |
| `pnpm db:types` | 依本地 Schema 原子產生 `shared/types/database.types.ts`，供 Nuxt Supabase Client 使用 |

---

## 本地 Supabase 與 Migration 管理

- 本地環境組態位於 [`supabase/config.jsonc`](./supabase/config.jsonc)，已依 SDS 對齊：
  - `auth.email.enable_confirmations = false`（對齊 `DD-04`：允許未驗證帳號登入瀏覽，由應用層 `users.is_email_verified` 控管刊登與下單權限）
  - `storage` 單檔上限 `5MiB`（對齊 `NFR-007`），並宣告 `listing-photos`（公開讀）與 `dispute-evidence`（私有）兩個 Bucket
- Migration 相依順序（`0000`～`0012`）與 RLS／`REVOKE EXECUTE` 安全規則請見 [`supabase/migrations/README.md`](./supabase/migrations/README.md) 與 [SDS §4.6](./docs/sds/architecture/04_module_organization.md#46-migration-相依順序)。

---

## 自動化測試、Coverage 與 StrykerJS Mutation Testing

完整測試規範與操作範例請見 [`tests/README.md`](./tests/README.md)：

- **人工／AI 測試區分（AGENTS.md §5）**：於 `tests/unit/<module>/` 與 `tests/integration/` 下以 `<target>.human.spec.ts` 與 `<target>.ai.spec.ts` 區分（AI 產生後經人類修改者仍歸類為 `.ai.spec.ts`）。
- **需求與測試案例追溯（AGENTS.md §3）**：正式測試檔頭註解與 `describe`、`it` 標題均須標註 `[SRS-ID][Case-ID]`（例如 `[FR-006][UT-LST-04]`）。案例編號見 [STS 需求追溯矩陣](./docs/sts/README.md#matrix)。
- **Coverage 與 StrykerJS 相容性實測結果**：
  - 已驗證 `@stryker-mutator/core@10.1.1` + `@stryker-mutator/vitest-runner@10.1.1` + `vitest@5.1.2`（`coverageAnalysis: 'perTest'`）指向純 Node 組態 `vitest.unit.config.ts` 可穩定運行。
  - 在基準目標 `shared/utils/isbn.ts` 上實測：55 Mutants 中擊殺 52 個、0 Timeout、0 Error，**Mutation Score `94.55%`**（耗時約 2 秒）。
  - **替代方案**：若後續升級 Vitest 造成 StrykerJS `perTest` 異常，可先將 `stryker.config.mjs` 的 `coverageAnalysis` 調整為 `'off'`，或將 `vitest` / `@vitest/coverage-v8` 鎖定至 `4.1.12`（仍相容 `@nuxt/test-utils@4.5.0`）。

---

## GitHub Actions CI

CI 流程定義於 [`.github/workflows/ci.yml`](./.github/workflows/ci.yml)，於每次針對 `main` 的 Pull Request 與 Push 自動執行（Node `24` LTS + `pnpm`）：

1. `pnpm install --frozen-lockfile`
2. `pnpm lint`
3. `pnpm typecheck`
4. `pnpm test --coverage --reporter=default --reporter=junit --outputFile.junit=reports/junit/vitest.xml`
5. `pnpm build`
6. 上傳 `coverage/` 與 `reports/junit/` 為 CI Artifact（保留 14 天），確保測試與覆蓋率結果可追溯。

---

## Docker 正式部署

Debian 13（x86-64）上的 Docker Image 建置、本地 HTTP 測試與 Portainer 正式 HTTPS 部署，請見 [Docker 部署指南](./docs/deployment.md)。

---

## 專案規格與決策文件導覽

| 階段／類別 | 文件 | 說明 |
| :--- | :--- | :--- |
| 協作規範 | [AGENTS.md](./AGENTS.md) | 團隊開發流程、Git/PR 規範、測試先行與人工／AI 測試分類準則 |
| 架構決策 | [ADR-0001](./docs/decisions/0001-pragmatic-hexagonal-vsa.md) | 寬鬆 Hexagonal Architecture + VSA 實作落地準則（Rule of Two） |
| 測試指南 | [tests/README.md](./tests/README.md) | Vitest 人工／AI 分流、需求追溯格式、Coverage 與 StrykerJS 執行方式 |
| 原始構想 | [document.md](./docs/archive/document.md) | 基礎規格書（產品定位、初步流程與核心實體構想） |
| 需求分析 | [SRS.md](./docs/SRS.md) | 軟體需求規格書（v1.0 需求基線定稿：FR / BR / NFR / Q 決議） |
| 系統分析 | [UML_DIAGRAMS.md](./docs/uml/UML_DIAGRAMS.md) | UML 模型規格書（v1.2 使用案例圖、類別圖、狀態機圖、循序圖與 `.mmd` 原始檔） |
| 系統設計 | [SDS 總覽](./docs/sds/README.md) | 軟體設計規格書（v1.1 實作前設計基線：架構總覽、設計決策、Nuxt 4 模組組織、SOUP 清冊與 7 大模組細部設計） |
