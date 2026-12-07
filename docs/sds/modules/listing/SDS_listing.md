# SDS-MOD-02：書籍與刊登管理模組（Listing Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-02` |
| 所屬模組 | 書籍與刊登管理模組（`listing`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/pages/listings/`, `app/components/listing/`, `server/api/books/`, `server/api/listings/`, `server/modules/listing/`, `tests/unit/listing/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./listing_class_diagram.mmd`、`./listing_publish_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組負責書目（`Book`）建立與去重（含透過 ISBN 查詢外部 API 或手動填寫），以及賣家實體書刊登（`Listing`）之建立、編輯、下架與取消後手動重新上架管理。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 不辨識不同刊登是否為同一本實體書（`BR-001`）。
> - 不做自動實拍圖片辨識、不設管理員逐筆預審，且本次排除獨立檢舉受理功能（Q-016）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-005`** | 賣家建立、編輯、上架、下架刊登；狀態為 `ACTIVE / LOCKED / SOLD / INACTIVE`；`LOCKED` 與 `SOLD` 不可編輯；`INACTIVE` 經確認在庫、更新書況與檢核後可手動重上架 | 主責 |
| **`FR-006`** | 輸入 ISBN 透過外部 API（Google Books API 或 Open Library API）帶入書名、作者、出版社與封面；查無資料提示手動填寫 | 主責（外部呼叫委派 `shared-infra`） |
| **`FR-007`** | 手動填寫書目（書名、作者、12 項預設分類必填；ISBN、出版社、版次、封面選填；符合字數與 ISBN-10/13 格式限制） | 主責 |
| **`FR-008`** | 每筆刊登必填 1～5 張實拍照片與賣家實拍聲明，於建立送出與上架時檢核 | 主責 |
| **`BR-001`** | 一筆刊登代表一本實體書 | 主責 |
| **`BR-010`** | `Book` 與 `Listing` 分開保存；有 ISBN 以 ISBN 去重，無 ISBN 不自動去重，不同版次視為不同書目 | 主責 |
| **`BR-013`** | 訂單取消後刊登轉 `INACTIVE`，須由賣家手動確認在庫、更新書況並通過檢核後方可重新上架 | 協作（與 `order`） |
| **`NFR-007`** | 上傳圖片須檢查格式（JPEG/PNG/WebP）、大小（≤5 MB）與實圖解碼 | 委派 `shared-infra` |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段依 server/modules/listing/ 結構填寫 Service / Policy / Repository 職責與內部互動 -->

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `ListingService` | `server/modules/listing/listing.service.ts` | `TBD` | `TBD` |
| `ListingPolicy` | `server/modules/listing/listing.policy.ts` | `TBD` | `TBD` |
| `ListingRepository` | `server/modules/listing/listing.repository.ts` | `TBD` | `TBD` |

> **類別圖預留區**：`TBD`（建立 `./listing_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊各核心流程步驟與同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. ISBN 外部書目查詢與查無資料降級流程（`FR-006`） — `TBD`
2. 書目去重與建立規則（`FR-007`, `BR-010`） — `TBD`
3. 建立刊登、圖片驗證（1～5 張 + 實拍聲明）與狀態初始化（`FR-005`, `FR-008`） — `TBD`
4. 編輯、手動下架與取消後手動重新上架檢核（`FR-005`, `BR-013`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫完整 HTTP Endpoint、Service 方法簽章、Zod Schema 與錯誤碼 -->

### 4.1 REST API Endpoints（`server/api/books/` & `server/api/listings/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | `requireVerifiedUser` / Owner | `shared/schemas/listing.schema.ts` | `TBD` | `FR-005`～`FR-008` |

### 4.2 公開 Service 介面與錯誤碼

- **公開 Service 方法**：`TBD`
- **錯誤碼與訊息清單**：`TBD`

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充未驗證使用者阻擋（FR-003）、賣家擁有權檢核（僅限本人刊登）、照片驗證委派 -->

- **權限與擁有權檢核**：`TBD`（未驗證帳號與停用帳號禁止建立或上架刊登）
- **其他非適用法規資安條款**：醫療器材資安條款標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫 books / listings / listing_photos 資料表欄位、約束、價格 NT$1~100,000 檢查、索引與 RLS -->

- **資料表與約束**：`TBD`
- **RLS Policy / RPC**：`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-005` | `TBD` | `TBD` |
| `FR-006` | `TBD` | `TBD` |
| `FR-007` | `TBD` | `TBD` |
| `FR-008` | `TBD` | `TBD` |
| `BR-001` | `TBD` | `TBD` |
| `BR-010` | `TBD` | `TBD` |
| `BR-013` | `TBD` | `TBD` |
| `NFR-007` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/listing/*.spec.ts 測試案例（銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-LST-01` | `TBD` | `TBD` | `TBD` |
