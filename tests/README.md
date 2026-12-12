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

每個正式測試檔須在檔頭註解與 `describe` / `it` 標題保留 **SRS Requirement ID** 與 **STS Test Case ID** 的對應關係，例如：

```ts
/**
 * Requirement IDs: FR-012, BR-002
 * Test Case IDs: STS-ORD-01, STS-ORD-02
 */
describe('[FR-012][BR-002][STS-ORD-01] OrderStateMachine', () => {
  it('rejects transition from CANCELLED to SHIPPING', () => {
    // ...
  })
})
```

> 註：在 Issue #35 STS 定稿前，初始化驗證範例暫以 `INIT-UT-*` / `INIT-INT-*` 標記；各業務模組正式實作時須使用核准後的 `STS-*` 編號並先由人類確認測試基線 Commit。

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

比較人工測試與 AI 測試時，須使用**相同的程式版本與測量條件**。`test:coverage:human/ai` 與 `test:mutation:human/ai` 透過 `TEST_AUTHOR=human|ai` 環境變數嚴格隔離測試集並分流輸出目錄，不會互相覆寫：

```bash
# 1. 比較單一模組 Coverage（分別輸出至 coverage/human/ 與 coverage/ai/）
pnpm test:coverage:human tests/unit/shared-infra/isbn.human.spec.ts
pnpm test:coverage:ai tests/unit/shared-infra/isbn.ai.spec.ts

# 2. 比較單一模組 Mutation Score（分別輸出至 reports/mutation/human/ 與 reports/mutation/ai/）
pnpm test:mutation:human --mutate shared/utils/isbn.ts
pnpm test:mutation:ai --mutate shared/utils/isbn.ts
```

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
