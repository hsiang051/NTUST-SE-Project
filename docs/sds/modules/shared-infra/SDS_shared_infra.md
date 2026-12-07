# SDS-MOD-07：跨模組共用基礎設施模組（Shared Infrastructure Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-07` |
| 所屬模組 | 跨模組共用基礎設施模組（`shared-infra`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/layouts/`, `app/components/common/`, `app/middleware/`, `server/middleware/`, `server/utils/`, `server/modules/shared-infra/`, `shared/`, `supabase/`, `tests/unit/shared-infra/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./shared_infra_class_diagram.mmd`、`./image_upload_sequence.mmd`、`./cron_expiry_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組封裝所有跨業務模組共用之技術基礎設施與外部服務 Adapter（遵循 `DD-03` DIP 依賴反轉原則），提供穩定、可替換、易於單元測試的共用介面給 6 大業務模組使用，涵蓋：圖片解碼驗證與 Storage 上傳、交易型寄信抽象、外部 ISBN 書目查詢抽象、永久稽核寫入服務、`pg_cron` 逾期訂單排程與 `Asia/Taipei` 時間邊界工具、Auth／Verified／RBAC 伺服器守衛、統一錯誤處理與全域 RWD Layout。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`NFR-001`** | 全域響應式版型（`@nuxt/ui` v4 + Tailwind CSS）與共用 UI 元件、`Asia/Taipei` 時間顯示格式化 | 共用層主責 |
| **`NFR-004`** | Supabase Auth 伺服器端連線封裝（GoTrue bcrypt cost = 10）與 Session 驗證中介層 | 共用層主責 |
| **`NFR-005`** | 統一 Auth / Verified / RBAC 伺服器守衛（`requireAuth`, `requireVerifiedUser`, `requireAdmin`）與 Supabase RLS 基礎框架 | 共用層主責 |
| **`NFR-006`** | 共用 `AuditLogService` 永久寫入介面（記錄時間、操作者、類型、對象、前後狀態、備註） | 共用層主責 |
| **`NFR-007`** | 共用 `ImageUploadService`：檢核 JPEG/PNG/WebP、≤5 MB，並以 `sharp` 實際解碼驗證後上傳至 Supabase Storage | 主責（供 `listing`、`after-sales` 使用） |
| **`NFR-010`** | TypeScript + Nuxt 4 + Supabase 專案核心設定、共用 `shared/` 契約與統一 `AppError` 錯誤處理 | 共用層主責 |
| **`BR-003` / `BR-005`** | `pg_cron` 每 30 秒逾期自動取消／自動完成排程函式與共用 `DeadlineClock` 時間邊界判斷工具 | 排程與時間工具主責 |
| **`FR-003`** | `EmailGateway` 抽象介面與 `Resend`（主選）／`Nodemailer`（備選）寄信 Adapter | 基礎設施 Adapter |
| **`FR-006`** | `ExternalBookClient` 抽象介面與 Google Books API / Open Library API 查詢 Adapter | 基礎設施 Adapter |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段填寫各共用 Port Interface 與 Adapter 實作類別設計 -->

| 元件／介面名稱 | 檔案路徑 | 職責說明 | 依賴之 SOUP |
| :--- | :--- | :--- | :--- |
| `SupabaseClientProvider`（區分 `userClient` 與 `serviceRoleClient`） | `server/modules/shared-infra/supabase.client.ts` | `TBD`（依最小權限分流 `serverSupabaseClient` 與 `serverSupabaseServiceRole`） | `@nuxtjs/supabase`, `@supabase/supabase-js` |
| `ImageUploadService` / `SharpImageValidator` | `server/modules/shared-infra/image-validator.adapter.ts` | `TBD` | `sharp`, Supabase Storage |
| `EmailGateway`（`Resend` / `Nodemailer`） | `server/modules/shared-infra/email.gateway.ts` | `TBD` | `resend` / `nodemailer` |
| `ExternalBookClient` | `server/modules/shared-infra/external-book.client.ts` | `TBD` | Google Books API / Open Library API |
| `AuditLogService` | `server/modules/shared-infra/audit-log.service.ts` | `TBD` | Supabase PostgreSQL |
| `DeadlineClock` & `pg_cron` SQL | `server/modules/shared-infra/deadline-clock.ts`, `supabase/migrations/` | `TBD` | PostgreSQL `pg_cron` |
| `ServerGuards` & `AppError` | `server/utils/` | `TBD` | Nitro / Zod |

> **類別圖預留區**：`TBD`（建立 `./shared_infra_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊關鍵基礎設施流程與同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. 圖片上傳、大小檢查、`sharp` 實際解碼驗證與 Storage 寫入（`NFR-007`） — `TBD`
2. `pg_cron` 每 30 秒批次掃描逾期未出貨與逾期未確認訂單之原子結轉（`BR-003`, `BR-005`） — `TBD`
3. 外部 ISBN API 查詢、逾時處理與 Google Books / Open Library 降級策略（`FR-006`） — `TBD`
4. 請求認證、已驗證狀態與管理員 RBAC 中介層管線（`FR-003`, `NFR-005`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫共用上傳端點（server/api/uploads/）與各 Port TypeScript Interface 簽章 -->

### 4.1 共用 REST API Endpoints（`server/api/uploads/`）

| Method | Path | 權限守衛 | Input | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | `requireVerifiedUser` / `requireAuth` | `multipart/form-data` | `TBD` | `NFR-007` |

### 4.2 跨模組 Port 介面與統一錯誤碼

- **Port Interface 簽章**（`EmailGateway`, `ExternalBookClient`, `ImageValidator`, `AuditLogService`, `DeadlineClock`）：`TBD`
- **全域錯誤碼對照表**：`TBD`

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充 Supabase User Client vs Service Role Client 分流規則、Service Role Key 隔離、Storage Bucket 存取政策、外部 API 金鑰管理與防偽造圖片檔機制 -->

- **金鑰、Client 分層與環境變數隔離**：`TBD`
- **Storage Bucket 權限策略**：`TBD`
- **其他非適用法規資安條款**：醫療器材資安條款標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫 audit_logs 表結構（僅允許 INSERT 與 ADMIN SELECT）、pg_cron 註冊腳本、ALTER DEFAULT PRIVILEGES 與 RPC REVOKE EXECUTE FROM PUBLIC/anon/authenticated 基準 Migration -->

- **共用資料表、權限撤銷（`REVOKE EXECUTE`）與 `pg_cron` 排程 SQL**：`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `NFR-001` | `TBD` | `TBD` |
| `NFR-004` | `TBD` | `TBD` |
| `NFR-005` | `TBD` | `TBD` |
| `NFR-006` | `TBD` | `TBD` |
| `NFR-007` | `TBD` | `TBD` |
| `NFR-010` | `TBD` | `TBD` |
| `BR-003` | `TBD` | `TBD` |
| `BR-005` | `TBD` | `TBD` |
| `FR-003` | `TBD` | `TBD` |
| `FR-006` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/shared-infra/*.spec.ts 測試案例（重點：sharp 拒絕偽造副檔名/超 5MB/損毀圖檔、DeadlineClock 邊界判定；銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-INF-01` | `TBD` | `TBD` | `TBD` |
