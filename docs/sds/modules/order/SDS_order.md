# SDS-MOD-04：交易與物流履約模組（Order & Shipment Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-04` |
| 所屬模組 | 交易與物流履約模組（`order`） |
| 文件狀態 | **Template / 待下一階段撰寫** |
| 負責組員 | `TBD` |
| 對應程式碼目錄 | `app/pages/orders/`, `app/components/order/`, `server/api/orders/`, `server/modules/order/`, `tests/unit/order/` |
| 同資料夾圖檔規範 | 本模組後續新增之 `.mmd` 檔一律存放於本資料夾（例如 `./order_class_diagram.mmd`、`./order_checkout_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組為系統核心交易引擎，負責買家下單並原子鎖定刊登、完整凍結交易快照、賣家填寫模擬物流出貨、買家手動標記取貨與確認收貨、待出貨主動／逾期取消，以及收件個資依角色與訂單狀態的動態遮罩控制。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 不含線上金流付款、議價、賣家接單確認步驟、真實物流串接或超商門市查詢 API（Q-004, Q-006）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-012`** | 已登入、已驗證、未停用買家對非自己之 `ACTIVE` 刊登下單；立即鎖定刊登、防並發重複下單、凍結成交價與 7 項書目快照＋書況快照 | 主責（協作 `listing`） |
| **`FR-013`** | 賣家填寫自由文字物流方式（1～50 字）與模擬託運單號（1～100 字元英數連字號）標記出貨；訂單轉 `SHIPPING`，物流轉 `SHIPPED` | 主責 |
| **`FR-014`** | 模擬物流由買家於 `SHIPPING` 手動點選「已取貨」；物流轉 `DELIVERED`，訂單轉 `PENDING_CONFIRMATION` 並啟動確認計時 | 主責 |
| **`FR-015`** | 確認期限前買家確認收貨，或滿期限未提爭議時自動完成；訂單轉 `COMPLETED`，刊登轉 `SOLD` | 主責（自動完成協作 `shared-infra`） |
| **`FR-016`** | 待出貨且期限前買賣雙方直接取消，或滿期限自動取消；所有取消均將刊登轉 `INACTIVE` | 主責（自動取消協作 `shared-infra`） |
| **`BR-002`** | 下單成功立即鎖定刊登，防止同一刊登重複售出 | 主責 |
| **`BR-003`** | 出貨期限預設 72h；滿期限拒絕出貨，到期後 60 秒內自動取消 | 主責（協作 `shared-infra`） |
| **`BR-004`** | 取貨起算確認期限預設 72h；滿期限拒絕確認收貨或提出爭議 | 主責 |
| **`BR-005`** | 確認期限屆滿且未提爭議，60 秒內自動確認收貨並完成訂單 | 主責（協作 `shared-infra`） |
| **`BR-011`** | 買家收件資訊僅於 `PENDING_SHIPMENT`、`SHIPPING`、`PENDING_CONFIRMATION` 對該筆訂單賣家可見；其餘狀態隱藏 | 主責 |
| **`BR-012`** | 各階段開始計時時快照當下期限設定，開始後不受管理員後續調整影響 | 主責 |
| **`BR-013`** | 所有取消情況（主動、逾期、裁決買家有理）均將刊登轉 `INACTIVE`，不自動恢復可售 | 主責 |
| **`NFR-002`** | 訂單 6 狀態嚴格依合法轉移表轉換，拒絕流程外轉移 | 主責 |
| **`NFR-003`** | 並發下單競爭時僅一位成功，其餘不建單並顯示提示 | 主責 |
| **`NFR-008`** | 下單個資最小化（宅配：姓名／電話／地址；超商：姓名／電話／超商名稱／門市名稱） | 主責 |
| **`NFR-009`** | 收件資訊依角色與狀態限制存取 | 主責（協作 `admin`） |

---

## 2. 元件設計說明（Component Design Description）

<!-- TODO: 下一階段依 server/modules/order/ 結構填寫 Service / StateMachine / Policy / Repository 職責 -->

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `OrderService` | `server/modules/order/order.service.ts` | `TBD` | `TBD` |
| `OrderStateMachine` | `server/modules/order/order.state-machine.ts` | `TBD` | `TBD` |
| `OrderPolicy` | `server/modules/order/order.policy.ts` | `TBD` | `TBD` |
| `OrderRepository` | `server/modules/order/order.repository.ts` | `TBD` | `TBD` |

> **類別圖預留區**：`TBD`（建立 `./order_class_diagram.mmd` 並於此處內嵌同步 Mermaid 語法）

---

## 3. 核心流程與演算法（Workflows and Algorithms）

<!-- TODO: 下一階段補齊各核心流程步驟、原子鎖定 RPC 演算法與同資料夾循序圖 .mmd -->

預計涵蓋之核心流程：
1. 並發下單原子鎖定與完整快照建立（`FR-012`, `BR-002`, `NFR-003`） — `TBD`
2. 賣家填寫物流並標記出貨（含即時時間閘門 `now < ship_deadline`）（`FR-013`, `BR-003`） — `TBD`
3. 買家標記已取貨與啟動確認計時（`FR-014`, `BR-004`, `BR-012`） — `TBD`
4. 買家確認收貨／待出貨主動取消與刊登聯動（`FR-015`, `FR-016`, `BR-013`） — `TBD`
5. 訂單查詢與收件個資動態遮罩演算（`BR-011`, `NFR-009`） — `TBD`

---

## 4. 模組介面規格（Component Interfaces）

<!-- TODO: 下一階段填寫完整 HTTP Endpoint、Service 公開方法簽章、Zod Schema 與錯誤碼 -->

### 4.1 REST API Endpoints（`server/api/orders/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TBD` | `TBD` | `requireVerifiedUser` / Buyer / Seller | `shared/schemas/order.schema.ts` | `TBD` | `FR-012`～`FR-016` |

### 4.2 公開 Service 介面與錯誤碼

- **公開 Service 方法**：`TBD`（供 `after-sales`、`admin` 與 `account` 刪帳前置檢查呼叫）
- **錯誤碼與訊息清單**：`TBD`（含「此刊登已被下單，無法購買」）

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: 下一階段補充買賣雙方隔離（僅限本人參與訂單）、收件個資欄位遮罩策略與 PostgreSQL RPC 防並發細節 -->

- **角色與訂單參與者隔離**：`TBD`
- **收件個資遮罩矩陣（`BR-011`, `NFR-009`）**：`TBD`
- **其他非適用法規資安條款**：醫療器材資安條款標註 `N/A`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: 下一階段填寫 orders / shipments 資料表欄位、7 項書目快照欄位、部分索引（partial index）、RLS 與 Atomic RPC 清單 -->

- **資料表與約束**：`TBD`
- **PostgreSQL RPC Functions**：`TBD`（下單原子鎖定 RPC、狀態轉移 RPC）

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-012` | `TBD` | `TBD` |
| `FR-013` | `TBD` | `TBD` |
| `FR-014` | `TBD` | `TBD` |
| `FR-015` | `TBD` | `TBD` |
| `FR-016` | `TBD` | `TBD` |
| `BR-002` | `TBD` | `TBD` |
| `BR-003` | `TBD` | `TBD` |
| `BR-004` | `TBD` | `TBD` |
| `BR-005` | `TBD` | `TBD` |
| `BR-011` | `TBD` | `TBD` |
| `BR-012` | `TBD` | `TBD` |
| `BR-013` | `TBD` | `TBD` |
| `NFR-002` | `TBD` | `TBD` |
| `NFR-003` | `TBD` | `TBD` |
| `NFR-008` | `TBD` | `TBD` |
| `NFR-009` | `TBD` | `TBD` |

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: 下一階段補齊 tests/unit/order/*.spec.ts 測試案例（重點：狀態機非法轉移、滿期限邊界 now === deadline、收件個資遮罩；銜接 HW5 Part B） -->

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-ORD-01` | `TBD` | `TBD` | `TBD` |
