# 二手書交易平台軟體設計規格書（SDS）

| 項目 | 內容 |
| :--- | :--- |
| 文件名稱 | 二手書交易平台軟體設計規格書（Software Design Specification, SDS） |
| 文件版本 | `v1.1`（實作前設計基線） |
| 制定日期 | 2026-12-10 |
| 專案方法 | Waterfall + AI |
| 依據文件 | [SRS.md](../SRS.md)（v1.0 需求基線定稿）、[UML_DIAGRAMS.md](../uml/UML_DIAGRAMS.md)（v1.2 系統分析模型） |
| 技術選型 | TypeScript + Nuxt 4 + `@nuxt/ui` v4 + Pinia + Zod 4 + Vitest + Supabase（PostgreSQL / Auth / Storage / `pg_cron`） |
| 團隊 Git Repository | https://github.com/hsiang051/NTUST-SE-Project |
| 文件狀態 | **實作前設計基線候選（待團隊 PR 審查與合併後由人類確認並標記正式基線；本版為實作前設計基線，非不可修改之最終版本，實作期間若有必要調整須依 [AGENTS.md](../../AGENTS.md) 同步更新文件並保留設計理由）** |

---

## 1. 文件導覽與章節索引

本 SDS 依 IEC 62304 SDS 範本所允許之「主架構文件＋各頂層模組獨立 SDS」多檔結構拆分，並對應課程作業 `HW5_SDS_2026_v3.pdf`（Part A & Part B）之要求進行編排。

### 1.1 架構與總體設計文件（v1.1 實作前設計基線）

| 章節 | 文件 | 內容摘要 | 狀態 |
| :--- | :--- | :--- | :--- |
| 第 1 節 | [01_introduction.md](./architecture/01_introduction.md) | 文件目的與範圍、專案與法規參考（醫療法規標註 `N/A`）、專有名詞定義 | v1.1 已對齊 |
| 第 2 節 | [02_architecture_overview.md](./architecture/02_architecture_overview.md) | Nuxt 4 + Supabase 全端分層架構、執行環境、信任邊界、7 大模組職責與 5 大核心跨模組機制 | v1.1 已對齊 |
| 第 3 節 | [03_design_decisions.md](./architecture/03_design_decisions.md) | **Design Decisions and Rationale**（`DD-01`～`DD-05`，含技術選型理由、Ch.5 設計原則與 Trade-off） | v1.1 已對齊 |
| 第 4 節 | [04_module_organization.md](./architecture/04_module_organization.md) | Nuxt 4 程式目錄結構（`app/`、`server/`、`shared/`、`supabase/`、`tests/`）、依賴規則、Migration 順序與命名慣例 | v1.1 已對齊 |
| 第 5～6 節 | [05_soup_and_critical_reqs.md](./architecture/05_soup_and_critical_reqs.md) | SOUP（第三方與開源元件清冊，含 Zod 4）與 Critical Requirements 關鍵需求總表 | v1.1 已對齊 |

### 1.2 模組細部設計規格書

六個業務模組與一個共用基礎設施模組已完成細部 SDS，涵蓋元件、流程、API、資料與權限、需求追溯及測試規劃。

| 編號 | 模組名稱 | SDS 文件 | 對應後端程式目錄 | 狀態 |
| :--- | :--- | :--- | :--- | :--- |
| `SDS-MOD-01` | 帳號與驗證模組（Account） | [SDS_account.md](./modules/account/SDS_account.md) | `server/modules/account/` | v1.1 已整合 |
| `SDS-MOD-02` | 書籍與刊登管理模組（Listing） | [SDS_listing.md](./modules/listing/SDS_listing.md) | `server/modules/listing/` | v1.1 已整合 |
| `SDS-MOD-03` | 瀏覽與搜尋模組（Browse） | [SDS_browse.md](./modules/browse/SDS_browse.md) | `server/modules/browse/` | v1.1 已整合 |
| `SDS-MOD-04` | 交易與物流履約模組（Order） | [SDS_order.md](./modules/order/SDS_order.md) | `server/modules/order/` | v1.1 已整合 |
| `SDS-MOD-05` | 售後（爭議與評價）模組（After-Sales） | [SDS_after_sales.md](./modules/after-sales/SDS_after_sales.md) | `server/modules/after-sales/` | v1.1 已整合 |
| `SDS-MOD-06` | 後台管理模組（Admin） | [SDS_admin.md](./modules/admin/SDS_admin.md) | `server/modules/admin/` | v1.1 已整合 |
| `SDS-MOD-07` | 跨模組共用基礎設施（Shared Infra） | [SDS_shared_infra.md](./modules/shared-infra/SDS_shared_infra.md) | `server/modules/shared-infra/` | v1.1 已整合 |

### 1.3 附錄

| 附錄 | 文件 | 內容摘要 | 狀態 |
| :--- | :--- | :--- | :--- |
| Part A | [part_a_integration_log.md](./appendix/part_a_integration_log.md) | 人工決議、AI 協作來源、文件驗證與後續待驗證事項 | 已記錄 |
| Appendix A | [ai_design_review_log.md](./appendix/ai_design_review_log.md) | DR-01～DR-11 人工決策、原始提示與完整輸出、After-Sales／共用契約驗證 | 已完成審查與合併（PR #33、#38～#40） |
| Appendix A-1 | [ai_design_review_account.md](./appendix/ai_design_review_account.md) | Account 模組 DR-01、DR-05 修訂與設計階段驗證紀錄 | 已合併（PR #38） |
| Appendix A-2 | [ai_design_review_order_admin.md](./appendix/ai_design_review_order_admin.md) | Order／Admin 模組 DR-02、DR-09 修訂與設計階段驗證紀錄 | 已合併（PR #39） |

---

## 2. SRS → SDS 模組需求分配總表

下表確保 [SRS.md](../SRS.md)（v1.0）中的所有功能需求（FR）、業務規則（BR）與非功能需求（NFR）皆有明確主責與協作模組，附錄記錄靜態需求追溯結果。

### 2.1 本次 MVP 納入範圍（7 大模組分配）

| 模組 | 負責之功能需求（FR） | 負責之業務規則（BR） | 負責之非功能需求（NFR） |
| :--- | :--- | :--- | :--- |
| **Account**（帳號與驗證） | `FR-001`, `FR-002`, `FR-003`, `FR-004`, `FR-024` | — | `NFR-004`, `NFR-005`（角色識別）, `NFR-008`（帳號個資） |
| **Listing**（書籍與刊登） | `FR-005`, `FR-006`, `FR-007`, `FR-008` | `BR-001`, `BR-010`, `BR-013`（手動重上架檢核） | `NFR-007`（委派 `shared-infra`） |
| **Browse**（瀏覽與搜尋） | `FR-009`, `FR-010`, `FR-011` | — | `NFR-001` |
| **Order**（交易與物流履約） | `FR-012`, `FR-013`, `FR-014`, `FR-015`, `FR-016` | `BR-002`, `BR-003`, `BR-004`, `BR-005`, `BR-011`, `BR-012`, `BR-013` | `NFR-002`, `NFR-003`, `NFR-008`, `NFR-009` |
| **After-Sales**（爭議與評價） | `FR-017`, `FR-018`, `FR-019` | `BR-006`, `BR-007`, `BR-008`, `BR-009` | `NFR-002`, `NFR-007`（委派 `shared-infra`） |
| **Admin**（後台管理） | `FR-020`, `FR-021`, `FR-022`, `FR-023`, `FR-028` | `BR-012` | `NFR-002`, `NFR-005`, `NFR-006`, `NFR-009` |
| **Shared Infra**（共用基礎設施） | `FR-003`（`EmailGateway`）, `FR-006`（`ExternalBookClient`） | `BR-003`, `BR-005`（`pg_cron` 排程與時間邊界工具） | `NFR-001`, `NFR-004`, `NFR-005`, `NFR-006`, `NFR-007`, `NFR-010` |

### 2.2 本次 MVP 明確排除項目（依 SRS v1.0 保留追溯）

為防止後續模組設計或實作發生範疇蔓延（Scope Creep），以下需求明確不納入本 SDS 設計：

- **原建議功能（Q-003 排除）**：`FR-025`（站內訊息）、`FR-026`（收藏）、`FR-027`（指定書籍上架通知）。
- **其他客戶決議排除項**：Email 修改功能（Q-010，註冊後 Email 唯讀）、獨立檢舉受理功能（Q-016，保留管理員強制下架與爭議裁決）、180 天／定期自動刪除或去識別化規則（Q-017，保留使用者主動刪帳 `FR-024`）。
- **產品定位排除項**：線上付款／金流、真實物流串接與門市查詢、原生 App、競標、以物易物、實體店面／二手書店後台、跨境交易、平台收費。

---

## 3. Diagrams as Code 規範（Ch.4 p.71）

依據課程 HW5 規範，本專案所有架構與設計圖表均遵循 **Diagrams as Code** 與 **Co-located 存放原則**：

1. **同資料夾存放（Co-located）**：每張圖之 Mermaid 原始檔（`.mmd`）必須直接存放於引用該圖的章節或模組資料夾內，**不另設全域 `diagrams/` 資料夾**。
   - 架構層圖檔：`docs/sds/architecture/system_context_architecture.mmd`、`layered_package_diagram.mmd`、`code_module_structure.mmd`。
   - 模組層圖檔：直接置於對應 `docs/sds/modules/<module>/` 下（例如 `docs/sds/modules/order/order_class_diagram.mmd`）。
2. **Markdown 同步嵌入**：每個引用 `.mmd` 的 Markdown 文件均提供指向同目錄 `.mmd` 檔的相對連結，並於文件內嵌完全一致的 ` ```mermaid ` 程式碼區塊，以便於 GitHub 直接渲染檢視。
3. **Moodle PDF / Word 匯出流程**：若繳交作業時須輸出靜態圖片嵌入 PDF／Word，可於對應資料夾執行：
   ```bash
   npx @mermaid-js/mermaid-cli -i <diagram_name>.mmd -o <diagram_name>.png
   ```
   產出之圖片檔案亦與原 `.mmd` 同資料夾管理。

---

## 4. 範本來源與授權聲明

本文件之章節骨架參考 Cyrille Michaud 所發布之 IEC 62304 Software Design Specification Template（*This Template is the property of Cyrille Michaud. License terms: http://blog.cm-dm.com/post/2011/11/04/License*），並依臺科大軟體工程課程 `HW5_SDS_2026_v3.pdf` 指導進行非醫療軟體剪裁與擴充（新增第 3 節 Design Decisions and Rationale 及附錄 AI Design Review Log）。

---

## 5. 實作前設計基線定位與正式實作階段待驗證事項

### 5.1 基線定位與 Design Review 收斂摘要

`v1.1` 整合 `v1.0`（PR #21）、AI Design Review Issues #22～#32（共 8 項接受並已於 PR #33、#38～#40 合併，3 項拒絕並保留理由；完整決策與證據見 [Appendix A](./appendix/ai_design_review_log.md)）及 Issue #34 七大模組最終整合檢查，定位為**實作前設計基線（Pre-Implementation Design Baseline）**，而非不可修改之最終版本。正式實作階段若因實際環境或測試需求發現規格差異，須依 [AGENTS.md](../../AGENTS.md) 經人工確認後同步更新相關設計文件並保留原有設計理由。

### 5.2 設計階段檢查與正式實作驗證之界線

設計階段所執行的 Mermaid 語法與圖文一致性檢查、獨立擷取之 TypeScript／Zod 4／PGlite SQL 片段驗證，以及 `validation/design-review/` 中的 DR-10 共用 ISBN 正規化驗證（33 項案例），**僅屬設計可行性與契約靜態檢核，不代表正式產品程式碼、Nitro 路由、Supabase 部署環境或跨模組整合測試已完成驗證**。所有執行期與整合行為均須於正式實作階段在真實專案與測試環境中逐項驗證。

### 5.3 正式實作階段待驗證清單（對接 #35 STS 與 #36 正式環境）

1. **資料庫 Migration 與查詢驗證**：依 [模組組織規範 §4.6](./architecture/04_module_organization.md#46-migration-相依順序) 之 `0000`～`0011` 順序於本地／CI PostgreSQL 執行完整 Migration；驗證 PostgREST 對 `books` 與 `browse_active_listings` 之關聯推斷、`books_isbn_uq` 併發 ISBN 去重與空白版次序列化補填、展示資料量下之 `EXPLAIN` 索引評估（含 `pg_trgm` 評估）、`orders`／`shipments`／`reviews` 交易一致性，以及 `submit_review_atomic` 寫入 `users.average_rating` 後跨 Account／Browse／公開評價讀取之一致性（`INT-AFS-01`、`INT-ORD-01`）。
2. **雙連線併發與鎖序實測**：驗證管理員集合鎖 `pg_advisory_xact_lock(2026, 1)` 在最後一位／兩位有效管理員情境下的自助刪帳、停用與指定管理員競態（`INT-ACC-02`）；驗證重寄驗證信 60 秒冷卻與舊 Token 消費雙連線競態（`INT-ACC-01`）；驗證並發下單 `FOR UPDATE` 防重複售出、後台停用／強制下架與賣家重上架／買家下單競態（`INT-ADM-03`），以及爭議併發裁決（`INT-ADM-05`）。
3. **權限、RLS 與防繞過實測**：驗證 `User Client` + RLS 與 `orders` 欄層 `SELECT` 隔離（買家、賣家、管理員與匿名／第三方）；驗證瀏覽器角色直寫業務表或直呼寫入／特權 RPC 遭 `REVOKE EXECUTE` 拒絕（`INT-ADM-01`）；於託管 Supabase 實測以使用者 JWT 直呼 `PUT /auth/v1/user` 確認 `trg_auth_users_immutable_email` 阻斷修改 Email（並保留 Server-Only HttpOnly BFF Session 備案）；抽查 `auth.users.encrypted_password` 符合 bcrypt cost ≥ 10；驗證 `audit_logs` 與 `reviews` 不可竄改／不可刪除保護。
4. **個資遮罩、稽核與證據簽章實測**：驗證一般後台訂單詳情零敏感欄位查詢與多狀態動態遮罩；驗證顯式收件個資查閱之伺服器核對情境、稽核寫入失敗時不可洩漏 `RecipientPiiDto`，以及 `Cache-Control: private, no-store` 回應標頭（`INT-ADM-04`）；驗證 `DisputeService.getEvidenceSignedUrl` 在授權失敗或路徑不在案件白名單時對 `StorageGateway` 呼叫次數為零，以及真實 Supabase Storage 私有桶 `dispute-evidence` 300 秒簽章存取（`INT-ADM-05`）。
5. **排程與外部整合實測**：於真實 Supabase／PostgreSQL 環境驗證 `pg_cron` 呼叫 `process_expired_orders()` 在併發與短暫鎖等待下仍符合到期後 60 秒內完成自動取消／自動完成及例外回滾行為（`BR-003`、`BR-005`）；驗證階段期限調整對已開始與未開始階段之快照隔離（`INT-ADM-06`）；驗證 `EmailGateway` 提交後寄信與重試冷卻邊界、`auth.admin.deleteUser` 失敗後維運重試機制、外部書目 API 查詢與查無資料降級提示，以及未附掛上傳圖片之清理策略。
6. **正式專案建置、路由與介面驗證**：於 `#36` 初始化正式 Nuxt 4 專案時確認 Zod 4 與表單相關依賴相容並以 lockfile 固定版本、完成 CI `lint`／`typecheck`／`test`／`build`；驗證 Nitro 靜態路由 `/api/books/isbn` 優先於動態 `/api/books/:id`（`INT-BRW-01`）與統一 HTTP 欄位錯誤映射；以實際展示用手機與電腦裝置驗證 RWD 主要操作流程（`NFR-001`、`UI-BRW-01`）；並於 `#35` STS 落實各模組單元、整合與對照測試案例。

---

## 6. 版本修訂歷程

| 版本 | 日期 | 修訂摘要 | 狀態 |
| :--- | :--- | :--- | :--- |
| `v0.1` | 2026-12-07 | 建立 SDS 總覽入口、第 1 節簡介、第 2 節系統架構總覽、第 3 節設計決策（`DD-01`～`DD-05`）、第 4 節 Nuxt 4 程式模組組織規範、第 5～6 節 SOUP 與關鍵需求總表、7 大模組 SDS 模板及 HW5 Part B 附錄模板。 | 架構層初版定稿；模組細部設計待撰寫 |
| `v0.1.1` | 2026-12-07 | 依 PR Review（`@hsiang051`）明確區分 Nitro `serverSupabaseClient`（受 RLS 約束）與 `serverSupabaseServiceRole` 權限邊界、補齊 PostgreSQL 表層 RLS 禁寫與 RPC `REVOKE EXECUTE` 規範，並新增 `auth.users` `BEFORE UPDATE` Trigger 阻斷繞過 Nitro 直呼 Supabase Auth API 修改 Email 之機制與實測備案。 | PR Review 修訂完成；模組細部設計待撰寫 |
| `v1.0` | 2026-12-07 | 整合七份模組 SDS、架構和 UML，對齊公開投影、帳號生命週期、訂單狀態、期限及稽核契約。 | Part A 已審查合併（PR #21，Tag `sds-v1.0`） |
| `v1.1` | 2026-12-10 | 整合 AI Design Review（#22～#32、PR #33、#38～#40）與 #34 七大模組最終整合檢查，修正跨模組介面、DTO、SQL／權限細節與圖文一致性，整理正式實作階段待驗證事項。 | 實作前設計基線候選（待團隊審查、合併並由人類標記正式基線） |
