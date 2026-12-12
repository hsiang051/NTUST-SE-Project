# 售後爭議與評價測試規格書（STS）

[回 STS 總覽](../../README.md) · [SRS v1.0](../../../SRS.md) · [SDS-MOD-05 v1.1](../../../sds/modules/after-sales/SDS_after_sales.md)

**二手書交易平台 MVP** · v0.2 · 2026-12-12 · 正式基線待具名簽核，尚未執行

## 1. 簡介

驗證書況不符爭議、賣家回應、證據授權、二元裁決及完成後互評。

### 1.1 測試範圍與共用前提

預設買家主張「封面破損未揭露」，使用自己的私有圖片。手動審閱照片和合成對話截圖，不設裁決時限。簽章網址只在測試執行期間使用。

本冊各案採用頁首版本及日期，均可獨立建立資料，無前置或後續案例相依。不同情境須從各自初始狀態重跑。環境、判定、異常處理、修訂與簽核沿用[總覽第 4 節及附錄](../../README.md#execution)。

## 2. 測試案例摘要

表 1　售後爭議與評價的 20 個案例。點選編號可跳至步驟。檔名中的 {human,ai} 表示兩種來源後綴，僅建立實際撰寫的版本。

| 案例 ID | 測試目標 | 優先序 | 預定自動化檔名 |
| --- | --- | --- | --- |
| [UT-AFS-01](#ut-afs-01) | 限待確認收貨提出爭議 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-02](#ut-afs-02) | 爭議受理的最後一毫秒 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-03](#ut-afs-03) | 爭議原因、文字及附件數量 | P1 | `after-sales.schema.{human,ai}.spec.ts` |
| [UT-AFS-04](#ut-afs-04) | 提案人與證據歸屬 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-05](#ut-afs-05) | 賣家回應與外部對話截圖 | P1 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-06](#ut-afs-06) | 證據簽章需逐案精確授權 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-07](#ut-afs-07) | 裁決角色與二元選項 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-08](#ut-afs-08) | 買家有理取消並下架 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-09](#ut-afs-09) | 賣家有理完成並拒絕再裁決 | P0 | `dispute.service.{human,ai}.spec.ts` |
| [UT-AFS-10](#ut-afs-10) | 未完成與取消均不可評價 | P0 | `review.service.{human,ai}.spec.ts` |
| [UT-AFS-11](#ut-afs-11) | 評價期限含等號拒絕 | P0 | `review.service.{human,ai}.spec.ts` |
| [UT-AFS-12](#ut-afs-12) | 同一方同筆訂單限評一次 | P0 | `review.service.{human,ai}.spec.ts` |
| [UT-AFS-13](#ut-afs-13) | 星等、選填評語與身分欄位 | P1 | `after-sales.schema.{human,ai}.spec.ts` |
| [UT-AFS-14](#ut-afs-14) | 公開平均不隨分頁重算 | P1 | `review.service.{human,ai}.spec.ts` |
| [UT-AFS-15](#ut-afs-15) | 刪帳後保留評語並更換署名 | P1 | `review.service.{human,ai}.spec.ts` |
| [UT-AFS-16](#ut-afs-16) | 未決爭議阻擋刪帳 | P1 | `dispute.service.{human,ai}.spec.ts` |
| [INT-AFS-01](#int-afs-01) | 平均評價跨三個公開介面一致 | P0 | `review-average.{human,ai}.spec.ts` |
| [INT-AFS-02](#int-afs-02) | 雙向互評、並行限評與不可變性 | P0 | `review-immutable.{human,ai}.spec.ts` |
| [INT-AFS-03](#int-afs-03) | 提出爭議、回應及私有圖片效期 | P0 | `dispute-evidence.{human,ai}.spec.ts` |
| [INT-AFS-04](#int-afs-04) | 確認收貨與提爭議競爭 | P0 | `dispute-race.{human,ai}.spec.ts` |

單元測試放在 `tests/unit/after-sales/`，其餘放在 `tests/integration/after-sales/`。檔頭註解與 `describe`、`it` 標題均須標註 `[SRS-ID][Case-ID]`，同檔有多案時逐案列明。

## 3. 需求追溯矩陣

表 2　本冊步驟實際驗證的需求。其他模組協作案例見[全案矩陣](../../README.md#matrix)。

| SRS ID | 需求摘要 | 對應案例 |
| --- | --- | --- |
| FR-004 | 檔案與信箱唯讀 | [INT-AFS-01](#int-afs-01) |
| FR-011 | 書籍頁及在售刊登 | [INT-AFS-01](#int-afs-01) |
| FR-015 | 確認收貨 | [INT-AFS-04](#int-afs-04) |
| FR-017 | 提出爭議 | [UT-AFS-01](#ut-afs-01)、[UT-AFS-02](#ut-afs-02)、[UT-AFS-03](#ut-afs-03)、[UT-AFS-04](#ut-afs-04)、[INT-AFS-03](#int-afs-03)、[INT-AFS-04](#int-afs-04) |
| FR-018 | 賣家回應與管理員裁決 | [UT-AFS-03](#ut-afs-03)、[UT-AFS-05](#ut-afs-05)、[UT-AFS-06](#ut-afs-06)、[UT-AFS-07](#ut-afs-07)、[UT-AFS-08](#ut-afs-08)、[UT-AFS-09](#ut-afs-09)、[INT-AFS-03](#int-afs-03) |
| FR-019 | 公開雙向評價 | [UT-AFS-10](#ut-afs-10)、[UT-AFS-11](#ut-afs-11)、[UT-AFS-12](#ut-afs-12)、[UT-AFS-13](#ut-afs-13)、[UT-AFS-14](#ut-afs-14)、[UT-AFS-15](#ut-afs-15)、[INT-AFS-01](#int-afs-01)、[INT-AFS-02](#int-afs-02) |
| FR-024 | 主動刪帳 | [UT-AFS-15](#ut-afs-15)、[UT-AFS-16](#ut-afs-16) |
| BR-004 | 取貨開始確認期 | [UT-AFS-02](#ut-afs-02) |
| BR-005 | 到期自動完成 | [UT-AFS-02](#ut-afs-02)、[INT-AFS-04](#int-afs-04) |
| BR-006 | 爭議前置狀態 | [UT-AFS-01](#ut-afs-01)、[INT-AFS-03](#int-afs-03)、[INT-AFS-04](#int-afs-04) |
| BR-007 | 書況不符與證據 | [UT-AFS-03](#ut-afs-03)、[UT-AFS-05](#ut-afs-05)、[INT-AFS-03](#int-afs-03) |
| BR-008 | 兩種裁決結果 | [UT-AFS-07](#ut-afs-07)、[UT-AFS-08](#ut-afs-08)、[UT-AFS-09](#ut-afs-09) |
| BR-009 | 評價資格與期限 | [UT-AFS-10](#ut-afs-10)、[UT-AFS-11](#ut-afs-11)、[UT-AFS-12](#ut-afs-12)、[INT-AFS-01](#int-afs-01)、[INT-AFS-02](#int-afs-02) |
| BR-011 | 賣家收件權限 | [INT-AFS-03](#int-afs-03) |
| BR-012 | 階段期限快照 | [UT-AFS-09](#ut-afs-09) |
| BR-013 | 取消下架與重上架 | [UT-AFS-08](#ut-afs-08) |
| NFR-002 | 合法訂單轉移 | [UT-AFS-01](#ut-afs-01)、[UT-AFS-08](#ut-afs-08)、[UT-AFS-09](#ut-afs-09)、[INT-AFS-03](#int-afs-03)、[INT-AFS-04](#int-afs-04) |
| NFR-005 | 身分與角色授權 | [UT-AFS-04](#ut-afs-04)、[UT-AFS-05](#ut-afs-05)、[UT-AFS-06](#ut-afs-06)、[UT-AFS-07](#ut-afs-07)、[UT-AFS-13](#ut-afs-13)、[INT-AFS-02](#int-afs-02)、[INT-AFS-03](#int-afs-03) |
| NFR-006 | 永久稽核 | [UT-AFS-08](#ut-afs-08) |
| NFR-007 | 圖片格式、解碼與大小 | [UT-AFS-04](#ut-afs-04)、[UT-AFS-06](#ut-afs-06)、[INT-AFS-03](#int-afs-03) |

## 4. 測試案例詳情

標題為測試目標，步驟表逐列列出預期結果與判定依據。所有輸入組合與步驟皆須符合。單元案例的狀態與錯誤以函式輸出、例外及替身呼叫判讀，資料庫提交結果由整合案例驗證。

<a id="ut-afs-01"></a>

### 4.1 UT-AFS-01　限待確認收貨提出爭議

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　本單買家、有效證據
- **測試輸入**　待出貨、運送中、已完成、已取消、爭議中

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐一呼叫 raiseDispute | 五種狀態均 409 INVALID_STATE_TRANSITION | FR-017、BR-006、NFR-002 |
| 2 | 核對呼叫紀錄 | 無新案件，未轉移訂單 | BR-006、NFR-002 |

<a id="ut-afs-02"></a>

### 4.2 UT-AFS-02　爭議受理的最後一毫秒

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　待確認，截止 D，證據完整
- **測試輸入**　買家請求 D−1 ms、D、D+1 ms

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 在 D 前一毫秒提出 | 受理並委派一次原子建案 | FR-017、BR-004 |
| 2 | 恰好及超過 D 再測 | 均 422 DEADLINE_EXPIRED，無寫入 | FR-017、BR-004、BR-005 |

<a id="ut-afs-03"></a>

### 4.3 UT-AFS-03　爭議原因、文字及附件數量

- **測試項目**　`after-sales.schema` · Vitest 單元 · P1
- **前置條件**　買賣雙方表單
- **測試輸入**　CONDITION_MISMATCH、其他原因、0／1／10／11 張、重複路徑

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 測買家附件及原因，說明取空白、1、2000、2001 字 | 僅指定原因、1～10 張、修剪後 1～2000 字通過，修剪後重複亦拒絕 | FR-017、BR-007 |
| 2 | 測賣家同樣文字與附件邊界 | 可省略附件得空陣列，可到 10 張，重複、超量或非法文字回 400 | FR-018、BR-007 |

<a id="ut-afs-04"></a>

### 4.4 UT-AFS-04　提案人與證據歸屬

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　待確認且未逾期，圖片服務可回缺檔
- **測試輸入**　賣家、第三人、買家引用他人或不存在圖片

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 非買家代提 | 403 FORBIDDEN，不建案 | FR-017、NFR-005 |
| 2 | 買家依序引用他人及遺失照片 | 403 與 422 IMAGE_NOT_FOUND，未提交 | FR-017、NFR-005、NFR-007 |
| 3 | 在買家表單夾帶其他 actorId | 嚴格 Schema 回 400，不採用用戶指定身分 | FR-017、NFR-005 |

<a id="ut-afs-05"></a>

### 4.5 UT-AFS-05　賣家回應與外部對話截圖

- **測試項目**　`dispute.service` · Vitest 單元 · P1
- **前置條件**　訂單爭議中，裁決為 PENDING
- **測試輸入**　賣家說明、實拍及合成外部對話截圖

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 由本案賣家提交回應 | 圖片查驗後呼叫 respondDisputeAtomic 一次 | FR-018、BR-007 |
| 2 | 改為其他賣家，再改為已裁決案件由本人送出 | 依序 403、409，原證據不變 | FR-018、NFR-005 |

<a id="ut-afs-06"></a>

### 4.6 UT-AFS-06　證據簽章需逐案精確授權

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　注入可計數的 StorageGateway，準備兩案
- **測試輸入**　雙方、管理員、第三人、停用及已刪帳者，兩組證據路徑

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 雙方與有效管理員各讀本案雙方附件 | 每次僅對 `dispute-evidence` 與該 path 呼叫一次簽章器，效期參數為 300 秒，原樣回傳 `signedUrl` 與 `expiresAt` | FR-018、NFR-005 |
| 2 | 測第三人、停用、刪帳、別案或類似前綴路徑及不存在案件 | 不存在 404，其餘 403，簽章零次 | FR-018、NFR-005、NFR-007 |
| 3 | 合法請求遇儲存服務中斷 | 503，不回可用連結 | FR-018 |

<a id="ut-afs-07"></a>

### 4.7 UT-AFS-07　裁決角色與二元選項

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　待裁決案件
- **測試輸入**　一般會員、有效管理員與第三種裁決值

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 會員送合法裁決 | 403，未委派 | FR-018、BR-008、NFR-005 |
| 2 | 解析兩種合法值、缺值及其他值 | 僅 BUYER_FAVORED、SELLER_FAVORED 通過 | FR-018、BR-008 |

<a id="ut-afs-08"></a>

### 4.8 UT-AFS-08　買家有理取消並下架

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　管理員、待裁決案件、LOCKED 刊登
- **測試輸入**　BUYER_FAVORED

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 核對原子裁決參數及替身結果 | 訂單 CANCELLED，刊登 INACTIVE，無評價期限啟動 | FR-018、BR-008、BR-013、NFR-002 |
| 2 | 檢查委派紀錄 | 原子裁決僅一次，操作者與案件相符。實際 DISPUTE_ADJUDICATE 寫入由 INT-ADM-05 驗證 | NFR-006 |

<a id="ut-afs-09"></a>

### 4.9 UT-AFS-09　賣家有理完成並拒絕再裁決

- **測試項目**　`dispute.service` · Vitest 單元 · P0
- **前置條件**　有效管理員，現行評價期 48 小時
- **測試輸入**　SELLER_FAVORED 及重送

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 核對首次裁決結果 | COMPLETED、SOLD，評價截止為完成後 48 小時 | FR-018、BR-008、BR-012、NFR-002 |
| 2 | 依已裁決狀態重送 | 409 INVALID_STATE_TRANSITION，原結果不變 | FR-018、BR-008 |

<a id="ut-afs-10"></a>

### 4.10 UT-AFS-10　未完成與取消均不可評價

- **測試項目**　`review.service` · Vitest 單元 · P0
- **前置條件**　本人參與且星等有效
- **測試輸入**　四種進行中狀態及取消，含買家有理

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 各狀態提交評價 | 皆 409 INVALID_STATE_TRANSITION | FR-019、BR-009 |
| 2 | 核對寫入次數 | 無新增評價或平均異動 | BR-009 |

<a id="ut-afs-11"></a>

### 4.11 UT-AFS-11　評價期限含等號拒絕

- **測試項目**　`review.service` · Vitest 單元 · P0
- **前置條件**　已完成，D 為完成後 336 小時
- **測試輸入**　買家或賣家首次評價

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | D−1 ms 送出 | 成功一次 | FR-019、BR-009 |
| 2 | 以原狀測 D 及 D+1 ms | 422 DEADLINE_EXPIRED，不提交 | FR-019、BR-009 |

<a id="ut-afs-12"></a>

### 4.12 UT-AFS-12　同一方同筆訂單限評一次

- **測試項目**　`review.service` · Vitest 單元 · P0
- **前置條件**　已完成且在期限內，替身模擬唯一鍵衝突
- **測試輸入**　同一評價者以不同星等重送

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 先送 5 星再送 1 星 | 首筆成功，次筆 409 CONFLICT | FR-019、BR-009 |
| 2 | 核對原紀錄 | 保留 5 星，無覆寫或重複列 | BR-009 |

<a id="ut-afs-13"></a>

### 4.13 UT-AFS-13　星等、選填評語與身分欄位

- **測試項目**　`after-sales.schema` · Vitest 單元 · P1
- **前置條件**　合法訂單 UUID
- **測試輸入**　星等缺漏、0、1、5、6、4.5，評語缺漏或 500／501 字

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 分組解析星等 | 1、5 通過，非法值 400，缺漏提示「請選擇 1～5 顆星等」 | FR-019 |
| 2 | 測評語並另夾帶 reviewerId | 無評語與 500 字通過，501 字或額外身分欄位拒絕 | FR-019、NFR-005 |

<a id="ut-afs-14"></a>

### 4.14 UT-AFS-14　公開平均不隨分頁重算

- **測試項目**　`review.service` · Vitest 單元 · P1
- **前置條件**　替身提供持久化 average_rating
- **測試輸入**　4.8 配一筆 5 星、4.8 配空頁、無評價

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 讀前兩頁結果 | 均回數字 4.8 | FR-019 |
| 2 | 讀未受評者 | 保留 null，無零分或除零錯誤 | FR-019 |

<a id="ut-afs-15"></a>

### 4.15 UT-AFS-15　刪帳後保留評語並更換署名

- **測試項目**　`review.service` · Vitest 單元 · P1
- **前置條件**　評價人已刪帳
- **測試輸入**　歷史 4 星，評語「書況相符」

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 讀公開列表 | 署名「已刪除使用者」 | FR-019、FR-024 |
| 2 | 核對星等與原文 | 仍為 4 星及原評語，無舊暱稱 | FR-019、FR-024 |

<a id="ut-afs-16"></a>

### 4.16 UT-AFS-16　未決爭議阻擋刪帳

- **測試項目**　`dispute.service` · Vitest 單元 · P1
- **前置條件**　分別以買賣雙方查詢
- **測試輸入**　PENDING 及兩種已裁決資料

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 有一未決案件時查 hasOpenDisputesForUser | 雙方均 true | FR-024 |
| 2 | 僅剩已裁決案件再查 | 雙方均 false | FR-024 |

<a id="int-afs-01"></a>

### 4.17 INT-AFS-01　平均評價跨三個公開介面一致

- **測試項目**　`review-average` · Vitest 整合 · P0
- **前置條件**　四筆已完成未逾期訂單，同一受評者另有在售書，對照者無評價
- **測試輸入**　依序 4、5、5、5 星

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 透過 submit_review_atomic 寫入並核對 users.average_rating | 末次 RPC 與資料庫皆為 4.8，對照者為 SQL NULL | FR-019、BR-009 |
| 2 | 比較公開評價單筆 5 星頁、Account 與 Browse | 三處均 4.8，未受評者均 null | FR-004、FR-011、FR-019 |

<a id="int-afs-02"></a>

### 4.18 INT-AFS-02　雙向互評、並行限評與不可變性

- **測試項目**　`review-immutable` · Vitest 整合 · P0
- **前置條件**　完成未逾期訂單，兩獨立連線與第三人
- **測試輸入**　同一買家兩次送出、賣家回評、第三人代評

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 買家並發送出，賣家送出後立即查公開列表，第三人再試 | 買家一成一敗 409，兩方向各一筆，對象正確立即公開，第三人被拒 | FR-019、BR-009、NFR-005 |
| 2 | 查唯一約束與不可變 Trigger，於隔離交易驗證更新與刪除 | 修改刪除均失敗，原兩筆及平均保留 | FR-019、BR-009 |

<a id="int-afs-03"></a>

### 4.19 INT-AFS-03　提出爭議、回應及私有圖片效期

- **測試項目**　`dispute-evidence` · Vitest 整合 · P0
- **前置條件**　隔離的真實 Storage 私有桶，雙方各有合成照片與截圖，待確認未逾期。另備由同一測試桶為同一物件合法簽發、已過期的網址
- **測試輸入**　書況不符說明、買家實拍、賣家文字及截圖

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 買家建案後讀訂單與案件 | 訂單 DISPUTED，賣家收件資訊隱藏，案件關聯正確且待裁決 | FR-017、BR-006、BR-011、NFR-002 |
| 2 | 賣家回應，雙方與管理員查詳情，第三人讀同案 | 前三者可見全部證據，第三人遭拒，無公開下載網址 | FR-018、BR-007、NFR-005 |
| 3 | 匿名直讀後，以授權身分請求簽章。記錄簽發請求起訖時間，核對 `expiresAt` 及簽章到期時間 `exp`，再讀取圖片 | 匿名被拒，兩個到期時間均落在請求起訖各加 300 秒的區間內（UTC，按秒比較），期內可讀 | FR-018、NFR-005、NFR-007 |
| 4 | 以已過期的測試網址再次請求同一物件，再經本案授權重新簽發 | 真實 Storage 拒絕過期網址，新網址可讀 | FR-018、NFR-005、NFR-007 |

**效期驗證**　[UT-AFS-06](#ut-afs-06) 固定檢查正式呼叫的 300 秒參數。步驟 4 可在測試準備階段由 Storage 另簽 1～2 秒網址，確認曾可讀並於到期後重讀。維持正式路由的 300 秒設定，不在 CI 等待五分鐘，也不記錄網址或簽章內容。

<a id="int-afs-04"></a>

### 4.20 INT-AFS-04　確認收貨與提爭議競爭

- **測試項目**　`dispute-race` · Vitest 整合 · P0
- **前置條件**　同一待確認訂單，兩請求皆於截止前送達
- **測試輸入**　兩連線交替先完成確認或建案

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 先提交確認再放行建案 | 完成且無爭議列，後者 409 | FR-015、FR-017、BR-006、NFR-002 |
| 2 | 先提交建案再放行確認，跨原截止執行排程 | 確認 409，僅一案且保持 DISPUTED，無自動完成 | FR-015、FR-017、BR-005、NFR-002 |
