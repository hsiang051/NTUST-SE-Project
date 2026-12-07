# SDS-MOD-05：售後（爭議與評價）模組（After-Sales Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-05` |
| 所屬模組 | 售後（爭議與評價）模組（`after-sales`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/pages/orders/`, `app/components/after-sales/`, `server/api/disputes/`, `server/api/reviews/`, `server/modules/after-sales/`, `tests/unit/after-sales/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./after_sales_class_diagram.mmd`、`./dispute_adjudication_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組負責交易售後兩大核心能力：
1. **書況不符爭議處理**：買家於待確認收貨期限內提出爭議並舉證、賣家提交回應與外部對話截圖、與管理員裁決結果串接訂單／刊登最終狀態。
2. **雙向交易評價**：訂單完成後於評價期限內提供買賣雙方各評一次、不可修改刪除，並即時更新被評價者之公開平均評價。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 爭議原因僅限「書況不符」，裁決結果僅兩種，MVP 不設強制裁決期限（Q-008）。
> - 不依賴站內訊息，改採外部對話截圖作為訊息證據（Q-003）。
> - 已取消訂單不可評價（`BR-009`）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-017`** | 買家於 `PENDING_CONFIRMATION` 且確認期限前，以「書況不符」提出爭議（上傳 ≥1 張照片＋文字說明），訂單轉 `DISPUTED` 並暫停自動完成 | 主責（協作 `order`） |
| **`FR-018`** | 賣家於爭議中上傳照片／外部對話截圖與文字回應；買賣雙方與管理員可查證據；裁決僅買家有理（轉 `CANCELLED`／刊登 `INACTIVE`）或賣家有理（轉 `COMPLETED`／刊登 `SOLD`） | 主責（裁決由 `admin` 觸發） |
| **`FR-019`** | 訂單完成後評價期限內（預設 336h）雙向互評；每方每筆限 1 次、不可修改刪除；1～5 整數星等、文字選填 ≤500 字；送出即公開；平均評價四捨五入至小數一位 | 主責 |
| **`BR-006`** | 僅限 `PENDING_CONFIRMATION` 狀態可提出爭議 | 主責 |
| **`BR-007`** | 爭議依照片、文字與外部對話截圖裁決，原因僅限「書況不符」 | 主責 |
| **`BR-008`** | 裁決結果僅「買家有理」與「賣家有理」兩種 | 主責 |
| **`BR-009`** | 僅訂單完成後於評價期限內可互評；已取消不可評；滿期限拒絕評價 | 主責 |
| **`NFR-002`** | 爭議提出與裁決嚴格遵循合法訂單狀態轉移 | 與 `order` 協作 |
| **`NFR-007`** | 爭議照片與對話截圖格式／大小／實圖解碼檢核 | 委派 `shared-infra` |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段依 server/modules/after-sales/ 結構填寫 DisputeService / ReviewService / Policy / Repository 職責 -->

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `DisputeService` | `server/modules/after-sales/dispute.service.ts` | `TBD` | `TBD` |
| `ReviewService` | `server/modules/after-sales/review.service.ts` | `TBD` | `TBD` |
| `AfterSalesPolicy` | `server/modules/after-sales/after-sales.policy.ts` | `TBD` | `TBD` |
| `AfterSalesRepository` | `server/modules/after-sales/after-sales.repository.ts` | `TBD` | `TBD` |

> **類別圖預留區**：`TBD`（建立 `./after_sales_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊各核心流程步驟、平均評價重算公式與同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. 買家提出書況不符爭議並將訂單轉入 `DISPUTED`（隱藏賣家收件個資、暫停自動完成）（`FR-017`, `BR-006`） — `TBD`
2. 賣家提交爭議回應與外部對話截圖（`FR-018`, `BR-007`） — `TBD`
3. 執行爭議裁決（買家有理／賣家有理）之跨實體原子更新（`FR-018`, `BR-008`） — `TBD`
4. 雙向提交評價（唯一性與期限檢核）與平均評價算術平均（四捨五入至小數一位）（`FR-019`, `BR-009`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫完整 HTTP Endpoint、Service 方法簽章、Zod Schema 與錯誤碼 -->

### 4.1 REST API Endpoints（`server/api/disputes/` & `server/api/reviews/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | Buyer / Seller / Admin | `shared/schemas/after-sales.schema.ts` | `TBD` | `FR-017`～`FR-019` |

### 4.2 公開 Service 介面與錯誤碼

- **公開 Service 方法**：`TBD`（含供 `admin` 呼叫之裁決介面與供 `account` 刪帳查詢未結爭議介面）
- **錯誤碼與訊息清單**：`TBD`

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充爭議證據僅限買家、賣家與管理員檢視；評價防重複提交（UNIQUE(order_id, reviewer_id)）與不可修改刪除保護 -->

- **證據存取控制與不可竄改評價**：`TBD`
- **其他非適用法規資安條款**：醫療器材資安條款標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫 disputes / reviews 資料表欄位、約束（如 UNIQUE(order_id, reviewer_id)、rating CHECK 1..5）、索引、RLS 與裁決 RPC -->

- **資料表與約束**：`TBD`
- **RLS Policy / RPC**：`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-017` | `TBD` | `TBD` |
| `FR-018` | `TBD` | `TBD` |
| `FR-019` | `TBD` | `TBD` |
| `BR-006` | `TBD` | `TBD` |
| `BR-007` | `TBD` | `TBD` |
| `BR-008` | `TBD` | `TBD` |
| `BR-009` | `TBD` | `TBD` |
| `NFR-002` | `TBD` | `TBD` |
| `NFR-007` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/after-sales/*.spec.ts 測試案例（重點：非待確認收貨拒提爭議、滿評價期限拒絕、平均星等四捨五入；銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-AFS-01` | `TBD` | `TBD` | `TBD` |
