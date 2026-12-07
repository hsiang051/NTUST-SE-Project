# SDS-MOD-03：瀏覽與搜尋模組（Browse Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-03` |
| 所屬模組 | 瀏覽與搜尋模組（`browse`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/pages/index.vue`, `app/pages/books/`, `app/components/browse/`, `server/api/books/`, `server/modules/browse/`, `tests/unit/browse/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./browse_class_diagram.mmd`、`./browse_search_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組提供公開唯讀的書籍探索功能：支援依書名、作者、ISBN 模糊搜尋，依 12 項分類與價格區間交集篩選，以及顯示書籍詳情頁與該書目下所有「上架中（`ACTIVE`）」刊登清單。訪客與未驗證會員皆可完整使用。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 不包含站內訊息提問（`FR-025`）、收藏（`FR-026`）與指定書籍上架通知（`FR-027`）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-009`** | 依書名、作者、ISBN 搜尋書籍，採模糊比對（關鍵字包含即匹配），不區分大小寫 | 主責 |
| **`FR-010`** | 依 12 項預設分類與最低價／最高價篩選（留空表示不限）；搜尋與篩選同時使用取交集 | 主責 |
| **`FR-011`** | 書籍頁顯示書目資料（書名、作者、出版社、版次、分類、封面）及該書目下所有 `ACTIVE` 刊登（賣家暱稱、價格、書況、照片、賣家平均評價） | 主責 |
| **`NFR-001`** | 響應式網站介面，手機與電腦瀏覽、搜尋與篩選可正常操作無明顯錯位 | 與 `shared-infra` 協作 |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段依 server/modules/browse/ 結構填寫 Service / Repository 與前端篩選 Store 職責 -->

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `BrowseService` | `server/modules/browse/browse.service.ts` | `TBD` | `TBD` |
| `BrowseRepository` | `server/modules/browse/browse.repository.ts` | `TBD` | `TBD` |

> **類別圖預留區**：`TBD`（建立 `./browse_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊搜尋與交集篩選查詢邏輯、書籍頁聚合查詢流程與同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. 關鍵字模糊搜尋（書名／作者／ISBN）與分類／價格區間交集篩選（`FR-009`, `FR-010`） — `TBD`
2. 書籍詳情頁與上架中（`ACTIVE`）刊登清單查詢（`FR-011`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫完整 HTTP Endpoint、Query Parameters、Zod Schema 與回傳 DTO -->

### 4.1 REST API Endpoints（`server/api/books/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | Public（訪客可讀） | `shared/schemas/browse.schema.ts` | `TBD` | `FR-009`～`FR-011` |

### 4.2 公開 Service 介面與錯誤碼

- **公開 Service 方法**：`TBD`
- **錯誤碼與訊息清單**：`TBD`

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充公開唯讀端點防 SQL Injection（參數化查詢）與僅回傳公開賣家欄位（暱稱、平均評價），絕不回傳 Email 或非 ACTIVE 刊登 -->

- **公開資料最小化**：`TBD`（賣家資訊僅回傳暱稱與平均評價，符合 `FR-004`）
- **其他非適用法規資安條款**：醫療器材資安條款標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫查詢索引策略（如書名/作者/ISBN 檢索索引、category 與 active 刊登價格索引） -->

- **查詢檢視與索引**：`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-009` | `TBD` | `TBD` |
| `FR-010` | `TBD` | `TBD` |
| `FR-011` | `TBD` | `TBD` |
| `NFR-001` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/browse/*.spec.ts 測試案例（銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-BRW-01` | `TBD` | `TBD` | `TBD` |
