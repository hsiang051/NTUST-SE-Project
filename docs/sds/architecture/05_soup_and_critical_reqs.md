# 5. SOUP Identification & 6. Critical Requirements

> 上一節：[4. Code Module Organization](./04_module_organization.md) ｜ 返回總覽：[SDS README](../README.md)

本節依 IEC 62304 SDS 範本第 4 節（SOUP Identification）與第 5 節（Critical Requirements）整理本系統所採用之第三方與開源軟體元件清冊，以及高嚴格度關鍵需求之架構保障總表。

---

## 5. SOUP Identification（第三方與開源元件清冊）

### 5.1 選定之核心與周邊 Library 清冊

| SOUP 名稱 | 目標版本範圍（#36 鎖定版本） | 官方來源／下載網址 | 授權條款 | 用途與所屬層級 | 對應 SRS 需求追溯 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`nuxt`** | `^4.7.1`（`4.7.1`） | https://nuxt.com | MIT | 核心全端 Web 框架（`app/`、`server/` Nitro、`shared/`） | `NFR-010`, `NFR-001` |
| **`vue`** | `^3.5.46`（`3.5.47`） | https://vuejs.org | MIT | 響應式前端元件引擎（由 Nuxt 4 內建） | `NFR-001`, `NFR-010` |
| **`vue-router`** | `^5.5.3`（`5.6.1`） | https://router.vuejs.org | MIT | Nuxt 4 前端路由引擎（直接依賴並鎖定於 `pnpm-lock.yaml`） | `NFR-001`, `NFR-010` |
| **`typescript`** | `~5.9.3`（`5.9.3`） | https://www.typescriptlang.org | Apache-2.0 | 靜態型別語言與前後端契約檢查（鎖定 `5.9.x` 以相容 `@typescript-eslint/parser`） | `NFR-010` |
| **`@nuxt/ui`** | `^4.13.2`（`4.13.2`） | https://ui.nuxt.com | MIT | Nuxt 官方開源 UI 元件庫（含 RWD 表格、表單、Modal、無障礙元件） | `NFR-001`, `FR-020`～`FR-023` |
| **`tailwindcss`** | `^4.3.5`（`4.3.5`） | https://tailwindcss.com | MIT | Utility-first CSS 樣式系統（搭配 `@nuxt/ui` v4） | `NFR-001` |
| **`zod`** | `^4.6.7`（`4.6.7`） | https://zod.dev | MIT | 前後端共用輸入檢核與型別推導（`shared/schemas/`，DR-03 核准） | `FR-001`, `FR-007`, `FR-012`, `FR-013`, `FR-019`, `FR-028`, `NFR-008` |
| **`pinia` / `@pinia/nuxt`** | `^4.1.0` / `^1.0.3`（`4.1.0` / `1.0.3`） | https://pinia.vuejs.org | MIT | 前端跨頁面狀態管理（對齊 Nuxt 4.7 與 `@nuxt/kit ^4.6.0`） | `FR-002`, `FR-009`, `FR-010` |
| **`@nuxtjs/supabase`** | `^2.1.0`（`2.1.0`） | https://supabase.nuxtjs.org | MIT | Nuxt 4 官方 Supabase 整合模組（SSR Cookie 與 Server Client） | `NFR-010`, `NFR-005` |
| **`@supabase/supabase-js`** | `^2.120.0`（`2.120.0`） | https://supabase.com/docs/reference/javascript | MIT | Supabase PostgreSQL / Auth / Storage / RPC 客戶端 SDK | `NFR-010`, `NFR-002`, `NFR-003` |
| **Supabase Platform**（PostgreSQL 15+ / GoTrue Auth / Storage / `pg_cron`） | Managed Cloud / Local PG 17 | https://supabase.com | PostgreSQL / MIT / Apache-2.0 | 託管與本地資料庫、bcrypt(cost=10) 密碼認證、圖片儲存與每 30 秒到期排程 | `NFR-002`, `NFR-003`, `NFR-004`, `NFR-006`, `NFR-010`, `BR-003`, `BR-005` |
| **`sharp`** | `^0.35.6`（`0.35.6`） | https://sharp.pixelplumbing.com | Apache-2.0 | 伺服器端圖片實際解碼驗證（檢查可解讀性與 JPEG/PNG/WebP 真實格式） | `NFR-007`, `FR-008`, `FR-017`, `FR-018` |
| **`resend`**（主選）／**`nodemailer`**（備選） | `^6.43.2` / `^10.6.6`（`6.43.2` / `10.6.6`） | https://resend.com / https://nodemailer.com | MIT / MIT-0 | 註冊 Email 驗證信寄送 Adapter（封裝於 `EmailGateway` 介面之後） | `FR-003` |
| **`vitest`** | `^5.1.2`（`5.1.2`） | https://vitest.dev | MIT | 單元測試與回歸測試執行框架（與 `validation/design-review` 一致） | 品質驗證、Issue #36 |
| **`@nuxt/test-utils`** | `^4.5.0`（`4.5.0`） | https://nuxt.com/docs/getting-started/testing | MIT | Nuxt 元件與 Nitro API 整合測試工具 | 品質驗證、Issue #36 |
| **`@nuxt/eslint`** | `^1.17.0`（`1.17.0`） | https://eslint.nuxt.com | MIT | TypeScript 與 Nuxt 程式碼風格與靜態檢查 | 程式碼品質與維護性 |

> **Issue #36 相容性驗證與版本修訂紀錄（依 `AGENTS.md §1` 保留原 `v1.1` 設計範圍）**：
> - **實機相容性驗證**：已透過 `pnpm-lock.yaml` 鎖定實際解析版本：(1) `zod@4.6.7` 與 `@nuxt/ui@4.13.2`（`UForm` Standard Schema）相容；(2) `typescript@5.9.3` 滿足 `@nuxt/eslint@1.17.0`（`@typescript-eslint/parser@8.75.0` 要求 `<6.1.0`）與 `vue-tsc@3.4.1`；(3) `vitest@5.1.2` 與 `@nuxt/test-utils@4.5.0`、`@stryker-mutator/vitest-runner@10.1.1` 相容並通過變異測試實測。前後端及 CI 統一使用相同 `pnpm-lock.yaml`。
> - **主版號修訂理由（原 `v1.1` 目標範圍 → `#36` 經人類核准之最新相容版本）**：
>   - `pinia`（原 `^2.x`）與 `@pinia/nuxt`（原 `^3.x`）→ `^4.1.0` / `^1.0.3`：`@pinia/nuxt@1.0.3` 針對 `@nuxt/kit@^4.6.0`（對應 Nuxt 4.7）重置主版號為 `1.x` 並要求 `pinia@^4.1.0`。
>   - `vitest`（原 `^2.x / ^3.x`）與 `@nuxt/test-utils`（原 `^3.x / ^4.x`）→ `^5.1.2` / `^4.5.0`：`@nuxt/test-utils@4.5.0` 要求 `vitest ^4.0.2 || ^5.0.0`，採用 `5.1.2` 與 `validation/design-review` 保持一致。
>   - `sharp`（原 `^0.33.x / ^0.34.x`）、`resend`（原 `^4.x`）、`nodemailer`（原 `^6.x`）→ `^0.35.6`、`^6.43.2`、`^10.6.6`：對齊 Node 22/24/26 支援且皆維持既有介面契約（`nodemailer@10` 亦內建完整 TypeScript 型別）。

#### 5.1.1 開發與驗證工具直接依賴（Issue #36 人類確認核准）

為落實 Issue #36 之靜態檢查、型別檢查、整合測試、Coverage、Mutation Testing 與本地 Supabase 開發環境，依 [AGENTS.md](../../../AGENTS.md) 第 1 節經人類確認新增以下 `devDependencies`：

| 套件名稱 | 鎖定版本 | 授權條款 | 用途說明 | 對應依據 |
| :--- | :--- | :--- | :--- | :--- |
| **`eslint`** | `10.16.0` | MIT | `@nuxt/eslint` 必要 Peer Dependency | Issue #36（CI Lint） |
| **`vue-tsc`** | `3.4.1` | MIT | `nuxt typecheck` 必要 TypeScript／Vue 型別檢查工具 | Issue #36（CI Typecheck） |
| **`@vue/test-utils`** / **`happy-dom`** | `2.6.0` / `21.0.4` | MIT | `@nuxt/test-utils` Nuxt 整合測試環境必要 Peer Dependencies | Issue #36（整合測試） |
| **`@vitest/coverage-v8`** | `5.1.2` | MIT | Vitest v8 程式碼覆蓋率報告工具 | Issue #36、`AGENTS.md` §5 |
| **`@stryker-mutator/core`** / **`@stryker-mutator/vitest-runner`** | `10.1.1` | Apache-2.0 | Mutation Testing 框架與 Vitest Runner（比較人工／AI 測試品質） | Issue #36、`AGENTS.md` §5 |
| **`supabase`** | `3.6.0` | MIT | 本地 Supabase 啟動、Migration 管理與型別產生 CLI | Issue #36（本地 DB 環境） |

### 5.2 SOUP 風險控管與相依治理

1. **版本鎖定與 `pnpm` 相依修補**：實作階段統一採 `pnpm@11.0.5` 並透過 `pnpm-lock.yaml` 鎖定確切版本納入 Git 版控，避免建置漂移；另於 `pnpm-workspace.yaml` 明確記錄兩項經核實之相依組態：(a) `packageExtensions` 為 `@nuxtjs/supabase@^2.1.0` 補宣告 `h3: '^1.15.11'`（因上游未宣告 `h3` 依賴，於 `pnpm` 嚴格解析下會誤抓 `h3@2.0.8`，導致 Nitro 2.14 SSR 讀取 Cookie 時拋出 `TypeError`）；(b) `allowBuilds` 僅放行 `esbuild` 與 `vue-demi` 之必要安裝腳本。
2. **依賴反轉隔離（`DD-03` 與 [ADR-0001](../../decisions/0001-pragmatic-hexagonal-vsa.md)）**：針對多實作（`resend`/`nodemailer`、外部書目 API）與跨 I/O／非決定性測試邊界（`supabase-js` Repository、Storage、Audit、Clock）維持介面／結構型別隔離；依 `ADR-0001` 寬鬆 Hexagonal 原則，僅有單一實作且無抽換需求之元件（如 `sharp` 影像解碼）不強制多包一層介面，待出現第二實作時再抽出抽象。
3. **密碼雜湊合規驗證（`NFR-004`）**：Supabase Auth（GoTrue）預設採用 `golang.org/x/crypto/bcrypt` 預設 cost factor = 10（`$2a$10$` / `$2b$10$`），符合 `cost factor ≥ 10` 之要求；實作階段將抽查 `auth.users.encrypted_password` 前綴以留存驗收證據。

---

## 6. Critical Requirements（關鍵需求總表）

下表彙整 [SRS.md](../../SRS.md) 中對系統**資料一致性、資訊安全、個資隱私與時間邊界**具高度嚴格性之關鍵需求，並標明其主責模組、架構防護機制與對應驗證方向：

| 需求編號 | 關鍵需求摘要 | 主責／協作模組 | 架構層防護機制 | 驗證方式 |
| :--- | :--- | :--- | :--- | :--- |
| **`NFR-002`** | 訂單狀態僅能依已確認之 6 狀態流程轉移，管理員亦不可跳過流程 | `order`, `after-sales`, `admin` | 純函式 `OrderStateMachine` 驗證＋PostgreSQL RPC 檢查前置狀態；管理後台不提供任意改狀態端點 | 狀態機單元測試覆蓋所有合法與非法轉移 |
| **`NFR-003` / `BR-002`** | 同一刊登並發下單僅允許一位成功，防止重複售出 | `order`, `listing` | PostgreSQL RPC Transaction 內對 `listings` 執行 `SELECT ... FOR UPDATE` 原子鎖定並檢核 `status = 'ACTIVE'` | 並發下單整合測試：僅 1 筆建單，其餘回傳失敗提示 |
| **`NFR-004`** | 密碼須以 bcrypt（cost factor ≥ 10）雜湊保存 | `account`, `shared-infra` | 採用 Supabase Auth（GoTrue）預設 bcrypt cost = 10 | 檢驗 `auth.users` 雜湊前綴為 `$2a$10$` / `$2b$10$` 以上 |
| **`FR-003`** | 未驗證帳號可登入與瀏覽，但不可建立刊登與下單；註冊後 Email 不可修改 | `account`, `listing`, `order`, `shared-infra` | 混合式驗證架構（`DD-04`）：GoTrue 允許登入 + 應用層 `is_email_verified` + `requireVerifiedUser` Guard；不提供修改 Email API，並以 `auth.users` `BEFORE UPDATE` Trigger 封鎖直呼 `PUT /auth/v1/user`（附 Server-Only HttpOnly 備案） | 權限守衛測試＋直呼 Supabase Auth API 修改 Email 拒絕測試 |
| **`NFR-005`** | 管理後台嚴格實施 RBAC，一般買賣家無法存取後台；交易與刊登操作限本人 | `admin`, `account`, `shared-infra` | 雙 Client 分層（`User Client` + RLS 保護一般讀取；`Service Role Client` 僅限經 `requireAdmin`/`requireAuth` 守衛與 `actorId` 檢核之受控寫入 RPC）＋表層 RLS 禁寫與 RPC `REVOKE EXECUTE` 封鎖前端繞過 | 越權存取（403）測試＋前端憑 JWT 直寫表與直呼 RPC 拒絕測試 |
| **`NFR-006`** | 後台所有管理操作與查閱收件個資須留存稽核日誌，僅管理員可查且永久保留 | `admin`, `shared-infra` | 交易內 `append_audit_log`、顯式收件資訊查閱用 `AuditLogService.record`，後台讀取 RPC 重驗管理員 | 操作後查詢 `audit_logs` 驗證欄位完整與不可竄改 |
| **`NFR-007`** | 上傳圖片僅接受 JPEG／PNG／WebP、≤ 5 MB，且須可正常解讀為圖片 | `shared-infra`, `listing`, `after-sales` | 伺服器端檔案大小檢查 + `sharp` 實際解碼並比對真實格式後始得寫入 Storage | 偽造副檔名、損毀檔案與超額大小測試 |
| **`NFR-009` / `BR-011`** | 收件資訊僅於待出貨／運送中／待確認收貨提供賣家，其餘狀態隱藏；管理員查閱須留紀錄 | `order`, `admin` | Server 端依「角色 × 訂單狀態」動態過濾回傳 DTO；管理員走專用稽核查閱端點 | 不同角色與各訂單狀態之 API 回應遮罩測試 |
| **`BR-003` / `BR-005` / `BR-012`** | 滿期限即拒絕操作，到期後 60 秒內完成自動取消／自動完成；已開始階段不受期限調整影響 | `order`, `admin`, `shared-infra` | 階段開始快照期限 + API 與 RPC 均比對 `receivedAt < deadline` + `pg_cron` 每 30 秒原子結轉（`DD-04`） | 邊界時間單元測試（`now === deadline`）與排程函式測試 |
| **`FR-024`** | 有未結束訂單或爭議不得刪帳；刪帳後刪除憑證與個人檔案，既有評價署名「已刪除使用者」 | `account`, `order`, `after-sales` | 刪帳前原子檢核未結訂單與未結爭議；刪除認證與檔案資料並將歷史評價顯示名稱去識別化，不連帶刪除訂單 | 刪帳前置阻擋與去識別化保留測試 |
