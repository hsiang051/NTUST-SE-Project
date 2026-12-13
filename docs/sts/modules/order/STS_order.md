# 交易與物流履約測試規格書（STS）

[回 STS 總覽](../../README.md) · [SRS v1.0](../../../SRS.md) · [SDS-MOD-04 v1.1](../../../sds/modules/order/SDS_order.md)

**二手書交易平台 MVP** · v0.2 · 2026-12-12 · 正式基線待具名簽核，尚未執行

## 1. 簡介

依 SRS §4.1 驗證訂單建立、六狀態轉移、收件權限、交易快照及模擬出貨取貨。

### 1.1 測試範圍與共用前提

預設買賣家不同，刊登上架中，宅配使用合成姓名、七個 0 組成的電話與「測試地址甲」。超商改填「測試超商」和「測試門市」。所有單號均為模擬值。

本冊各案採用頁首版本及日期，均可獨立建立資料，無前置或後續案例相依。不同情境須從各自初始狀態重跑。環境、判定、異常處理、修訂與簽核沿用[總覽第 4 節及附錄](../../README.md#execution)。

## 2. 測試案例摘要

表 1　交易與物流履約的 25 個案例。點選編號可跳至步驟。檔名中的 {human,ai} 表示兩種來源後綴，僅建立實際撰寫的版本。

| 案例 ID | 測試目標 | 優先序 | 預定自動化檔名 |
| --- | --- | --- | --- |
| [UT-ORD-01](#ut-ord-01) | 九組合法訂單轉移 | P0 | `order.state-machine.{human,ai}.spec.ts` |
| [UT-ORD-02](#ut-ord-02) | 拒絕其餘 45 組狀態事件 | P0 | `order.state-machine.{human,ai}.spec.ts` |
| [UT-ORD-03](#ut-ord-03) | 伺服器收件時間必須早於截止 | P0 | `order.policy.{human,ai}.spec.ts` |
| [UT-ORD-04](#ut-ord-04) | 賣家收件資訊依狀態遮罩 | P0 | `order.policy.{human,ai}.spec.ts` |
| [UT-ORD-05](#ut-ord-05) | 買家本人與無關會員的查閱權 | P0 | `order.policy.{human,ai}.spec.ts` |
| [UT-ORD-06](#ut-ord-06) | 宅配及超商收件資料最小集合 | P0 | `order.schema.{human,ai}.spec.ts` |
| [UT-ORD-07](#ut-ord-07) | 同一帳號不可自購 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-08](#ut-ord-08) | 競爭下單失敗提示 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-09](#ut-ord-09) | 物流方式與模擬單號格式 | P1 | `order.schema.{human,ai}.spec.ts` |
| [UT-ORD-10](#ut-ord-10) | 僅賣家得於期限前出貨 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-11](#ut-ord-11) | 取貨啟動確認期限 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-12](#ut-ord-12) | 確認收貨與逾期拒絕 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-13](#ut-ord-13) | 任一方均可直接取消待出貨訂單 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-14](#ut-ord-14) | 出貨後禁止人工取消 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-15](#ut-ord-15) | 建單時凍結書目、成交價及出貨截止 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-16](#ut-ord-16) | 訂單詳情拒絕第三人 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-17](#ut-ord-17) | 管理員收件查閱須先完成稽核 | P0 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-18](#ut-ord-18) | 刪帳前判定未結訂單 | P1 | `order.service.{human,ai}.spec.ts` |
| [UT-ORD-19](#ut-ord-19) | 出貨取貨 RPC 的物流投影 | P1 | `order.repository.{human,ai}.spec.ts` |
| [UT-ORD-20](#ut-ord-20) | 一般後台詳情不讀個資 | P0 | `order.service.{human,ai}.spec.ts` |
| [INT-ORD-01](#int-ord-01) | 實際出貨取貨與缺物流回滾 | P0 | `shipment.{human,ai}.spec.ts` |
| [INT-ORD-02](#int-ord-02) | 兩買家同時下單只能成交一次 | P0 | `checkout-race.{human,ai}.spec.ts` |
| [INT-ORD-03](#int-ord-03) | 下單資格、資料限制與歷史快照 | P0 | `checkout.{human,ai}.spec.ts` |
| [INT-ORD-04](#int-ord-04) | 訂單 API、列與欄位授權一致 | P0 | `order-access.{human,ai}.spec.ts` |
| [INT-ORD-05](#int-ord-05) | 鎖等待跨越期限與已提交轉移 | P0 | `deadline-race.{human,ai}.spec.ts` |

單元測試放在 `tests/unit/order/`，其餘放在 `tests/integration/order/`。檔頭註解與 `describe`、`it` 標題均須標註 `[SRS-ID][Case-ID]`，同檔有多案時逐案列明。

[人工與 AI 比較範圍](../../README.md#comparison) 為 UT-ORD-01～05。兩組均須涵蓋狀態機兩案及政策三案，使用相同版本的兩個完整來源檔。

## 3. 需求追溯矩陣

表 2　本冊步驟實際驗證的需求。其他模組協作案例見[全案矩陣](../../README.md#matrix)。

| SRS ID | 需求摘要 | 對應案例 |
| --- | --- | --- |
| FR-004 | 檔案與信箱唯讀 | [UT-ORD-07](#ut-ord-07) |
| FR-012 | 下單及成交快照 | [UT-ORD-06](#ut-ord-06)、[UT-ORD-07](#ut-ord-07)、[UT-ORD-08](#ut-ord-08)、[UT-ORD-15](#ut-ord-15)、[INT-ORD-02](#int-ord-02)、[INT-ORD-03](#int-ord-03) |
| FR-013 | 賣家出貨 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-09](#ut-ord-09)、[UT-ORD-10](#ut-ord-10)、[UT-ORD-19](#ut-ord-19)、[INT-ORD-01](#int-ord-01)、[INT-ORD-04](#int-ord-04) |
| FR-014 | 買家取貨 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-11](#ut-ord-11)、[UT-ORD-19](#ut-ord-19)、[INT-ORD-01](#int-ord-01)、[INT-ORD-04](#int-ord-04) |
| FR-015 | 確認收貨 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-12](#ut-ord-12)、[INT-ORD-04](#int-ord-04) |
| FR-016 | 取消訂單 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-13](#ut-ord-13)、[UT-ORD-14](#ut-ord-14)、[INT-ORD-04](#int-ord-04)、[INT-ORD-05](#int-ord-05) |
| FR-017 | 提出爭議 | [UT-ORD-01](#ut-ord-01) |
| FR-018 | 賣家回應與管理員裁決 | [UT-ORD-01](#ut-ord-01) |
| FR-022 | 訂單查閱 | [UT-ORD-20](#ut-ord-20) |
| FR-024 | 主動刪帳 | [UT-ORD-18](#ut-ord-18) |
| BR-002 | 下單立即鎖定 | [UT-ORD-08](#ut-ord-08)、[INT-ORD-02](#int-ord-02) |
| BR-003 | 出貨期限與自動取消 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-03](#ut-ord-03)、[UT-ORD-10](#ut-ord-10)、[UT-ORD-15](#ut-ord-15)、[INT-ORD-05](#int-ord-05) |
| BR-004 | 取貨開始確認期 | [UT-ORD-03](#ut-ord-03)、[UT-ORD-11](#ut-ord-11)、[UT-ORD-12](#ut-ord-12)、[INT-ORD-01](#int-ord-01)、[INT-ORD-05](#int-ord-05) |
| BR-005 | 到期自動完成 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-03](#ut-ord-03)、[UT-ORD-12](#ut-ord-12)、[INT-ORD-05](#int-ord-05) |
| BR-008 | 兩種裁決結果 | [UT-ORD-01](#ut-ord-01) |
| BR-011 | 賣家收件權限 | [UT-ORD-04](#ut-ord-04)、[UT-ORD-12](#ut-ord-12)、[UT-ORD-13](#ut-ord-13)、[UT-ORD-16](#ut-ord-16)、[INT-ORD-04](#int-ord-04) |
| BR-012 | 階段期限快照 | [UT-ORD-15](#ut-ord-15) |
| BR-013 | 取消下架與重上架 | [UT-ORD-13](#ut-ord-13)、[UT-ORD-14](#ut-ord-14)、[INT-ORD-03](#int-ord-03) |
| NFR-002 | 合法訂單轉移 | [UT-ORD-01](#ut-ord-01)、[UT-ORD-02](#ut-ord-02)、[UT-ORD-14](#ut-ord-14)、[INT-ORD-01](#int-ord-01)、[INT-ORD-02](#int-ord-02)、[INT-ORD-04](#int-ord-04)、[INT-ORD-05](#int-ord-05) |
| NFR-003 | 禁止重複售出 | [UT-ORD-08](#ut-ord-08)、[INT-ORD-02](#int-ord-02) |
| NFR-005 | 身分與角色授權 | [UT-ORD-10](#ut-ord-10)、[UT-ORD-11](#ut-ord-11)、[UT-ORD-16](#ut-ord-16)、[UT-ORD-17](#ut-ord-17)、[INT-ORD-03](#int-ord-03)、[INT-ORD-04](#int-ord-04) |
| NFR-006 | 永久稽核 | [UT-ORD-17](#ut-ord-17)、[UT-ORD-20](#ut-ord-20) |
| NFR-008 | 最少必要個資 | [UT-ORD-06](#ut-ord-06)、[INT-ORD-03](#int-ord-03) |
| NFR-009 | 收件資訊存取 | [UT-ORD-04](#ut-ord-04)、[UT-ORD-05](#ut-ord-05)、[UT-ORD-16](#ut-ord-16)、[UT-ORD-17](#ut-ord-17)、[UT-ORD-19](#ut-ord-19)、[UT-ORD-20](#ut-ord-20)、[INT-ORD-04](#int-ord-04) |

## 4. 測試案例詳情

標題為測試目標，步驟表逐列列出預期結果與判定依據。所有輸入組合與步驟皆須符合。單元案例的狀態與錯誤以函式輸出、例外及替身呼叫判讀，資料庫提交結果由整合案例驗證。

<a id="ut-ord-01"></a>

### 4.1 UT-ORD-01　九組合法訂單轉移

- **測試項目**　`order.state-machine` · Vitest 單元 · P0
- **前置條件**　依 SRS §4.1 建立獨立期望表，建立事件另驗
- **測試輸入**　六狀態與 SDS §3.3 的九種事件

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 依序測待出貨 SHIP、運送中 PICKUP、待確認 CONFIRM_RECEIPT | 依序轉運送中、待確認、完成 | FR-013、FR-014、FR-015、NFR-002 |
| 2 | 待出貨測 CANCEL_MANUAL、AUTO_CANCEL_EXPIRED，待確認測 AUTO_COMPLETE_EXPIRED | 前兩者取消，後者完成 | FR-016、BR-003、BR-005、NFR-002 |
| 3 | 待確認測 RAISE_DISPUTE，再分測 ADJUDICATE_BUYER_FAVORED、ADJUDICATE_SELLER_FAVORED | 先轉爭議處理中，分支為取消或完成，九組 canTransition 皆 true | FR-017、FR-018、BR-008、NFR-002 |

<a id="ut-ord-02"></a>

### 4.2 UT-ORD-02　拒絕其餘 45 組狀態事件

- **測試項目**　`order.state-machine` · Vitest 單元 · P0
- **前置條件**　獨立列舉合法九組，勿從待測函式推算
- **測試輸入**　6 × 9 組扣除合法組合

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐組呼叫 canTransition、assertTransition | 45 組全為 false 且拋 409 INVALID_STATE_TRANSITION | NFR-002 |
| 2 | 單獨核對已取消及完成的允許事件 | 均為終態，無任何可用事件 | NFR-002 |

<a id="ut-ord-03"></a>

### 4.3 UT-ORD-03　伺服器收件時間必須早於截止

- **測試項目**　`order.policy` · Vitest 單元 · P0
- **前置條件**　固定出貨及確認截止 D
- **測試輸入**　receivedAt 為 D−1 ms、D、D+1 ms

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 對兩種期限測前一毫秒 | 均通過，不依前端時鐘 | BR-003、BR-004、BR-005 |
| 2 | 測恰好及晚一毫秒 | 均 422 DEADLINE_EXPIRED | BR-003、BR-004、BR-005 |

<a id="ut-ord-04"></a>

### 4.4 UT-ORD-04　賣家收件資訊依狀態遮罩

- **測試項目**　`order.policy` · Vitest 單元 · P0
- **前置條件**　本人為此單賣家
- **測試輸入**　六種訂單狀態、同一組合成收件資料

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 對待出貨、運送中、待確認呼叫 maskRecipientPii | 三者保留完整適用欄位 | BR-011、NFR-009 |
| 2 | 改為爭議中、完成、取消 | 三者均為 null | BR-011、NFR-009 |

<a id="ut-ord-05"></a>

### 4.5 UT-ORD-05　買家本人與無關會員的查閱權

- **測試項目**　`order.policy` · Vitest 單元 · P0
- **前置條件**　買家與第三人 UUID 不同
- **測試輸入**　六狀態，各兩種身分

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以本人呼叫 canViewRecipientPii | 六組 true | NFR-009 |
| 2 | 以第三人重跑 | 六組 false | NFR-009 |

<a id="ut-ord-06"></a>

### 4.6 UT-ORD-06　宅配及超商收件資料最小集合

- **測試項目**　`order.schema` · Vitest 單元 · P0
- **前置條件**　合法 listingId，欄位逐一抽換
- **測試輸入**　宅配 HOME_DELIVERY 和超商 CONVENIENCE_STORE，必填文字測 1 字與上限，電話測 7 及 20 字

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以姓名電話加地址或加超商及門市名稱解析兩組 | 均通過，姓名至多 100、電話 7～20、地址至多 300、超商 50、門市 100 字，含端點 | FR-012、NFR-008 |
| 2 | 逐一刪去必要欄位、輸入空白、超出上限 1 字、6 字或含字母電話 | 均拒絕並指向錯誤欄位 | NFR-008 |
| 3 | 混入另一類欄位、idNumber 或生日 | 400 VALIDATION_ERROR，不保留額外資料 | NFR-008 |

<a id="ut-ord-07"></a>

### 4.7 UT-ORD-07　同一帳號不可自購

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　有效已驗證賣家
- **測試輸入**　actor.userId 等於在售刊登 sellerId

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 以完整收件資料下單 | 403 FORBIDDEN | FR-004、FR-012 |
| 2 | 核對原子建單呼叫 | 零次，仍可售 | FR-012 |

<a id="ut-ord-08"></a>

### 4.8 UT-ORD-08　競爭下單失敗提示

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　Repository 模擬 LISTING_ALREADY_ORDERED
- **測試輸入**　另一買家的有效請求

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫 createOrder | 409 LISTING_ALREADY_ORDERED，訊息「此刊登已被下單，無法購買」 | FR-012、BR-002、NFR-003 |
| 2 | 檢查呼叫紀錄 | 僅嘗試一次，無額外建單 | BR-002、NFR-003 |

<a id="ut-ord-09"></a>

### 4.9 UT-ORD-09　物流方式與模擬單號格式

- **測試項目**　`order.schema` · Vitest 單元 · P1
- **前置條件**　ShipOrderSchema
- **測試輸入**　方式 1、50 字含外圍空白，單號 A、TW-2026-001、100 字英數

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 解析合法組合 | 修剪後通過，保留連字號 | FR-013 |
| 2 | 逐欄測缺漏、全空白、方式 51 字、單號 101 字、中文或 @ | 均拒絕並標示對應欄位 | FR-013 |

<a id="ut-ord-10"></a>

### 4.10 UT-ORD-10　僅賣家得於期限前出貨

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　待出貨，出貨截止 D
- **測試輸入**　合法物流，賣家與買家

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 賣家於 D 及 D+1 ms 呼叫 markShipped | 422 DEADLINE_EXPIRED，RPC 零次 | FR-013、BR-003 |
| 2 | 買家於 D−1 ms 呼叫 | 403，未寫入物流 | FR-013、NFR-005 |

<a id="ut-ord-11"></a>

### 4.11 UT-ORD-11　取貨啟動確認期限

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　運送中且已有 SHIPPED 物流
- **測試輸入**　同一訂單買賣雙方，預設設定

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 買家呼叫 markPickedUp | PENDING_CONFIRMATION、DELIVERED，從取貨時間起算 72 小時 | FR-014、BR-004 |
| 2 | 重建原狀由賣家取貨 | 403，未更新 | FR-014、NFR-005 |

<a id="ut-ord-12"></a>

### 4.12 UT-ORD-12　確認收貨與逾期拒絕

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　待確認、無爭議、確認截止 D
- **測試輸入**　買家在 D 前及 D 時請求

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 在 D−1 ms 確認並檢視賣家投影 | COMPLETED，刊登 SOLD，賣家不見收件資訊 | FR-015、BR-004、BR-011 |
| 2 | 原狀於 D 再測 | 422，無人工完成寫入 | FR-015、BR-004、BR-005 |

<a id="ut-ord-13"></a>

### 4.13 UT-ORD-13　任一方均可直接取消待出貨訂單

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　待出貨且未逾期
- **測試輸入**　買家、賣家各一筆

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 各呼叫 cancelOrder，不取得對方確認 | 均為 CANCELLED，刊登 INACTIVE | FR-016、BR-013 |
| 2 | 檢查保留的訂單與賣家投影 | 快照保留，賣家收件欄位為 null | BR-011、BR-013 |

<a id="ut-ord-14"></a>

### 4.14 UT-ORD-14　出貨後禁止人工取消

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　一筆運送中、一筆待確認
- **測試輸入**　兩方各測兩種狀態

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 提交取消 | 四組皆回 409 INVALID_STATE_TRANSITION | FR-016、NFR-002 |
| 2 | 檢查寫入紀錄 | 不提交取消，不改變刊登 | BR-013、NFR-002 |

<a id="ut-ord-15"></a>

### 4.15 UT-ORD-15　建單時凍結書目、成交價及出貨截止

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　建立時價格 250，書況有畫線，預設設定
- **測試輸入**　含 ISBN、書名、作者、出版社、版次、分類、封面的書目

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 比對建單結果 | 七欄與 snapshotCondition 相符，closingPrice=250，截止為建單時間加 72 小時 | FR-012、BR-003 |
| 2 | 替換即時書目、價格、書況及期限設定再讀歷史 DTO | 仍回原七欄、原價原書況及原截止 | FR-012、BR-012 |

<a id="ut-ord-16"></a>

### 4.16 UT-ORD-16　訂單詳情拒絕第三人

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　已完成訂單
- **測試輸入**　無關會員與該單賣家

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 無關會員受 User Client / RLS 阻擋（查無列）讀 getOrderDetail；另測非參與者取得列之縱深防禦 | RLS 阻擋回 404 NOT_FOUND、非參與者列回 403 FORBIDDEN，皆無詳情且不查個資 | NFR-005、NFR-009 |
| 2 | 改由賣家讀取 | isRecipientPiiMasked=true，recipientPii=null | BR-011、NFR-009 |

<a id="ut-ord-17"></a>

### 4.17 UT-ORD-17　管理員收件查閱須先完成稽核

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　注入 Order Repository 替身（模擬 `findRecipientPiiForAdmin` 呼叫同交易稽核 RPC）
- **測試輸入**　已驗證訂單或爭議情境、錯誤 ID 及無效角色

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 有效管理員帶入已驗證情境呼叫 `getRecipientPiiForAdmin`，分別讓 `findRecipientPiiForAdmin` 成功或失敗 | 成功以對應驗證後情境委派 `findRecipientPiiForAdmin` 並只回收件 DTO；失敗回 500 且無收件個資 | NFR-006、NFR-009 |
| 2 | 改為無效角色或情境不符 | 拒絕，不呼叫 `findRecipientPiiForAdmin`、無查閱稽核提交 | NFR-005、NFR-009 |

<a id="ut-ord-18"></a>

### 4.18 UT-ORD-18　刪帳前判定未結訂單

- **測試項目**　`order.service` · Vitest 單元 · P1
- **前置條件**　分買賣身分準備訂單
- **測試輸入**　四種非終態和兩種終態

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 各放一筆非終態，呼叫 hasOpenOrdersForUser | 包含爭議在內四組皆 true | FR-024 |
| 2 | 僅有完成、已取消或無訂單 | 均 false | FR-024 |

<a id="ut-ord-19"></a>

### 4.19 UT-ORD-19　出貨取貨 RPC 的物流投影

- **測試項目**　`order.repository` · Vitest 單元 · P1
- **前置條件**　真實 Repository 注入 RPC 替身
- **測試輸入**　已知出貨及取貨時間、物流方式與單號

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 比對兩次結果及操作者投影 | 出貨有方法、單號、SHIPPED、出貨時間且取貨時間為 null，取貨為 DELIVERED 及指定時間，各保留合法收件投影 | FR-013、FR-014、NFR-009 |
| 2 | 改為缺少必要物流欄位 | 500，不回不完整結果 | FR-013、FR-014 |

<a id="ut-ord-20"></a>

### 4.20 UT-ORD-20　一般後台詳情不讀個資

- **測試項目**　`order.service` · Vitest 單元 · P0
- **前置條件**　有效管理員，監看查詢欄位
- **測試輸入**　普通詳情請求

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 呼叫 getOrderDetailForAdmin | 遮罩為 true，收件資料為 null | FR-022、NFR-009 |
| 2 | 檢查資料及稽核呼叫 | 僅安全欄位，零個資查詢及查閱稽核 | NFR-006、NFR-009 |

<a id="int-ord-01"></a>

### 4.21 INT-ORD-01　實際出貨取貨與缺物流回滾

- **測試項目**　`shipment` · Vitest 整合 · P0
- **前置條件**　待出貨與異常 SHIPPING 無物流訂單各一
- **測試輸入**　物流方式「宅配測試」、單號 TW-2026-001、手動取貨

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 依序出貨及取貨，每次比對 RPC 回應與 orders、shipments | 物流關聯唯一，方法、單號、兩時間及狀態等於庫內值，取貨後才有確認期限 | FR-013、FR-014、BR-004 |
| 2 | 對缺物流的訂單取貨 | 500，訂單狀態、期限及時間戳逐欄不變 | FR-014、NFR-002 |

<a id="int-ord-02"></a>

### 4.22 INT-ORD-02　兩買家同時下單只能成交一次

- **測試項目**　`checkout-race` · Vitest 整合 · P0
- **前置條件**　兩個有效買家不同連線，同一 ACTIVE 刊登
- **測試輸入**　兩份有效收件表單，用同步點同時送出

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 並行 POST /api/orders，交換先取得鎖者重跑 | 每輪一筆 201，另一筆 409 LISTING_ALREADY_ORDERED 並提示「此刊登已被下單，無法購買」 | FR-012、BR-002、NFR-003 |
| 2 | 從第三連線核對提交結果 | 僅勝方一筆待出貨，買賣家、刊登、時間與快照正確，已 LOCKED，無付款或接受步驟 | FR-012、BR-002、NFR-002、NFR-003 |

<a id="int-ord-03"></a>

### 4.23 INT-ORD-03　下單資格、資料限制與歷史快照

- **測試項目**　`checkout` · Vitest 整合 · P0
- **前置條件**　四狀態刊登，賣家兼買家
- **測試輸入**　匿名、未驗證、停用、自購、合格買家

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 對在售刊登測前四種身分，再以合法買家測非在售 | 匿名 401，其餘資格錯誤 403，非在售 409，均無新單 | FR-012、NFR-005 |
| 2 | 分別送跨類別收件表單與合規的兩類表單 | 非法 400，合法各有獨立訂單，僅存適用欄位 | FR-012、NFR-008 |
| 3 | 取消後改價與書況再上架，重讀舊單 | 原七項書目、成交價、書況及已取消狀態不變 | FR-012、BR-013 |

<a id="int-ord-04"></a>

### 4.24 INT-ORD-04　訂單 API、列與欄位授權一致

- **測試項目**　`order-access` · Vitest 整合 · P0
- **前置條件**　六狀態各有兩種收件方式，區分買賣家、第三人、管理員與匿名
- **測試輸入**　訂單列表、詳情與 User Client 直接查詢

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 逐格比對本人與賣家結果 | 買家詳情皆可見，賣家限待出貨、運送中、待確認，列表不含個資 | BR-011、NFR-009 |
| 2 | 第三人與匿名讀他人訂單，管理員讀普通後台，再用各身分直接選取受限欄 | 第三人及匿名無他人資料（會員詳情回 404），後台遮罩，瀏覽器角色無法直接讀受限欄；`0007_order_rpcs.sql` 的顯式查閱於同一交易重驗管理員並追加稽核；用兩條連線確認停用先提交時拒絕查閱且無成功稽核，稽核失敗時亦不回傳個資 | NFR-005、NFR-009 |
| 3 | 第三人分別嘗試出貨、取貨、確認及取消 | 各 403，無狀態變更 | FR-013、FR-014、FR-015、FR-016、NFR-005、NFR-002 |

<a id="int-ord-05"></a>

### 4.25 INT-ORD-05　鎖等待跨越期限與已提交轉移

- **測試項目**　`deadline-race` · Vitest 整合 · P0
- **前置條件**　真實 RPC，伺服器接收時點可控，分別備待出貨、待確認訂單
- **測試輸入**　出貨、人工取消、確認各測 D−1 ms、D、D+1 ms

| 步驟 | 操作 | 預期結果與通過條件 | SRS ID |
| --- | --- | --- | --- |
| 1 | 先持有列鎖，讓期內請求等待跨界才放行，不改原狀 | 依原 receivedAt 通過，非以取鎖時點拒絕 | BR-003、BR-004、FR-016 |
| 2 | 對仍未結轉者測 D 與之後的請求 | 全回 422，不新增物流、不人工結轉 | BR-003、BR-004、BR-005、FR-016 |
| 3 | 改讓另一合法轉移先提交，再放行舊狀態請求 | 409，先提交結果不被覆寫 | NFR-002 |
