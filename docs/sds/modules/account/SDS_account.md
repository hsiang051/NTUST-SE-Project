# SDS-MOD-01：帳號與驗證模組（Account Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-01` |
| 所屬模組 | 帳號與驗證模組（`account`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/pages/auth/`, `app/pages/profile/`, `app/components/account/`, `server/api/auth/`, `server/modules/account/`, `tests/unit/account/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./account_class_diagram.mmd`、`./account_verification_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組負責使用者帳號生命週期管理：註冊、登入、註冊 Email 驗證、個人檔案維護（僅暱稱與密碼）以及申請刪除帳號與既有點評去識別化處理。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 不提供註冊後修改 Email 功能及其衍生重新驗證流程（Q-010）。
> - 不提供依訂單結束時間定期自動刪除個資或去識別化功能（Q-017）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-001`** | 帳號註冊：必填 Email（唯一）、密碼（≥8 字元，含英文字母與數字）、暱稱 | 主責 |
| **`FR-002`** | 以 Email 與密碼登入；失敗統一顯示「Email 或密碼不正確」 | 主責 |
| **`FR-003`** | 註冊 Email 驗證：寄送驗證連結完成驗證；未驗證可登入瀏覽，不可建立刊登與下單 | 主責（寄信委派 `shared-infra`） |
| **`FR-004`** | 個人檔案：顯示暱稱、平均評價、註冊時間、刊登數量；僅可編輯暱稱與密碼，Email 不可修改；同一帳號可兼任買賣家 | 主責 |
| **`FR-024`** | 申請刪除帳號：無未結束訂單或爭議時刪除登入憑證與個人檔案；既有評價保留並改署名「已刪除使用者」，不連帶刪除既有交易 | 主責（協作 `order`、`after-sales`） |
| **`NFR-004`** | 密碼須以 bcrypt（cost factor ≥ 10）雜湊保存 | 採用 Supabase Auth（GoTrue） |
| **`NFR-005`** | 角色識別（`SystemRole`: `MEMBER` / `ADMIN`）與本人檔案存取控制 | 與 `shared-infra` 協作 |
| **`NFR-008`** | 帳號個資最小化（僅收集 Email、暱稱、密碼，不收身分證字號、生日） | 主責 |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段依 server/modules/account/ 結構填寫 Service / Policy / Repository 職責與內部互動 -->

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `AccountService` | `server/modules/account/account.service.ts` | `TBD` | `TBD` |
| `AccountPolicy` | `server/modules/account/account.policy.ts` | `TBD` | `TBD` |
| `AccountRepository` | `server/modules/account/account.repository.ts` | `TBD` | `TBD` |

> **類別圖預留區**：`TBD`（建立 `./account_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊各核心流程步驟與同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. 註冊帳號、建立未驗證檔案與寄發單次驗證連結（`FR-001`, `FR-003`） — `TBD`
2. 驗證連結點擊檢核與開啟刊登／下單權限（`FR-003`） — `TBD`
3. 登入與個人檔案編輯（暱稱與密碼更新，密碼格式檢核）（`FR-002`, `FR-004`） — `TBD`
4. 申請刪除帳號（檢核無未結訂單與爭議 → 刪除憑證／檔案 → 歷史評價改署名「已刪除使用者」）（`FR-024`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫完整 HTTP Endpoint、Service 方法簽章、Zod Schema 與錯誤碼 -->

### 4.1 REST API Endpoints（`server/api/auth/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | `TBD` | `shared/schemas/account.schema.ts` | `TBD` | `FR-001`～`FR-004`, `FR-024` |

### 4.2 公開 Service 介面與錯誤碼

- **公開 Service 方法**：`TBD`
- **錯誤碼與訊息清單**：`TBD`

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充信任邊界、驗證 Token 效期與單次使用防護、個人檔案欄位可見性（公開 vs 本人／管理員） -->

- **密碼雜湊與工作階段**：`TBD`（對齊 `DD-04` 混合驗證架構與 `NFR-004`）
- **Email 不可修改防繞過**：`TBD`（除 Nitro 不提供修改端點外，於 `auth.users` 建立 `BEFORE UPDATE` Trigger 阻斷直呼 `PUT /auth/v1/user` 修改 `email` / `email_change`；實作階段須實測驗證，若平台權限受限則啟用 Server-Only HttpOnly BFF 備案）
- **欄位權限隔離**：`TBD`（暱稱與平均評價公開；其餘限本人與管理員）
- **其他非適用法規資安條款**：醫療器材資安條款（IEC 81001-5-1）標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫 users / email_verification_tokens 資料表欄位、約束、索引、RLS Policy 與 auth.users BEFORE UPDATE Trigger（封鎖 email / email_change 異動） -->

- **資料表與約束**：`TBD`
- **RLS Policy / Trigger / RPC**：`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-001` | `TBD` | `TBD` |
| `FR-002` | `TBD` | `TBD` |
| `FR-003` | `TBD` | `TBD` |
| `FR-004` | `TBD` | `TBD` |
| `FR-024` | `TBD` | `TBD` |
| `NFR-004` | `TBD` | `TBD` |
| `NFR-005` | `TBD` | `TBD` |
| `NFR-008` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/account/*.spec.ts 與整合測試案例（含直呼 Supabase Auth PUT /auth/v1/user 修改 Email 被拒測試；銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-ACC-01` | `TBD` | `TBD` | `TBD` |
