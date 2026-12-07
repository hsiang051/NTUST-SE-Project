# 二手書交易平台軟體設計規格書（SDS）

| 項目 | 內容 |
| :--- | :--- |
| 文件名稱 | 二手書交易平台軟體設計規格書（Software Design Specification, SDS） |
| 文件版本 | `v1.0`（HW5 Part A Baseline） |
| 制定日期 | 2026-12-07 |
| 專案方法 | Waterfall + AI |
| 依據文件 | [SRS.md](../../SRS.md)（v1.0 需求基線定稿）、[UML_DIAGRAMS.md](../uml/UML_DIAGRAMS.md)（v1.2 系統分析模型） |
| 技術選型 | TypeScript + Nuxt 4 + `@nuxt/ui` v4 + Pinia + Zod + Vitest + Supabase（PostgreSQL / Auth / Storage / `pg_cron`） |
| 團隊 Git Repository | https://github.com/hsiang051/NTUST-SE-Project |
| 文件狀態 | **Part A 整合完成，待團隊 PR 審查與合併後確認基線提交** |

---

## 1. 文件導覽與章節索引

本 SDS 依 IEC 62304 SDS 範本所允許之「主架構文件＋各頂層模組獨立 SDS」多檔結構拆分，並對應課程作業 `HW5_SDS_2026_v3.pdf`（Part A & Part B）之要求進行編排。

### 1.1 架構與總體設計文件（本階段已完成）

| 章節 | 文件 | 內容摘要 | 狀態 |
| :--- | :--- | :--- | :--- |
| 第 1 節 | [01_introduction.md](./architecture/01_introduction.md) | 文件目的與範圍、專案與法規參考（醫療法規標註 `N/A`）、專有名詞定義 | 已完成 |
| 第 2 節 | [02_architecture_overview.md](./architecture/02_architecture_overview.md) | Nuxt 4 + Supabase 全端分層架構、執行環境、信任邊界、7 大模組職責與 5 大核心跨模組機制 | 已完成 |
| 第 3 節 | [03_design_decisions.md](./architecture/03_design_decisions.md) | **Design Decisions and Rationale**（`DD-01`～`DD-05`，含技術選型理由、Ch.5 設計原則與 Trade-off） | 已完成 |
| 第 4 節 | [04_module_organization.md](./architecture/04_module_organization.md) | Nuxt 4 程式目錄結構（`app/`、`server/`、`shared/`、`supabase/`、`tests/`）、依賴規則與命名慣例 | 已完成 |
| 第 5～6 節 | [05_soup_and_critical_reqs.md](./architecture/05_soup_and_critical_reqs.md) | SOUP（第三方與開源元件清冊）與 Critical Requirements 關鍵需求總表 | 已完成 |

### 1.2 模組細部設計規格書

六個業務模組與一個共用基礎設施模組已完成細部 SDS，涵蓋元件、流程、API、資料與權限、需求追溯及測試規劃。

| 編號 | 模組名稱 | SDS 文件 | 對應後端程式目錄 | 狀態 |
| :--- | :--- | :--- | :--- | :--- |
| `SDS-MOD-01` | 帳號與驗證模組（Account） | [SDS_account.md](./modules/account/SDS_account.md) | `server/modules/account/` | Part A 已整合 |
| `SDS-MOD-02` | 書籍與刊登管理模組（Listing） | [SDS_listing.md](./modules/listing/SDS_listing.md) | `server/modules/listing/` | Part A 已整合 |
| `SDS-MOD-03` | 瀏覽與搜尋模組（Browse） | [SDS_browse.md](./modules/browse/SDS_browse.md) | `server/modules/browse/` | Part A 已整合 |
| `SDS-MOD-04` | 交易與物流履約模組（Order） | [SDS_order.md](./modules/order/SDS_order.md) | `server/modules/order/` | Part A 已整合 |
| `SDS-MOD-05` | 售後（爭議與評價）模組（After-Sales） | [SDS_after_sales.md](./modules/after-sales/SDS_after_sales.md) | `server/modules/after-sales/` | Part A 已整合 |
| `SDS-MOD-06` | 後台管理模組（Admin） | [SDS_admin.md](./modules/admin/SDS_admin.md) | `server/modules/admin/` | Part A 已整合 |
| `SDS-MOD-07` | 跨模組共用基礎設施（Shared Infra） | [SDS_shared_infra.md](./modules/shared-infra/SDS_shared_infra.md) | `server/modules/shared-infra/` | Part A 已整合 |

### 1.3 附錄

| 附錄 | 文件 | 內容摘要 | 狀態 |
| :--- | :--- | :--- | :--- |
| Part A | [part_a_integration_log.md](./appendix/part_a_integration_log.md) | 人工決議、AI 協作來源、文件驗證與後續待驗證事項 | 已記錄 |
| Appendix A | [ai_design_review_log.md](./appendix/ai_design_review_log.md) | HW5 Part B AI Design Review Prompt、Decision Log 表格（≥8 筆、≥2 Accept / ≥2 Reject）、單元測試證據與完整 Transcript 預留區 | 模板待填寫 |

---

## 2. SRS → SDS 模組需求分配總表

下表確保 [SRS.md](../../SRS.md)（v1.0）中的所有功能需求（FR）、業務規則（BR）與非功能需求（NFR）皆有明確主責與協作模組，附錄記錄靜態需求追溯結果。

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

## 5. 版本修訂歷程

| 版本 | 日期 | 修訂摘要 | 狀態 |
| :--- | :--- | :--- | :--- |
| `v0.1` | 2026-12-07 | 建立 SDS 總覽入口、第 1 節簡介、第 2 節系統架構總覽、第 3 節設計決策（`DD-01`～`DD-05`）、第 4 節 Nuxt 4 程式模組組織規範、第 5～6 節 SOUP 與關鍵需求總表、7 大模組 SDS 模板及 HW5 Part B 附錄模板。 | 架構層初版定稿；模組細部設計待撰寫 |
| `v0.1.1` | 2026-12-07 | 依 PR Review（`@hsiang051`）明確區分 Nitro `serverSupabaseClient`（受 RLS 約束）與 `serverSupabaseServiceRole` 權限邊界、補齊 PostgreSQL 表層 RLS 禁寫與 RPC `REVOKE EXECUTE` 規範，並新增 `auth.users` `BEFORE UPDATE` Trigger 阻斷繞過 Nitro 直呼 Supabase Auth API 修改 Email 之機制與實測備案。 | PR Review 修訂完成；模組細部設計待撰寫 |
| `v1.0` | 2026-12-07 | 整合七份模組 SDS、架構和 UML，對齊公開投影、帳號生命週期、訂單狀態、期限及稽核契約。 | Part A 整合完成，待團隊審查。 |
