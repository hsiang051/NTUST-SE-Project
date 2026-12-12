# 跨模組共用基礎設施測試規格書（STS）

[回 STS 總覽](../../README.md) · [SRS v1.0](../../../SRS.md) · [SDS-MOD-07 v1.1](../../../sds/modules/shared-infra/SDS_shared_infra.md)

**二手書交易平台 MVP** · v0.2 · 2026-12-12 · 正式基線待具名簽核，尚未執行

## 1. 簡介

核對圖片與檔案存取、時間、身分守衛、稽核、郵件、書目來源、排程及建置。跨模組展示流程也收在本冊。

### 1.1 測試範圍與共用前提

圖片大小按 5 × 1024 × 1024 bytes 計算。以可解碼合成影像測上限。排程用實際資料庫時鐘，時間精度不足或無法確認鎖順序時重測。

本冊各案採用頁首版本及日期，均可獨立建立資料，無前置或後續案例相依。不同情境須從各自初始狀態重跑。環境、判定、異常處理、修訂與簽核沿用[總覽第 4 節及附錄](../../README.md#execution)。

## 2. 測試案例摘要

表 1　跨模組共用基礎設施的 24 個案例。點選編號可跳至步驟。檔名中的 {human,ai} 表示兩種來源後綴，僅建立實際撰寫的版本。

| 案例 ID | 測試目標 | 優先序 | 預定自動化檔名 |
| --- | --- | --- | --- |
| [UT-INF-01](#ut-inf-01) | 三種可解碼圖片與 5 MB 上限 | P1 | `image-validator.{human,ai}.spec.ts` |
| [UT-INF-02](#ut-inf-02) | 超過一位元組即拒絕 | P0 | `image-validator.{human,ai}.spec.ts` |
| [UT-INF-03](#ut-inf-03) | 空檔案拒絕 | P1 | `image-validator.{human,ai}.spec.ts` |
| [UT-INF-04](#ut-inf-04) | 副檔名不能取代格式檢查 | P0 | `image-validator.{human,ai}.spec.ts` |
| [UT-INF-05](#ut-inf-05) | 截斷圖片無法通過完整解碼 | P0 | `image-validator.{human,ai}.spec.ts` |
| [UT-INF-06](#ut-inf-06) | 依用途分桶與產生路徑 | P0 | `image-upload.service.{human,ai}.spec.ts` |
| [UT-INF-07](#ut-inf-07) | 截止前一毫秒仍有效 | P0 | `deadline-clock.{human,ai}.spec.ts` |
| [UT-INF-08](#ut-inf-08) | 滿期限與晚於期限均拒絕 | P0 | `deadline-clock.{human,ai}.spec.ts` |
| [UT-INF-09](#ut-inf-09) | 台灣時間跨日顯示 | P1 | `deadline-clock.{human,ai}.spec.ts` |
| [UT-INF-10](#ut-inf-10) | 外部書目查詢降級順序 | P1 | `external-book.client.{human,ai}.spec.ts` |
| [UT-INF-11](#ut-inf-11) | Session 與停用檢核 | P0 | `guards.{human,ai}.spec.ts` |
| [UT-INF-12](#ut-inf-12) | 交易入口要求已驗證帳號 | P0 | `guards.{human,ai}.spec.ts` |
| [UT-INF-13](#ut-inf-13) | 管理員守衛使用當前角色 | P0 | `guards.{human,ai}.spec.ts` |
| [UT-INF-14](#ut-inf-14) | 錯誤遮蔽與稽核寫入欄位 | P0 | `audit-error.{human,ai}.spec.ts` |
| [UT-INF-15](#ut-inf-15) | 二階段查圖只接受合法唯一路徑 | P0 | `image-upload.service.{human,ai}.spec.ts` |
| [UT-INF-16](#ut-inf-16) | 拒絕跨人、跨桶與失效附件 | P0 | `image-upload.service.{human,ai}.spec.ts` |
| [INT-INF-01](#int-inf-01) | 實際排程在到期後 60 秒內完成 | P0 | `cron-timing.{human,ai}.spec.ts` |
| [INT-INF-02](#int-inf-02) | 結轉交易併發與例外回滾 | P0 | `cron-atomic.{human,ai}.spec.ts` |
| [INT-INF-03](#int-inf-03) | 圖片上傳、拒絕原因與表單重試 | P0 | `upload-storage.{human,ai}.spec.ts` |
| [INT-INF-04](#int-inf-04) | 建置、遷移與平台權限 | P0 | `platform.{human,ai}.spec.ts` |
| [INT-INF-05](#int-inf-05) | 驗證郵件送達與換發失敗恢復 | P1 | `email-gateway.{human,ai}.spec.ts` |
| [INT-INF-06](#int-inf-06) | 外部書目服務與表單銜接 | P1 | `book-gateway.{human,ai}.spec.ts` |
| [E2E-INF-01](#e2e-inf-01) | 從上架到互評的完整交易 | P0 | `trade-flow.{human,ai}.spec.ts` |
| [E2E-INF-02](#e2e-inf-02) | 展示裝置上的爭議與後台裁決 | P0 | `dispute-flow.{human,ai}.spec.ts` |

單元測試放在 `tests/unit/shared-infra/`，其餘放在 `tests/integration/shared-infra/`。檔頭註解與 `describe`、`it` 標題均須標註 `[SRS-ID][Case-ID]`，同檔有多案時逐案列明。

## 3. 需求追溯矩陣

表 2　本冊步驟實際驗證的需求。其他模組協作案例見[全案矩陣](../../README.md#matrix)。

| SRS ID | 需求摘要 | 對應案例 |
| --- | --- | --- |
| FR-003 | 註冊信箱驗證 | [UT-INF-12](#ut-inf-12)、[INT-INF-05](#int-inf-05) |
| FR-005 | 刊登生命週期 | [E2E-INF-01](#e2e-inf-01) |
| FR-006 | ISBN 帶入書目 | [UT-INF-10](#ut-inf-10)、[INT-INF-06](#int-inf-06) |
| FR-007 | 手填書目 | [INT-INF-06](#int-inf-06) |
| FR-008 | 實拍照片與聲明 | [UT-INF-06](#ut-inf-06)、[UT-INF-15](#ut-inf-15)、[UT-INF-16](#ut-inf-16)、[INT-INF-03](#int-inf-03)、[E2E-INF-01](#e2e-inf-01) |
| FR-009 | 包含搜尋 | [E2E-INF-01](#e2e-inf-01) |
| FR-011 | 書籍頁及在售刊登 | [E2E-INF-01](#e2e-inf-01) |
| FR-012 | 下單及成交快照 | [E2E-INF-01](#e2e-inf-01) |
| FR-013 | 賣家出貨 | [E2E-INF-01](#e2e-inf-01) |
| FR-014 | 買家取貨 | [E2E-INF-01](#e2e-inf-01) |
| FR-015 | 確認收貨 | [INT-INF-01](#int-inf-01)、[E2E-INF-01](#e2e-inf-01) |
| FR-016 | 取消訂單 | [INT-INF-01](#int-inf-01) |
| FR-017 | 提出爭議 | [UT-INF-06](#ut-inf-06)、[UT-INF-16](#ut-inf-16)、[INT-INF-03](#int-inf-03)、[E2E-INF-02](#e2e-inf-02) |
| FR-018 | 賣家回應與管理員裁決 | [UT-INF-06](#ut-inf-06)、[E2E-INF-02](#e2e-inf-02) |
| FR-019 | 公開雙向評價 | [E2E-INF-01](#e2e-inf-01) |
| FR-023 | 爭議後台 | [E2E-INF-02](#e2e-inf-02) |
| BR-003 | 出貨期限與自動取消 | [UT-INF-07](#ut-inf-07)、[UT-INF-08](#ut-inf-08)、[INT-INF-01](#int-inf-01)、[INT-INF-02](#int-inf-02) |
| BR-004 | 取貨開始確認期 | [UT-INF-07](#ut-inf-07)、[UT-INF-08](#ut-inf-08) |
| BR-005 | 到期自動完成 | [UT-INF-07](#ut-inf-07)、[UT-INF-08](#ut-inf-08)、[INT-INF-01](#int-inf-01)、[INT-INF-02](#int-inf-02) |
| BR-008 | 兩種裁決結果 | [E2E-INF-02](#e2e-inf-02) |
| BR-009 | 評價資格與期限 | [UT-INF-07](#ut-inf-07)、[UT-INF-08](#ut-inf-08) |
| BR-012 | 階段期限快照 | [UT-INF-09](#ut-inf-09)、[INT-INF-01](#int-inf-01) |
| BR-013 | 取消下架與重上架 | [INT-INF-01](#int-inf-01)、[INT-INF-02](#int-inf-02)、[E2E-INF-02](#e2e-inf-02) |
| NFR-001 | 響應式介面 | [UT-INF-09](#ut-inf-09)、[E2E-INF-01](#e2e-inf-01)、[E2E-INF-02](#e2e-inf-02) |
| NFR-002 | 合法訂單轉移 | [INT-INF-02](#int-inf-02) |
| NFR-004 | bcrypt 保存密碼 | [INT-INF-04](#int-inf-04) |
| NFR-005 | 身分與角色授權 | [UT-INF-11](#ut-inf-11)、[UT-INF-12](#ut-inf-12)、[UT-INF-13](#ut-inf-13)、[UT-INF-15](#ut-inf-15)、[UT-INF-16](#ut-inf-16)、[INT-INF-03](#int-inf-03)、[INT-INF-04](#int-inf-04) |
| NFR-006 | 永久稽核 | [UT-INF-14](#ut-inf-14)、[INT-INF-04](#int-inf-04) |
| NFR-007 | 圖片格式、解碼與大小 | [UT-INF-01](#ut-inf-01)、[UT-INF-02](#ut-inf-02)、[UT-INF-03](#ut-inf-03)、[UT-INF-04](#ut-inf-04)、[UT-INF-05](#ut-inf-05)、[UT-INF-06](#ut-inf-06)、[UT-INF-15](#ut-inf-15)、[UT-INF-16](#ut-inf-16)、[INT-INF-03](#int-inf-03) |
| NFR-010 | TypeScript、Nuxt 與 Supabase | [UT-INF-14](#ut-inf-14)、[INT-INF-04](#int-inf-04) |

## 4. 測試案例詳情

標題為測試目標，步驟表逐列列出預期結果與判定依據。所有輸入組合與步驟皆須符合。單元案例的狀態與錯誤以函式輸出、例外及替身呼叫判讀，資料庫提交結果由整合案例驗證。

<a id="ut-inf-01"></a>

### 4.1 UT-INF-01　三種可解碼圖片與 5 MB 上限

- **測試項目**　`image-validator` · Vitest 單元 · P1
- **前置條件**　實際 SharpImageValidator，無網路
- **測試輸入**　JPEG、PNG、WebP 各含小檔及恰好 5242880 bytes 可解碼檔

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐檔呼叫驗證 | 全部通過完整像素解碼 | NFR-007 |
| 2 | 比對 ValidatedImage | format、mimeType、sizeBytes 等於實際內容 | NFR-007 |

<a id="ut-inf-02"></a>

### 4.2 UT-INF-02　超過一位元組即拒絕

- **測試項目**　`image-validator` · Vitest 單元 · P0
- **前置條件**　監看解碼入口
- **測試輸入**　5242881 bytes

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 執行驗證 | 413 IMAGE_TOO_LARGE | NFR-007 |
| 2 | 查解碼次數 | 零次 | NFR-007 |

<a id="ut-inf-03"></a>

### 4.3 UT-INF-03　空檔案拒絕

- **測試項目**　`image-validator` · Vitest 單元 · P1
- **前置條件**　空 Buffer
- **測試輸入**　0 bytes

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 執行驗證 | 400 VALIDATION_ERROR | NFR-007 |
| 2 | 查輸出及解碼次數 | 無影像結果，未解碼 | NFR-007 |

<a id="ut-inf-04"></a>

### 4.4 UT-INF-04　副檔名不能取代格式檢查

- **測試項目**　`image-validator` · Vitest 單元 · P0
- **前置條件**　以相同 JPEG 檔名及宣告類型送入
- **測試輸入**　純文字、SVG、GIF

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 檢查 SVG 和 GIF | 422 IMAGE_UNSUPPORTED_FORMAT | NFR-007 |
| 2 | 檢查偽裝文字檔 | 422 IMAGE_UNSUPPORTED_FORMAT 或 IMAGE_CORRUPTED，無有效影像 | NFR-007 |

<a id="ut-inf-05"></a>

### 4.5 UT-INF-05　截斷圖片無法通過完整解碼

- **測試項目**　`image-validator` · Vitest 單元 · P0
- **前置條件**　可讀 metadata 的 JPEG
- **測試輸入**　移除部分像素資料的檔案

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 先核對標頭 | 可識別 JPEG，樣本確實能進入解碼流程 | NFR-007 |
| 2 | 執行完整驗證 | stats 解碼失敗，422 IMAGE_CORRUPTED | NFR-007 |

<a id="ut-inf-06"></a>

### 4.6 UT-INF-06　依用途分桶與產生路徑

- **測試項目**　`image-upload.service` · Vitest 單元 · P0
- **前置條件**　Storage 替身、固定身分與合法 JPEG
- **測試輸入**　相同檔名分別用 listing_photo、dispute_evidence

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 上傳刊登照 | 寫 listing-photos，回公開網址 | FR-008、NFR-007 |
| 2 | 上傳爭議照並比較兩路徑 | 寫 dispute-evidence，publicUrl=null，兩者皆為用途／本人 UUID／新 UUID.jpg，不沿用檔名 | FR-017、FR-018、NFR-007 |

<a id="ut-inf-07"></a>

### 4.7 UT-INF-07　截止前一毫秒仍有效

- **測試項目**　`deadline-clock` · Vitest 單元 · P0
- **前置條件**　固定 D 與 SystemDeadlineClock
- **測試輸入**　D−1 ms

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫 isBeforeDeadline | true | BR-003、BR-004 |
| 2 | 以確認與評價截止重跑 | 均 true | BR-005、BR-009 |

<a id="ut-inf-08"></a>

### 4.8 UT-INF-08　滿期限與晚於期限均拒絕

- **測試項目**　`deadline-clock` · Vitest 單元 · P0
- **前置條件**　同一時區且精度為毫秒
- **測試輸入**　三種期限 D 與 D+1 ms

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐類測 D | 全為 false | BR-003、BR-004、BR-005、BR-009 |
| 2 | 逐類測 D+1 ms | 全為 false | BR-003、BR-004、BR-005、BR-009 |

<a id="ut-inf-09"></a>

### 4.9 UT-INF-09　台灣時間跨日顯示

- **測試項目**　`deadline-clock` · Vitest 單元 · P1
- **前置條件**　輸入帶 UTC 時區
- **測試輸入**　2026-12-07T16:00:00Z

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 執行 formatTaipei | 顯示 2026/12/08 00:00:00 | NFR-001、BR-012 |
| 2 | 比較格式化前後時點 | 原時間戳不變，無二次時區偏移 | NFR-001、BR-012 |

<a id="ut-inf-10"></a>

### 4.10 UT-INF-10　外部書目查詢降級順序

- **測試項目**　`external-book.client` · Vitest 單元 · P1
- **前置條件**　兩個來源替身
- **測試輸入**　9780804429573，主來源命中、逾時、429、5xx、查無

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 先測主來源命中，再測各種未命中且備援成功 | 命中不呼叫備援，其他均以相同 ISBN-13 查備援，回 OPEN_LIBRARY 與正規化書目 | FR-006 |
| 2 | 兩者皆無資料 | 回 null，允許手動輸入 | FR-006 |

<a id="ut-inf-11"></a>

### 4.11 UT-INF-11　Session 與停用檢核

- **測試項目**　`guards` · Vitest 單元 · P0
- **前置條件**　可替換身分驗證及帳號列
- **測試輸入**　無 Session、失效 Session、停用會員

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 對前兩組呼叫 requireAuth | 均 401 UNAUTHORIZED | NFR-005 |
| 2 | 以停用會員重試 | 403 ACCOUNT_SUSPENDED，未交付可操作身分 | NFR-005 |

<a id="ut-inf-12"></a>

### 4.12 UT-INF-12　交易入口要求已驗證帳號

- **測試項目**　`guards` · Vitest 單元 · P0
- **前置條件**　有效會員 Session
- **測試輸入**　isEmailVerified 分別為 false、true

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 未驗證呼叫 requireVerifiedUser | 403 EMAIL_NOT_VERIFIED | FR-003、NFR-005 |
| 2 | 驗證後重試 | 取得本人 AuthContext | FR-003、NFR-005 |

<a id="ut-inf-13"></a>

### 4.13 UT-INF-13　管理員守衛使用當前角色

- **測試項目**　`guards` · Vitest 單元 · P0
- **前置條件**　有效 Session，伺服器提供角色
- **測試輸入**　MEMBER、ADMIN

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 會員呼叫 requireAdmin | 403 FORBIDDEN | NFR-005 |
| 2 | 換為有效管理員 | 取得管理員 AuthContext | NFR-005 |

<a id="ut-inf-14"></a>

### 4.14 UT-INF-14　錯誤遮蔽與稽核寫入欄位

- **測試項目**　`audit-error` · Vitest 單元 · P0
- **前置條件**　特權資料庫替身及含合成內部標記的例外
- **測試輸入**　原生 Error、一筆帳號停用事件

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以 toHttpError 轉換未知例外 | 500 INTERNAL_ERROR，不回內部標記、堆疊或 SQL | NFR-010 |
| 2 | 以 record 提交稽核並核對結果 | 經受控特權 Client，完整保存時間、操作者、類型、對象、前後值及備註 | NFR-006 |

<a id="ut-inf-15"></a>

### 4.15 UT-INF-15　二階段查圖只接受合法唯一路徑

- **測試項目**　`image-upload.service` · Vitest 單元 · P0
- **前置條件**　Storage 回存在
- **測試輸入**　本人 1～5 筆、空集合、重複、含 ../、前導斜線、查詢字串

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐組呼叫 verifyOwnedImages | 合法組依序回 VerifiedImageRef 與伺服器產生的公開網址 | FR-008、NFR-007 |
| 2 | 測非法組 | 400 VALIDATION_ERROR，無可用引用 | NFR-005、NFR-007 |

<a id="ut-inf-16"></a>

### 4.16 UT-INF-16　拒絕跨人、跨桶與失效附件

- **測試項目**　`image-upload.service` · Vitest 單元 · P0
- **前置條件**　可控制 Storage.exists
- **測試輸入**　他人路徑、錯用途、本人物件已遺失

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐筆驗證前兩者 | 403 FORBIDDEN，不發出有效引用 | NFR-005、NFR-007 |
| 2 | 在合法集合中混入缺檔 | 422 IMAGE_NOT_FOUND，不回部分成功 | FR-008、FR-017、NFR-007 |

<a id="int-inf-01"></a>

### 4.17 INT-INF-01　實際排程在到期後 60 秒內完成

- **測試項目**　`cron-timing` · Vitest 整合 · P0
- **前置條件**　隔離 PostgreSQL 啟用每 30 秒 pg_cron，資料庫時間作基準
- **測試輸入**　即將逾期的待出貨、待確認各兩筆，另備爭議及未到期對照

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 到期前查詢，對每類一筆持短鎖跨過首次掃描後立即釋放，另以獨立連線持續觀察 | 未提前結轉，未鎖者可先處理，記錄每筆首次可見提交時刻 | BR-003、BR-005 |
| 2 | 核對每筆與各自截止 D 的差值 | 均在 D 至 D+60 秒內可見，出貨逾期取消下架，確認逾期完成售出，僅後者開啟評價期 | FR-015、FR-016、BR-003、BR-005、BR-013 |
| 3 | 核對對照組並再觀察一次掃描 | 爭議及未到期者不動，已處理者不重複改期限 | BR-005、BR-012 |

<a id="int-inf-02"></a>

### 4.18 INT-INF-02　結轉交易併發與例外回滾

- **測試項目**　`cron-atomic` · Vitest 整合 · P0
- **前置條件**　隔離資料庫，手動觸發實際 process_expired_orders，與定時案例分開
- **測試輸入**　各一筆到期資料，另準備設定列缺失或刊登非 LOCKED 的異常批次

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 兩連線同時執行，再執行一次 | 合計取消、完成各一，重跑均零，訂單及刊登配對正確 | BR-003、BR-005、NFR-002 |
| 2 | 重建異常批次，分別觸發兩種例外，從新連線核對 | 回內部錯誤，整批回滾，無部分更新或新評價期限 | BR-003、BR-005、BR-013 |

<a id="int-inf-03"></a>

### 4.19 INT-INF-03　圖片上傳、拒絕原因與表單重試

- **測試項目**　`upload-storage` · Vitest 整合 · P0
- **前置條件**　真實 Storage 兩桶及 Nitro，隔離物件前綴
- **測試輸入**　兩用途、合法圖片、超限、損毀與不支援檔

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 匿名、未驗證與已驗證會員上傳，測瀏覽器直接寫入 | 匿名 401，刊登須已驗證，證據須登入，合格上傳 201，直接寫入拒絕 | FR-008、FR-017、NFR-005、NFR-007 |
| 2 | 逐一上傳三種異常檔並查桶 | 依序 413、422、422，畫面顯示相應原因，未新增物件 | NFR-007 |
| 3 | 上傳後令表單失敗再重送原路徑，查公開與私有存取 | 可重用未附掛的有效照片，刊登照可公開讀，證據無公開讀取權 | FR-008、NFR-007 |

<a id="int-inf-04"></a>

### 4.20 INT-INF-04　建置、遷移與平台權限

- **測試項目**　`platform` · Vitest 整合 · P0
- **前置條件**　全新工作副本、鎖檔、隔離 Supabase
- **測試輸入**　TypeScript、Nuxt 4、Supabase 設定及 0000～0011 遷移

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 核對 manifest、鎖檔與設定，依 SDS §4.6 在空庫按序遷移 | 三項技術均有實際使用，遷移完成且所需資料表、RPC、權限與排程存在 | NFR-010 |
| 2 | 核對 CI 的 lint、typecheck、測試及 build 結果，另於建置後啟動產物查公開 API | 各程序成功，Nitro 可讀測試庫，瀏覽器產物無伺服器專用憑證 | NFR-010 |
| 3 | 以 anon、authenticated 核對各業務表和每個寫入或特權 RPC 簽章的有效權限 | 無業務表直寫權、無特權函式執行權，稽核表不可直接查閱或變更 | NFR-005、NFR-006 |
| 4 | 以測試 Auth 建立合成帳號，僅查驗密碼保存方式是否合格 | 資料庫內判定 bcrypt 且成本至少 10，不輸出密碼或雜湊 | NFR-004 |

<a id="int-inf-05"></a>

### 4.21 INT-INF-05　驗證郵件送達與換發失敗恢復

- **測試項目**　`email-gateway` · Vitest 整合 · P1
- **前置條件**　隔離郵件服務及真實帳號資料庫，可控制郵件失敗
- **測試輸入**　註冊信、重寄、郵件服務短暫失敗

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 監看寄件當下資料庫可見性，核對收件者及效期 | 先有提交紀錄再寄至註冊信箱，連結對應已存摘要與效期 | FR-003 |
| 2 | 滿冷卻後令重寄失敗，立即再試，滿 60 秒恢復服務重寄 | 依序 503、409、200，最後一次連結可驗證，舊值失效 | FR-003 |

<a id="int-inf-06"></a>

### 4.22 INT-INF-06　外部書目服務與表單銜接

- **測試項目**　`book-gateway` · Vitest 整合 · P1
- **前置條件**　已驗證賣家，真實書目來源另配可控 HTTP 回應
- **測試輸入**　已知可查 ISBN（如 9780804429573）、查無回應及暫時失敗

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以有效 ISBN 呼叫實際查詢並與當次來源資料核對 | 命中時表單帶入書名、作者、出版社、封面，選填缺值保留 null | FR-006 |
| 2 | 以受控來源重現主來源故障且備援成功，再測雙方查無 | 先帶入備援資料，後顯示「查無資料，請手動填寫」，仍能手動完成 | FR-006、FR-007 |

<a id="e2e-inf-01"></a>

### 4.23 E2E-INF-01　從上架到互評的完整交易

- **測試項目**　`trade-flow` · 跨模組端對端流程及實機檢查 · P0
- **前置條件**　在 `@nuxt/test-utils` 為已驗證買家和賣家各備獨立 Session 與 Cookie，串聯 Nitro 路由與頁面狀態。另備手機與電腦操作實際網站
- **測試輸入**　實拍測試圖、電腦資訊書目、250 元、宅配表單與模擬單號

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 賣家建立刊登，買家搜尋並開啟書籍頁 | 無預審即可看到在售、實拍與 250 元 | FR-005、FR-008、FR-009、FR-011、NFR-001 |
| 2 | 買家下單，賣家出貨，買家點取貨 | 由待出貨轉運送中再轉待確認，非直接完成 | FR-012、FR-013、FR-014、NFR-001 |
| 3 | 確認收貨，雙方給 4 與 5 星，重讀頁面並核對資料庫 | 訂單 COMPLETED、刊登 SOLD、兩筆評價公開且與資料庫一致 | FR-015、FR-019、NFR-001 |

**實機驗收（NFR-001、Q-020）**　另以展示手機及電腦各完成一次上架至互評，核對切換角色後的畫面與操作，文字、欄位及按鈕均無妨礙操作的遮擋。

<a id="e2e-inf-02"></a>

### 4.24 E2E-INF-02　展示裝置上的爭議與後台裁決

- **測試項目**　`dispute-flow` · 跨模組端對端流程及實機檢查 · P0
- **前置條件**　待確認訂單，在 `@nuxt/test-utils` 為買家、賣家、管理員各備獨立 Session 與 Cookie，串聯 Nitro 路由與頁面狀態。另備手機與電腦操作實際網站
- **測試輸入**　不符說明、照片、外部截圖、買家有理

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 買家提出爭議，賣家回應並查看雙方附件 | 爭議處理中，雙方可開啟本案附件，賣家不見收件欄位 | FR-017、FR-018、NFR-001 |
| 2 | 管理員從列表審閱證據後裁決，雙方重讀頁面並核對資料庫 | 裁決 BUYER_FAVORED、訂單 CANCELLED、刊登 INACTIVE，無評價入口 | FR-023、BR-008、BR-013、NFR-001 |

**實機驗收（NFR-001、Q-020）**　另以展示手機及電腦各完成一次提出爭議、回應與裁決，核對附件可開啟、操作無遮擋，雙方可看到一致的裁決結果。
