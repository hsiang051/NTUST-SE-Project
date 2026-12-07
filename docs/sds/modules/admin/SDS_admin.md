# SDS-MOD-06：後台管理模組（Admin Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-06` |
| 所屬模組 | 後台管理模組（`admin`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/pages/admin/`, `app/components/admin/`, `server/api/admin/`, `server/modules/admin/`, `tests/unit/admin/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./admin_class_diagram.mmd`、`./admin_audit_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組提供平台管理員（`SystemRole.ADMIN`）專屬之後台管理功能，涵蓋使用者管理、刊登管理、訂單查閱（不可越權變更狀態）、爭議審閱與裁決、交易與評價期限調整，以及後台操作與收件個資查閱之永久稽核日誌查詢。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 管理員不可直接跳過或任意修改訂單狀態（`FR-022`, `NFR-002`）。
> - 本次 MVP 不納入獨立檢舉受理佇列（保留違規刊登強制下架 `FR-021`）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-020`** | 使用者管理：查看列表與個別詳情、停用帳號、恢復帳號 | 主責（協作 `account`） |
| **`FR-021`** | 刊登管理：查看所有刊登、強制下架違規刊登 | 主責（協作 `listing`） |
| **`FR-022`** | 訂單管理：查看所有訂單與詳情；不可直接變更訂單狀態，須透過正常流程或爭議裁決 | 主責（協作 `order`） |
| **`FR-023`** | 爭議管理：查看所有爭議案件、詳情與雙方證據、執行裁決（買家有理／賣家有理） | 主責（協作 `after-sales`） |
| **`FR-028`** | 調整出貨、收貨確認及評價期限（整數小時 1～720 含邊界；不合法輸入拒絕且維持原值） | 主責 |
| **`BR-012`** | 期限調整僅影響尚未開始計時之階段，已開始階段不受影響 | 主責 |
| **`NFR-002`** | 管理員亦不可跳過訂單狀態流程 | 主責 |
| **`NFR-005`** | 管理後台 RBAC 控制：買家／賣家無權存取，僅預設或既有管理員指定之管理員可存取 | 主責（協作 `shared-infra`） |
| **`NFR-006`** | 記錄所有後台異動操作與處理訂單／爭議時查閱收件資訊之行為；欄位含時間、操作者 ID、操作類型、對象 ID、前後狀態、備註；僅管理員可查且永久保留 | 主責（寫入委派 `shared-infra`） |
| **`NFR-009`** | 管理員僅於處理訂單或爭議時可查閱收件資訊，且強制留存查閱紀錄 | 主責 |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段依 server/modules/admin/ 結構填寫 Service / Policy / Repository 職責 -->

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `AdminService` | `server/modules/admin/admin.service.ts` | `TBD` | `TBD` |
| `AdminPolicy` | `server/modules/admin/admin.policy.ts` | `TBD` | `TBD` |
| `AdminRepository` | `server/modules/admin/admin.repository.ts` | `TBD` | `TBD` |

> **類別圖預留區**：`TBD`（建立 `./admin_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊各管理操作與強制稽核寫入流程及同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. 使用者停用／恢復與稽核記錄（`FR-020`, `NFR-006`） — `TBD`
2. 違規刊登強制下架與稽核記錄（`FR-021`, `NFR-006`） — `TBD`
3. 訂單詳情查閱與「顯式觸發查閱收件資訊並寫入稽核」（`FR-022`, `NFR-006`, `NFR-009`） — `TBD`
4. 爭議審閱與執行裁決（`FR-023`, `FR-018`, `NFR-006`） — `TBD`
5. 交易期限調整檢核（1～720 整數小時）與修改前後值記錄（`FR-028`, `BR-012`, `NFR-006`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫完整 HTTP Endpoint、Service 方法簽章、Zod Schema 與錯誤碼 -->

### 4.1 REST API Endpoints（`server/api/admin/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | `requireAdmin` | `shared/schemas/admin.schema.ts` | `TBD` | `FR-020`～`FR-023`, `FR-028`, `NFR-006` |

### 4.2 公開 Service 介面與錯誤碼

- **公開 Service 方法**：`TBD`
- **錯誤碼與訊息清單**：`TBD`

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充管理員 RBAC 雙重防線（Nitro requireAdmin + DB RLS）、稽核日誌防竄改（禁止 UPDATE/DELETE） -->

- **RBAC 與稽核不可變性**：`TBD`
- **其他非適用法規資安條款**：醫療器材資安條款標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫 system_settings（交易期限表）與 audit_logs 查詢索引與 RLS 設計 -->

- **資料表與約束**：`TBD`
- **RLS Policy / RPC**：`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-020` | `TBD` | `TBD` |
| `FR-021` | `TBD` | `TBD` |
| `FR-022` | `TBD` | `TBD` |
| `FR-023` | `TBD` | `TBD` |
| `FR-028` | `TBD` | `TBD` |
| `BR-012` | `TBD` | `TBD` |
| `NFR-002` | `TBD` | `TBD` |
| `NFR-005` | `TBD` | `TBD` |
| `NFR-006` | `TBD` | `TBD` |
| `NFR-009` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/admin/*.spec.ts 測試案例（重點：非管理員 403、期限邊界 0/1/720/721/小數拒絕、查閱個資必寫稽核；銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-ADM-01` | `TBD` | `TBD` | `TBD` |
