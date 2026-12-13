# 帳號與驗證測試規格書（STS）

[回 STS 總覽](../../README.md) · [SRS v1.0](../../../SRS.md) · [SDS-MOD-01 v1.1](../../../sds/modules/account/SDS_account.md)

**二手書交易平台 MVP** · v0.2 · 2026-12-12 · 正式基線待具名簽核，尚未執行

## 1. 簡介

驗證註冊、登入、單次連結、個人檔案與刪帳。對帳號操作，同時核對 Auth 身分和平台使用者列。

### 1.1 測試範圍與共用前提

測試信件只送隔離信箱。以寄件次數、摘要相等性與資料列狀態判讀，禁止輸出原始 Token、密碼或雜湊。

本冊各案採用頁首版本及日期，均可獨立建立資料，無前置或後續案例相依。不同情境須從各自初始狀態重跑。環境、判定、異常處理、修訂與簽核沿用[總覽第 4 節及附錄](../../README.md#execution)。

## 2. 測試案例摘要

表 1　帳號與驗證的 21 個案例。點選編號可跳至步驟。檔名中的 {human,ai} 表示兩種來源後綴，僅建立實際撰寫的版本。

| 案例 ID | 測試目標 | 優先序 | 預定自動化檔名 |
| --- | --- | --- | --- |
| [UT-ACC-01](#ut-acc-01) | 註冊信箱與暱稱正規化 | P1 | `account.policy.{human,ai}.spec.ts` |
| [UT-ACC-02](#ut-acc-02) | 密碼長度與英數組合 | P0 | `account.policy.{human,ai}.spec.ts` |
| [UT-ACC-03](#ut-acc-03) | 建立未驗證帳號並處理重複信箱 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-04](#ut-acc-04) | 註冊寫入失敗時補償 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-05](#ut-acc-05) | 驗證連結僅能消費一次 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-06](#ut-acc-06) | 重寄冷卻與郵件失敗 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-07](#ut-acc-07) | 登入錯誤不透露帳號是否存在 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-08](#ut-acc-08) | 未驗證可登入，停用須登出 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-09](#ut-acc-09) | 公開與私人檔案欄位隔離 | P0 | `account.policy.{human,ai}.spec.ts` |
| [UT-ACC-10](#ut-acc-10) | 個人檔案僅接受暱稱 | P1 | `account.schema.{human,ai}.spec.ts` |
| [UT-ACC-11](#ut-acc-11) | 改密碼前重新驗證 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-12](#ut-acc-12) | 刪帳須核對目前密碼 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-13](#ut-acc-13) | 未結交易阻擋刪帳 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-14](#ut-acc-14) | 完整刪帳的提交順序 | P0 | `account.service.{human,ai}.spec.ts` |
| [UT-ACC-15](#ut-acc-15) | 最後一位有效管理員不可刪帳 | P0 | `account.service.{human,ai}.spec.ts` |
| [INT-ACC-01](#int-acc-01) | 重寄與舊連結競爭同一帳號鎖 | P0 | `verification-race.{human,ai}.spec.ts` |
| [INT-ACC-02](#int-acc-02) | 刪帳與停用競爭時保留管理員 | P0 | `admin-quorum.{human,ai}.spec.ts` |
| [INT-ACC-03](#int-acc-03) | Auth 信箱不可變與密碼保存 | P0 | `auth-contract.{human,ai}.spec.ts` |
| [INT-ACC-04](#int-acc-04) | 註冊驗證與交易權限切換 | P0 | `verification-flow.{human,ai}.spec.ts` |
| [INT-ACC-05](#int-acc-05) | 檔案權限與刪帳後歷史保留 | P0 | `profile-deletion.{human,ai}.spec.ts` |
| [INT-ACC-06](#int-acc-06) | 刪帳跨服務失敗可重試 | P0 | `auth-cleanup.{human,ai}.spec.ts` |

單元測試放在 `tests/unit/account/`，其餘放在 `tests/integration/account/`。檔頭註解與 `describe`、`it` 標題均須標註 `[SRS-ID][Case-ID]`，同檔有多案時逐案列明。

## 3. 需求追溯矩陣

表 2　本冊步驟實際驗證的需求。其他模組協作案例見[全案矩陣](../../README.md#matrix)。

| SRS ID | 需求摘要 | 對應案例 |
| --- | --- | --- |
| FR-001 | 帳號註冊 | [UT-ACC-01](#ut-acc-01)、[UT-ACC-02](#ut-acc-02)、[UT-ACC-03](#ut-acc-03)、[UT-ACC-04](#ut-acc-04)、[INT-ACC-03](#int-acc-03)、[INT-ACC-04](#int-acc-04) |
| FR-002 | 登入 | [UT-ACC-07](#ut-acc-07)、[UT-ACC-08](#ut-acc-08)、[INT-ACC-03](#int-acc-03)、[INT-ACC-04](#int-acc-04) |
| FR-003 | 註冊信箱驗證 | [UT-ACC-03](#ut-acc-03)、[UT-ACC-04](#ut-acc-04)、[UT-ACC-05](#ut-acc-05)、[UT-ACC-06](#ut-acc-06)、[UT-ACC-08](#ut-acc-08)、[INT-ACC-01](#int-acc-01)、[INT-ACC-04](#int-acc-04) |
| FR-004 | 檔案與信箱唯讀 | [UT-ACC-09](#ut-acc-09)、[UT-ACC-10](#ut-acc-10)、[UT-ACC-11](#ut-acc-11)、[INT-ACC-03](#int-acc-03)、[INT-ACC-05](#int-acc-05) |
| FR-005 | 刊登生命週期 | [INT-ACC-04](#int-acc-04) |
| FR-012 | 下單及成交快照 | [INT-ACC-04](#int-acc-04) |
| FR-020 | 使用者管理 | [INT-ACC-02](#int-acc-02) |
| FR-024 | 主動刪帳 | [UT-ACC-12](#ut-acc-12)、[UT-ACC-13](#ut-acc-13)、[UT-ACC-14](#ut-acc-14)、[UT-ACC-15](#ut-acc-15)、[INT-ACC-02](#int-acc-02)、[INT-ACC-05](#int-acc-05)、[INT-ACC-06](#int-acc-06) |
| NFR-004 | bcrypt 保存密碼 | [INT-ACC-03](#int-acc-03) |
| NFR-005 | 身分與角色授權 | [UT-ACC-08](#ut-acc-08)、[UT-ACC-09](#ut-acc-09)、[UT-ACC-10](#ut-acc-10)、[UT-ACC-15](#ut-acc-15)、[INT-ACC-02](#int-acc-02)、[INT-ACC-04](#int-acc-04)、[INT-ACC-05](#int-acc-05) |
| NFR-008 | 最少必要個資 | [UT-ACC-01](#ut-acc-01)、[UT-ACC-14](#ut-acc-14)、[INT-ACC-04](#int-acc-04)、[INT-ACC-05](#int-acc-05) |

## 4. 測試案例詳情

標題為測試目標，步驟表逐列列出預期結果與判定依據。所有輸入組合與步驟皆須符合。單元案例的狀態與錯誤以函式輸出、例外及替身呼叫判讀，資料庫提交結果由整合案例驗證。

<a id="ut-acc-01"></a>

### 4.1 UT-ACC-01　註冊信箱與暱稱正規化

- **測試項目**　`account.policy` · Vitest 單元 · P1
- **前置條件**　使用 RegisterSchema 與 AccountPolicy
- **測試輸入**　兩端含空格的 User@Example.COM、讀者甲

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 解析完整表單並比較輸出 | 信箱為 user@example.com，暱稱為讀者甲 | FR-001 |
| 2 | 逐一改為無效信箱、空白暱稱、50 或 51 字暱稱，另逐欄省略必填值 | 50 字通過，其餘回欄位驗證錯誤，合法註冊無須生日或身分證字號 | FR-001、NFR-008 |

<a id="ut-acc-02"></a>

### 4.2 UT-ACC-02　密碼長度與英數組合

- **測試項目**　`account.policy` · Vitest 單元 · P0
- **前置條件**　執行時產生字串，其他欄位有效
- **測試輸入**　含英數 7／8 個 Unicode 字元、72／73 個 UTF-8 位元組的 ASCII 與多位元組密碼，以及 8 字純英文字母或純數字

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以各組合檢查 PasswordSchema、RegisterSchema 與 AccountPolicy | 含英數的 8 字元與 72 位元組邊界通過，ASCII 與多位元組密碼按 UTF-8 計算上限 | FR-001 |
| 2 | 檢查其餘輸入的拒絕原因 | 7 字元、73 位元組、缺英文字母或缺數字分別定位到密碼欄 | FR-001 |

<a id="ut-acc-03"></a>

### 4.3 UT-ACC-03　建立未驗證帳號並處理重複信箱

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　注入 Auth、資料庫與郵件替身，固定時鐘
- **測試輸入**　同一新信箱及大小寫不同的第二次註冊

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 註冊並核對呼叫順序 | 建立 Auth 身分，資料庫僅存 Token 的 SHA-256 摘要，提交後寄一封驗證信，回傳 isEmailVerified=false | FR-001、FR-003 |
| 2 | 讓第二次註冊碰到唯一性衝突 | 409 CONFLICT，無第二個帳號或第二封信 | FR-001 |

<a id="ut-acc-04"></a>

### 4.4 UT-ACC-04　註冊寫入失敗時補償

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　Auth 建立成功，資料庫替身回報失敗
- **測試輸入**　新使用者 UUID 及完整註冊資料

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 令 createUserWithToken 失敗 | 收到 500 INTERNAL_ERROR | FR-001 |
| 2 | 檢查補償與寄件紀錄 | 只對新 UUID 呼叫一次 deleteAuthUser，寄信零次 | FR-001、FR-003 |

<a id="ut-acc-05"></a>

### 4.5 UT-ACC-05　驗證連結僅能消費一次

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　未驗證帳號，替身記錄傳入摘要
- **測試輸入**　執行時產生有效、未知、過期、已使用的 Token

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫 verifyEmail 並比對傳入 RPC 的值 | 傳 SHA-256 摘要，有效者回 verified=true | FR-003 |
| 2 | 重送已用值並代入未知及過期值 | 各回 409 CONFLICT，無第二次驗證 | FR-003 |

<a id="ut-acc-06"></a>

### 4.6 UT-ACC-06　重寄冷卻與郵件失敗

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　替身可控制換發結果和寄送例外
- **測試輸入**　同帳號兩次並行重寄、已驗證、停用及郵件失敗

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 分別模擬換發成功與冷卻，核對郵件到期時間 | 成功者按 RPC 效期寄一次，冷卻回 409 | FR-003 |
| 2 | 換成已驗證或停用帳號 | 依序回 409、403，均未寄信 | FR-003 |
| 3 | 在換發提交後使寄信失敗 | 503，保留新 Token 與冷卻，不回復舊值 | FR-003 |

<a id="ut-acc-07"></a>

### 4.7 UT-ACC-07　登入錯誤不透露帳號是否存在

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　登入替身提供兩種失敗
- **測試輸入**　未知信箱、已註冊信箱搭配錯誤密碼

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 各呼叫一次登入 | 兩者均回 401 UNAUTHORIZED | FR-002 |
| 2 | 比較對外訊息及登入結果 | 均為「Email 或密碼不正確」，無有效 Session | FR-002 |

<a id="ut-acc-08"></a>

### 4.8 UT-ACC-08　未驗證可登入，停用須登出

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　Auth 驗證成功，替換本地帳號旗標
- **測試輸入**　未驗證有效帳號、停用帳號

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 登入未驗證帳號 | 200，保留 Session，isEmailVerified=false | FR-002、FR-003 |
| 2 | 登入停用帳號 | 呼叫 signOut，回 403 ACCOUNT_SUSPENDED | FR-002、NFR-005 |

<a id="ut-acc-09"></a>

### 4.9 UT-ACC-09　公開與私人檔案欄位隔離

- **測試項目**　`account.policy` · Vitest 單元 · P0
- **前置條件**　同一列含角色、信箱、註冊時間及評價
- **測試輸入**　刊登數 3，平均 4.8 及 null

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫 toPublicProfileDto，逐鍵比對 | 僅 id、nickname、averageRating，保留空評價 | FR-004、NFR-005 |
| 2 | 以本人視角呼叫 toPrivateProfileDto | 另有 email、role、isEmailVerified、registeredAt、listingCount，數量為 3 | FR-004、NFR-005 |

<a id="ut-acc-10"></a>

### 4.10 UT-ACC-10　個人檔案僅接受暱稱

- **測試項目**　`account.schema` · Vitest 單元 · P1
- **前置條件**　本人已登入
- **測試輸入**　合法暱稱搭配或不搭配 email、role

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 解析僅含暱稱的 PATCH 輸入 | 接受並修剪空白 | FR-004 |
| 2 | 逐一加入額外欄位 | 400 VALIDATION_ERROR，不進入更新 | FR-004、NFR-005 |

<a id="ut-acc-11"></a>

### 4.11 UT-ACC-11　改密碼前重新驗證

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　本人已登入，記錄 Auth 更新次數
- **測試輸入**　執行時生成正確及錯誤舊值、合法新值，以及超過 72 個 UTF-8 位元組的新值

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以錯誤舊值申請變更 | 401，updatePassword 零次 | FR-004 |
| 2 | 以正確舊值及合規新值再送 | 只為本人更新一次，回 updated=true | FR-004 |
| 3 | 將 73 位元組的新密碼送入修改流程 | 400，未呼叫 Auth 驗證或更新。72 位元組的新密碼通過輸入驗證，目前密碼仍由 Auth 判定 | FR-004、NFR-004 |

<a id="ut-acc-12"></a>

### 4.12 UT-ACC-12　刪帳須核對目前密碼

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　登入者無未結交易
- **測試輸入**　錯誤的 currentPassword

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫 requestAccountDeletion | 401 UNAUTHORIZED | FR-024 |
| 2 | 檢查資料與 Auth 替身 | 刪帳 RPC 與刪除憑證均零次 | FR-024 |

<a id="ut-acc-13"></a>

### 4.13 UT-ACC-13　未結交易阻擋刪帳

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　密碼正確，RPC 模擬 ACCOUNT_HAS_ACTIVE_TRANSACTIONS
- **測試輸入**　未結訂單及未結爭議各一組

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 分別送出刪帳 | 均回 409 CONFLICT | FR-024 |
| 2 | 比對帳號、刊登及 Auth 呼叫 | 狀態不變，憑證未刪 | FR-024 |

<a id="ut-acc-14"></a>

### 4.14 UT-ACC-14　完整刪帳的提交順序

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　無未結交易且管理員人數檢核通過
- **測試輸入**　本人 UUID 與正確密碼

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 提交刪帳並檢視資料替身 | 先執行去識別化，清空信箱，署名改為「已刪除使用者」 | FR-024、NFR-008 |
| 2 | 檢視 Auth 與 Session 紀錄 | 提交後刪憑證及清除 Session，才回 deleted=true | FR-024 |

<a id="ut-acc-15"></a>

### 4.15 UT-ACC-15　最後一位有效管理員不可刪帳

- **測試項目**　`account.service` · Vitest 單元 · P0
- **前置條件**　RPC 回報 LAST_ACTIVE_ADMIN
- **測試輸入**　本人合法刪帳請求

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫刪帳 | 409 CONFLICT | FR-024、NFR-005 |
| 2 | 核對 Auth 呼叫與回應 | 未刪憑證、未登出，無成功旗標 | FR-024、NFR-005 |

<a id="int-acc-01"></a>

### 4.16 INT-ACC-01　重寄與舊連結競爭同一帳號鎖

- **測試項目**　`verification-race` · Vitest 整合 · P0
- **前置條件**　兩條 PostgreSQL 連線，未驗證帳號，寄件匣可計數
- **測試輸入**　上次核發後未滿、剛滿 60 秒及等鎖跨界，舊連結仍有效

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 測試冷卻內請求，再讓兩連線滿 60 秒同時換發 | 冷卻內 409，並行僅一次提交且僅寄一封 | FR-003 |
| 2 | 阻塞至跨界才放鎖，讀新列時間 | 以取鎖後時間判定成功，效期從核發算 24 小時 | FR-003 |
| 3 | 重建資料，依序讓舊連結消費或換發先提交 | 前者使重寄 409，後者使舊連結 409，無雙重成功 | FR-003 |

<a id="int-acc-02"></a>

### 4.17 INT-ACC-02　刪帳與停用競爭時保留管理員

- **測試項目**　`admin-quorum` · Vitest 整合 · P0
- **前置條件**　有效管理員甲乙，有停用及已刪除管理員作對照
- **測試輸入**　甲自助刪帳與甲停用乙，兩連線控制集合鎖先後

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 先提交刪帳再放行停用 | 甲已失效，停用被拒，乙仍有效 | FR-024、FR-020、NFR-005 |
| 2 | 反向執行，再以唯一有效管理員刪帳 | 刪帳均回 409，帳號、刊登、Token、憑證保留，至少一位有效管理員 | FR-024、FR-020、NFR-005 |

<a id="int-acc-03"></a>

### 4.18 INT-ACC-03　Auth 信箱不可變與密碼保存

- **測試項目**　`auth-contract` · Vitest 整合 · P0
- **前置條件**　隔離的本地或 CI Supabase，使用真實 GoTrue 與 PostgreSQL。`auth.users` 已套用 `trg_auth_users_immutable_email`，測試角色可在庫內檢查雜湊類型與成本
- **測試輸入**　新註冊帳號、不同的合成信箱及合法新密碼

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 註冊後及改密碼後在資料庫內判讀 bcrypt 類型與成本 | 兩次皆為 bcrypt 且 cost ≥ 10，僅輸出判定結果 | FR-001、FR-004、NFR-004 |
| 2 | 以本人 Session 對 Auth 的 PUT /auth/v1/user 請求修改信箱，再讀 Auth 與檔案 | trg_auth_users_immutable_email 拒絕，兩處保留原值 | FR-004 |
| 3 | 重新登入並登出，再查 /api/auth/me | 舊密碼失敗，新密碼可登入，登出 204，同一用戶端再查為 401 | FR-002、FR-004 |

**部署核對**　常態測試不需雲端憑證。依 SDS 的託管驗證要求，部署時另在隔離的託管 Supabase 重跑以上步驟，記錄 Auth API 回應、信箱是否維持原值及成本判定。分開記錄兩種環境的結果。

<a id="int-acc-04"></a>

### 4.19 INT-ACC-04　註冊驗證與交易權限切換

- **測試項目**　`verification-flow` · Vitest 整合 · P0
- **前置條件**　測試信箱可收件，備妥他人上架刊登與本人合法刊登資料
- **測試輸入**　新會員、重複信箱、首次信件中的驗證連結

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 註冊後重送同信箱，查帳號與寄件匣 | 首筆 201，重複 409，僅一帳號與一封寄往註冊信箱的信，無生日與身分證資料 | FR-001、FR-003、NFR-008 |
| 2 | 登入、瀏覽，再嘗試建刊及下單 | 可登入瀏覽，兩種寫入均 403 EMAIL_NOT_VERIFIED | FR-002、FR-003、NFR-005 |
| 3 | 開啟連結完成驗證並重試兩操作，再用同一連結 | 兩操作均成功，重用連結 409 | FR-003、FR-005、FR-012 |

<a id="int-acc-05"></a>

### 4.20 INT-ACC-05　檔案權限與刪帳後歷史保留

- **測試項目**　`profile-deletion` · Vitest 整合 · P0
- **前置條件**　有在售刊登、評價、已結交易與未結交易，另備其他會員及管理員
- **測試輸入**　本人改暱稱，分角色查檔，結清前後各申請刪帳

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | PATCH 暱稱後用本人、管理員、第三人及公開身分比對 API 與 RLS | 本人及管理員能核對私人資料，其他人僅見更新後公開投影，無他人私有列 | FR-004、NFR-005 |
| 2 | 分別以進行中訂單、未結爭議測刪帳，結清後重試 | 先 409 且資料完整，後成功，原在售刊登下架、登入失效 | FR-024 |
| 3 | 查 Auth、檔案、歷史交易及公開評價 | 憑證與驗證 Token 已移除，檔案停用且 email 為空，保留交易關聯與原評價，署名「已刪除使用者」 | FR-024、NFR-008 |

<a id="int-acc-06"></a>

### 4.21 INT-ACC-06　刪帳跨服務失敗可重試

- **測試項目**　`auth-cleanup` · Vitest 整合 · P0
- **前置條件**　真實去識別化交易，僅在 Auth 刪除邊界注入一次失敗
- **測試輸入**　可刪帳會員 UUID

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 提交刪帳，使 Auth 暫時失敗並查資料列 | 回 500，維持去識別化及停用，不能取得有效平台權限 | FR-024 |
| 2 | 恢復 Auth，依同一 UUID 受控重試刪除並重查 | 憑證移除，歷史關聯未重複異動 | FR-024 |
