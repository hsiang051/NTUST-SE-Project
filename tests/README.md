# 測試規範與工具說明（對齊 AGENTS.md §3、§5 與 Issue #35 STS）

## 目錄結構

```text
tests/
├── unit/                  # 高速純單元測試（Node 環境，無須啟動 Nuxt 或連線真實 Supabase）
│   ├── account/
│   ├── listing/
│   ├── browse/
│   ├── order/
│   ├── after-sales/
│   ├── admin/
│   └── shared-infra/
└── integration/           # Nuxt 4 Runtime / API 整合測試（@nuxt/test-utils）
```

## 人工測試與 AI 測試檔名區分（AGENTS.md §5）

在相同模組目錄下，透過檔名嚴格區分測試來源（Vitest 設定僅收錄 `*.human.spec.ts` 與 `*.ai.spec.ts`，未標記來源的純 `*.spec.ts` 不會被執行）：

- **人工測試**：`<target>.human.spec.ts`（完全由人類撰寫）
- **AI 測試**：`<target>.ai.spec.ts`（由 AI 產生；**AI 產生後經人類修改的測試仍歸類為 AI 測試**）

## 需求 ID 與測試案例 ID 追溯慣例（AGENTS.md §3）

正式案例編號沿用 [STS §4.1](../docs/sts/README.md#execution) 的 `UT-*`、`INT-*`、`UI-*`、`E2E-*`。檔頭註解須逐案列出 `[SRS-ID][Case-ID]`。每個 `describe` 與 `it` 標題均以相同格式開頭，多項需求依序放在案例 ID 前。以下以 [UT-ORD-02](../docs/sts/modules/order/STS_order.md#ut-ord-02) 的其中一組輸入示範標記。

```ts
/** [NFR-002][UT-ORD-02] 拒絕流程外的訂單轉移 */
describe('[NFR-002][UT-ORD-02] OrderStateMachine', () => {
  it('[NFR-002][UT-ORD-02] 已取消的訂單不可出貨', () => {
    // 核對 canTransition 與 assertTransition 的拒絕結果
  })
})
```

初始化驗證保留 `INIT-UT-*` 與 `INIT-INT-*`，不計入正式案例。業務模組使用核准的案例 ID，經人類確認測試與預期失敗結果後，先提交測試基線再實作。

`tests/integration/<module>/` 的元件與頁面測試使用 `nuxt` 環境及 `happy-dom`。需要真實 HTTP 的整合流程由 Node 測試環境啟動獨立 Nitro 伺服器。跨角色流程分開保存 Session Cookie，核對路由、頁面狀態與資料庫結果。手機與電腦實機驗收另行記錄。

## Account 資料庫整合測試

`pnpm test`、`pnpm test:ai` 與 `pnpm test:integration` 包含 [0000 整合測試](./integration/account/account-schema.ai.spec.ts)，須先啟動 Docker。首次執行會下載 Supabase PostgreSQL 17 映像。測試使用無對外網路的獨立容器，結束後移除，不需開啟本機 Supabase 或提供憑證。

單獨執行可用 `pnpm test:integration tests/integration/account/account-schema.ai.spec.ts`。這批測試只套用 `0000`，驗證 `INT-ACC-04`、`INT-ACC-05`、`INT-INF-04` 的資料庫部分。

[`verification-flow.ai.spec.ts`](./integration/account/verification-flow.ai.spec.ts) 使用獨立的 PostgreSQL、GoTrue、PostgREST 和 Mailpit，以及真實 Nitro HTTP 入口。它驗證 `INT-ACC-04` 的註冊、登入、瀏覽、信箱驗證與下單，並在 Listing 的 SQL RPC 層驗證建刊權限切換。可單獨執行 `pnpm test:integration tests/integration/account/verification-flow.ai.spec.ts`。Listing HTTP 路由已隨 [PR #74](https://github.com/hsiang051/NTUST-SE-Project/pull/74) 進入 `main`。Account 與 Listing 整合驗收以同一登入 Session 呼叫 `POST /api/listings` 與 `POST /api/orders`，確認信箱驗證前皆回 `403 EMAIL_NOT_VERIFIED`，驗證後皆回 `201`。驗收證據見 [PR #73](https://github.com/hsiang051/NTUST-SE-Project/pull/73)。

[`verification-review-http.ai.spec.ts`](./integration/account/verification-review-http.ai.spec.ts) 涵蓋註冊 HTTP 輸入、`0012` RPC 錯誤與 Repository 映射，以及驗證頁 GET 預載保護。[`verification-review-pages.ai.spec.ts`](./integration/account/verification-review-pages.ai.spec.ts) 涵蓋 Token 從網址與路由移除，以及重寄時已驗證的個人檔案同步。

## 共用資料庫基線整合測試

下列測試使用專案鎖定的 Supabase PostgreSQL 17 映像與獨立 Docker 容器，每組在空白業務 schema 套用可用的正式 Migration。平台測試另要求 `0000`～`0012` 各有唯一的正式檔案。開發初期缺少檔案、資料表、RPC 或權限時，測試回報 RED。容器結束後移除，無需連線到共用資料庫。

| 需求範圍 | 測試 |
| --- | --- |
| Migration 順序、RLS、有效授權、預設值與 `pg_cron` | `shared-infra/database-migrations.ai.spec.ts`、`shared-infra/cron-database.ai.spec.ts` |
| Auth、Token 競爭、私有檔案及刪帳／停用 | `account/auth-contract.ai.spec.ts`、`account/account-lifecycle.ai.spec.ts` |
| 刊登與公開瀏覽、訂單、後台管理與售後 | `listing/listing-database.ai.spec.ts`、`order/order-database.ai.spec.ts`、`admin/admin-database.ai.spec.ts`、`after-sales/*.ai.spec.ts` |

可用 `pnpm test --maxWorkers=3` 執行專案測試。After-Sales 沿用原有 Migration 前置檢查。完成全序遷移後，確認 `INT-AFS-02` 的評價及 `INT-AFS-04` 的競爭組合都有實際執行。API、UI、郵件與私有 Storage 的步驟由各模組在接上正式資料庫後驗收。

## After-sales 真實整合測試

`review-immutable.ai.spec.ts` 與 `dispute-race.ai.spec.ts` 各自啟動獨立的 PostgreSQL 容器，按編號套用版本控制中的正式 migration。前者需要 `0000`～`0009`，後者需要 `0000`～`0011` 才能呼叫正式逾期函式。缺少任一檔案時，對應案例會標示為 skipped。

`review-average.ai.spec.ts` 與 `dispute-evidence.ai.spec.ts` 需要可重設的本機 Supabase 與使用同一資料庫的 Nuxt 伺服器，以及正式的 Account、Browse、Order 與 After-sales API。透過本機測試環境提供以下設定。

| 環境變數 | 用途 |
| --- | --- |
| `NTUST_AFS_APP_URL` | 隔離 Nuxt 伺服器的 loopback HTTP URL |
| `NTUST_AFS_SUPABASE_URL` | 隔離 Supabase 的 loopback HTTP URL |
| `NTUST_AFS_SUPABASE_KEY` | 該隔離環境的公開 Supabase 金鑰 |
| `NTUST_AFS_SUPABASE_SECRET_KEY` | 該隔離環境的伺服器 Supabase 金鑰 |
| `NTUST_AFS_SUPABASE_DB_CONTAINER` | 同一隔離環境的 PostgreSQL 容器名稱，例如 `supabase_db_<project_id>` |

```bash
NTUST_AFS_LIVE=1 pnpm test:integration tests/integration/after-sales
```

測試會建立合成帳號、書目、訂單、評價與私有圖片。書目與刊登透過 `docker exec` 在指定的 PostgreSQL 容器預置，讓正式 API 沿用 migration 的資料表權限。請在一輪測試後重建隔離環境，以清除含有不可刪除評價的測資。

## 常用測試指令

```bash
# 執行全部測試（unit + integration）
pnpm test

# 僅執行純單元測試 / 僅執行整合測試
pnpm test:unit
pnpm test:integration

# 依來源分流執行（人工測試 / AI 測試）
pnpm test:human
pnpm test:ai

# Coverage 報告（涵蓋 shared/**/*.ts、server/modules/**/*.ts、server/utils/**/*.ts）
# 註：pnpm test:coverage 僅量測 unit 專案；CI 以 pnpm test --coverage 同時涵蓋 unit + integration
pnpm test:coverage
pnpm test:coverage:human
pnpm test:coverage:ai

# StrykerJS Mutation Testing（輸出至 reports/mutation/，支援分流至 human/ 與 ai/）
pnpm test:mutation
pnpm test:mutation:human
pnpm test:mutation:ai
```

## 比較同一核心模組的 Coverage 與 Mutation Score（AGENTS.md §5）

依 [STS §4.4](../docs/sts/README.md#comparison)，人工及 AI 兩組各自完成 `UT-ORD-01`～`UT-ORD-05`，固定相同程式提交、工具版本、測量條件與目標檔案。以下指令在 Order 實作與兩組測試齊備後執行。各腳本以 `TEST_AUTHOR` 區分來源。

```bash
# Coverage 分別輸出至 coverage/human/ 與 coverage/ai/
pnpm test:coverage:human tests/unit/order/order.state-machine.human.spec.ts tests/unit/order/order.policy.human.spec.ts
pnpm test:coverage:ai tests/unit/order/order.state-machine.ai.spec.ts tests/unit/order/order.policy.ai.spec.ts

# Mutation 報告分別輸出至 reports/mutation/human/ 與 reports/mutation/ai/
pnpm test:mutation:human --mutate "server/modules/order/order.state-machine.ts,server/modules/order/order.policy.ts"
pnpm test:mutation:ai --mutate "server/modules/order/order.state-machine.ts,server/modules/order/order.policy.ts"
```

從各組 `coverage-summary.json` 只取上述兩份來源檔的數據。合計時先加總各項已覆蓋數與總數再相除。Stryker 的 `--mutate` 指定變異檔案，Vitest 仍會載入該來源的單元測試。須核對五案實際執行、兩組變異集合一致，並確認其他測試未影響比較。下節 ISBN 成績僅供初始化工具相容性核對。

## StrykerJS 與 Vitest 相容性說明（Issue #36 實測紀錄）

- **已驗證組合**：`@stryker-mutator/core@10.1.1` + `@stryker-mutator/vitest-runner@10.1.1` + `vitest@5.1.2`（`coverageAnalysis: 'perTest'`）。
- **實測結果**：於 `shared/utils/isbn.ts` 執行 `pnpm test:mutation`，共產生 55 個 Mutants，擊殺 52 個、存活 3 個、0 Timeout、0 Error，**Mutation Score 94.55%**（耗時 2 秒），並成功輸出 `reports/mutation/index.html` 與 `reports/mutation/mutation.json`。
- **關鍵設定**：
  1. `stryker.config.mjs` 指向純 Node 的 `vitest.unit.config.ts`（避免於變異測試中反覆啟動 Nuxt SSR）。
  2. 因 `pnpm` 採嚴格依賴隔離，須於 `stryker.config.mjs` 顯式設定 `plugins: ['@stryker-mutator/vitest-runner']`。
  3. 透過 `ignorePatterns: ['!.nuxt/tsconfig.*.json', ...]` 保留 Nuxt 產生的 tsconfig 參照檔於沙盒中，同時略過 `validation/`、`docs/`、`supabase/` 等非測試目錄。
- **替代／降級方案**：若未來升級 Vitest 導致 `@stryker-mutator/vitest-runner` 出現 `testNamePattern` 匹配失敗或 `testsCompleted: 0`（如歷史 Issue #6210）：
  1. 先於 `stryker.config.mjs` 將 `coverageAnalysis` 切換為 `'off'` 驗證是否為 perTest 追蹤問題；
  2. 若仍無法解決，將 `vitest` 與 `@vitest/coverage-v8` 鎖定至經相容驗證之次版（例如 `vitest@4.1.12`，仍滿足 `@nuxt/test-utils@4.5.0` 的 `^4.0.2 || ^5.0.0` 範圍）並記錄於 PR。
