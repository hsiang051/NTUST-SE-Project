# SDS-MOD-04：交易與物流履約模組（Order & Shipment Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-04` |
| 文件版本 | `v1.1` |
| 所屬模組 | 交易與物流履約模組（`order`） |
| 制定日期 | 2026-12-10 |
| 文件狀態 | **實作前設計基線候選（v1.1，依 #34 最終整合檢查更新）** |
| 負責組員 | `nash-101010` |
| 對應程式碼目錄 | `app/pages/orders/`, `app/components/order/`, `server/api/orders/`, `server/modules/order/`, `tests/unit/order/` |
| 同資料夾圖檔清單 | [order_class_diagram.mmd](./order_class_diagram.mmd)、[order_checkout_sequence.mmd](./order_checkout_sequence.mmd)、[order_fulfillment_sequence.mmd](./order_fulfillment_sequence.mmd) |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md)（v0.1.1） ｜ [設計決策](../../architecture/03_design_decisions.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [共用基礎設施 SDS](../shared-infra/SDS_shared_infra.md) ｜ [SRS.md](../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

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

### 1.2 資料表擁有權與跨模組協作邊界

| 協作對象 | 本模組擁有之資產／對外契約 | 跨模組存取規範（遵循 `DD-05` Law of Demeter） |
| :--- | :--- | :--- |
| **本模組（`order`）** | `public.orders`、`public.shipments`、下單與履約原子 RPC | 僅由 `OrderService`／`SupabaseOrderRepository` 管理寫入；外部模組不得直接修改 `orders` 或 `shipments` |
| **`listing`** | 下單 RPC 內聯動 `listings.status`（`ACTIVE → LOCKED`、`LOCKED → SOLD / INACTIVE`） | `order` 不依賴 `ListingRepository`；取消轉 `INACTIVE` 後由 `listing` 模組提供賣家手動重上架（`FR-005`） |
| **`after-sales`** | 公開 `OrderService.getOrderContextForAfterSales()` 與狀態機邊界 | `after-sales` 透過公開介面與專屬爭議／裁決 RPC 串接 `PENDING_CONFIRMATION → DISPUTED → CANCELLED / COMPLETED` |
| **`admin`** | 公開 `listOrdersForAdmin()`、`getOrderDetailForAdmin()` 與 `getRecipientPiiForAdmin()` | 一般詳情固定遮罩，顯式收件個資查閱須留存稽核（`RECIPIENT_PII_VIEW`），不提供任何跳過流程或改狀態方法（`FR-022`） |
| **`account`** | 公開 `OrderService.hasOpenOrdersForUser()` | 供刪帳前置檢核（`FR-024`）判斷是否存在未結束訂單（`PENDING_SHIPMENT`、`SHIPPING`、`PENDING_CONFIRMATION`、`DISPUTED`） |
| **`shared-infra`** | `ServerGuards`、`SupabaseClientProvider`、`DeadlineClock`、`AuditLogService`、`pg_cron` `process_expired_orders()` | 統一使用 `isBeforeDeadline`、`AppError` 與雙 Client 分流；`pg_cron` 每 30 秒原子結轉 `ship_deadline <= NOW()` 與 `confirm_deadline <= NOW()` |

---

## 2. 元件設計說明（Component Design Description）

### 2.1 內部元件職責與依賴表

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| **`OrderService`** | `server/modules/order/order.service.ts` | 本模組對外唯一公開入口（遵循 `DD-05`）。編排下單、查詢、出貨、取貨、確認收貨、主動取消與跨模組查詢；協調守衛上下文、狀態機、時間閘門、收件個資動態遮罩與管理員稽核記錄 | `OrderRepository`, `OrderStateMachine`, `OrderPolicy`, `DeadlineClock`, `AuditLogService`, `AppError` |
| **`OrderStateMachine`** | `server/modules/order/order.state-machine.ts` | 純函式 6 狀態機（無 DB/IO 依賴）。維護合法狀態轉移表（`NFR-002`），提供 `canTransition`、`assertTransition`、`getAllowedEvents` 與 `isTerminalStatus`，嚴格拒絕所有流程外轉移 | `shared/types/order.ts` |
| **`OrderPolicy`** | `server/modules/order/order.policy.ts` | 純函式領域規則引擎。負責買家不可自購（`FR-012`）、參與者身分隔離（買家／賣家）、`now < deadline` 嚴格時間閘門（`BR-003`～`BR-005`, `BR-012`）與「角色 × 狀態」收件個資遮罩判斷（`BR-011`, `NFR-009`） | `shared/types/order.ts`, `DeadlineClock` |
| **`OrderRepository` / `SupabaseOrderRepository`** | `server/modules/order/order.repository.ts` | 定義持久化介面與 Supabase 實作。一般讀取與後台普通訂單列表／詳情採 `User Client`（`getUserClient(event)`，受 RLS 約束且僅讀非敏感欄位）；原子寫入 RPC、受 Policy 放行之收件個資讀取、後台顯式個資查閱與刪帳未結單檢查採 `Service Role Client`（`getServiceRoleClient()`） | `SupabaseClientProvider`, `shared/types/order.ts` |
| **前端頁面與元件** | `app/pages/orders/`, `app/components/order/` | 買賣雙方訂單列表、下單收件表單（宅配／超商切換）、模擬出貨／取貨／確認／取消操作 UI；僅透過 Nitro `/api/orders/*` 通訊，時間統一使用 `formatTaipeiDateTime()`（`NFR-001`） | `shared/schemas/order.schema.ts`, `shared/types/order.ts` |

### 2.2 模組類別與介面結構圖

原始圖檔（Diagrams as Code）：[order_class_diagram.mmd](./order_class_diagram.mmd)

```mermaid
classDiagram
    direction TB

    class OrderStatus {
        <<enumeration>>
        PENDING_SHIPMENT
        SHIPPING
        PENDING_CONFIRMATION
        COMPLETED
        CANCELLED
        DISPUTED
    }

    class DeliveryType {
        <<enumeration>>
        HOME_DELIVERY
        CONVENIENCE_STORE
    }

    class ShipmentStatus {
        <<enumeration>>
        SHIPPED
        DELIVERED
    }

    class OrderTransitionEvent {
        <<enumeration>>
        SHIP
        PICKUP
        CONFIRM_RECEIPT
        CANCEL_MANUAL
        AUTO_CANCEL_EXPIRED
        AUTO_COMPLETE_EXPIRED
        RAISE_DISPUTE
        ADJUDICATE_BUYER_FAVORED
        ADJUDICATE_SELLER_FAVORED
    }

    class BookSnapshot {
        +String title
        +String author
        +String isbn
        +String publisher
        +String edition
        +BookCategory category
        +String coverUrl
    }

    class RecipientPii {
        +DeliveryType deliveryType
        +String recipientName
        +String recipientPhone
        +String recipientAddress
        +String storeChain
        +String storeName
    }

    class Shipment {
        +UUID id
        +UUID orderId
        +String shippingMethod
        +String trackingNumber
        +ShipmentStatus status
        +DateTime shippedAt
        +DateTime pickedUpAt
    }

    class Order {
        +UUID id
        +UUID listingId
        +UUID buyerId
        +UUID sellerId
        +Integer closingPrice
        +BookSnapshot bookSnapshot
        +String snapshotCondition
        +OrderStatus status
        +RecipientPii recipientPii
        +UUID cancelledBy
        +String cancelReason
        +DateTime createdAt
        +DateTime updatedAt
        +DateTime shipDeadline
        +DateTime confirmDeadline
        +DateTime reviewDeadline
        +Shipment shipment
    }

    class OrderStateMachine {
        +canTransition(from, event) Boolean
        +assertTransition(from, event) OrderStatus
        +getAllowedEvents(status) OrderTransitionEvent[]
        +isTerminalStatus(status) Boolean
    }

    class OrderPolicy {
        +assertCanCreateOrder(actor, listing) void
        +assertParticipantRole(actorId, order, requiredRole) void
        +assertWithinDeadline(clock, now, deadline, stage) void
        +canViewRecipientPii(viewerRole, viewerId, order) Boolean
        +maskRecipientPii(viewerRole, viewerId, order) RecipientPii
    }

    class OrderRepository {
        <<interface>>
        +createOrderAtomic(params) OrderDetailDto
        +shipOrderAtomic(actor, params) FulfilledOrderDetail
        +markPickedUpAtomic(actor, orderId) FulfilledOrderDetail
        +confirmReceiptAtomic(params) OrderDetailDto
        +cancelOrderAtomic(params) OrderDetailDto
        +findOrderById(client, orderId) OrderRow
        +findOrdersByParticipant(client, userId, query) Page~OrderSummaryDto~
        +findOrdersForAdmin(actor, page) Page~AdminOrderSummary~
        +findMaskedOrderForAdmin(actor, orderId) MaskedOrderDetail
        +findRecipientPiiByOrderId(actor, orderId) RecipientPiiDto?
        +findRecipientPiiForAdmin(actor, orderId) RecipientPiiDto
        +hasOpenOrdersForUser(userId) Boolean
    }

    class SupabaseOrderRepository {
        -SupabaseClientProvider clientProvider
        +createOrderAtomic(params) OrderDetailDto
        +shipOrderAtomic(actor, params) FulfilledOrderDetail
        +markPickedUpAtomic(actor, orderId) FulfilledOrderDetail
        +confirmReceiptAtomic(params) OrderDetailDto
        +cancelOrderAtomic(params) OrderDetailDto
        +findOrderById(client, orderId) OrderRow
        +findOrdersByParticipant(client, userId, query) Page~OrderSummaryDto~
        +findOrdersForAdmin(actor, page) Page~AdminOrderSummary~
        +findMaskedOrderForAdmin(actor, orderId) MaskedOrderDetail
        +findRecipientPiiByOrderId(actor, orderId) RecipientPiiDto?
        +findRecipientPiiForAdmin(actor, orderId) RecipientPiiDto
        +hasOpenOrdersForUser(userId) Boolean
    }

    class OrderService {
        -OrderRepository repo
        -OrderStateMachine stateMachine
        -OrderPolicy policy
        -DeadlineClock clock
        -AuditLogService auditLog
        +createOrder(actor, input) OrderDetailDto
        +getOrderDetail(actor, event, orderId) OrderDetailDto
        +listMyOrders(actor, event, query) Page~OrderSummaryDto~
        +markShipped(actor, orderId, input, receivedAt) FulfilledOrderDetail
        +markPickedUp(actor, orderId) FulfilledOrderDetail
        +confirmReceipt(actor, orderId, receivedAt) OrderDetailDto
        +cancelOrder(actor, orderId, input, receivedAt) OrderDetailDto
        +getOrderDetailForAdmin(adminActor, orderId) MaskedOrderDetail
        +getRecipientPiiForAdmin(adminActor, orderId, verifiedContext) RecipientPiiDto
        +listOrdersForAdmin(actor, page) Page~AdminOrderSummary~
        +getOrderContextForAfterSales(orderId) OrderAfterSalesContext
        +hasOpenOrdersForUser(userId) Boolean
    }

    class SupabaseClientProvider {
        <<interface>>
        +getUserClient(event) SupabaseClient
        +getServiceRoleClient() SupabaseClient
    }

    class DeadlineClock {
        <<interface>>
        +nowUtc() Date
        +addHours(base, hours) Date
        +isBeforeDeadline(now, deadline) Boolean
        +formatTaipei(utcDate) String
    }

    class AuditLogService {
        <<interface>>
        +record(entry) void
    }

    class AppError {
        +ErrorCode code
        +Integer httpStatus
        +String message
        +Object details
    }

    OrderRepository <|.. SupabaseOrderRepository
    SupabaseOrderRepository --> SupabaseClientProvider
    OrderService --> OrderRepository
    OrderService --> OrderStateMachine
    OrderService --> OrderPolicy
    OrderService --> DeadlineClock
    OrderService --> AuditLogService
    OrderService ..> AppError : throws
    OrderPolicy ..> DeadlineClock : uses
    OrderPolicy ..> OrderStatus : checks
    OrderStateMachine ..> OrderStatus : validates
    OrderStateMachine ..> OrderTransitionEvent : maps
    Order *-- BookSnapshot
    Order o-- RecipientPii
    Order "1" o-- "0..1" Shipment
    Order --> OrderStatus
    RecipientPii --> DeliveryType
    Shipment --> ShipmentStatus
```

---

## 3. 核心流程與演算法（Workflows and Algorithms）

### 3.1 並發下單原子鎖定與完整快照建立（`FR-012`, `BR-002`, `BR-012`, `NFR-003`, `NFR-008`）

原始圖檔（Diagrams as Code）：[order_checkout_sequence.mmd](./order_checkout_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor BuyerA as 買家 A (先取得鎖)
    actor BuyerB as 買家 B (並發競爭)
    participant API as Nitro API (POST /api/orders)
    participant Guard as ServerGuards (requireVerifiedUser)
    participant Svc as OrderService
    participant Repo as SupabaseOrderRepository
    participant PG as PostgreSQL (create_order_atomic RPC)

    BuyerA->>API: POST /api/orders (listingId, deliveryType, 收件個資 NFR-008)
    BuyerB->>API: POST /api/orders (同一 listingId 同時送出)

    Note over API,Guard: 各自通過 CreateOrderSchema (.strict()) 與帳號／已驗證守衛
    API->>Guard: requireVerifiedUser(event)
    Guard-->>API: AuthContext (isActive=true, isEmailVerified=true)
    API->>Svc: createOrder(actor, input)
    Svc->>Repo: createOrderAtomic(buyerId, input)

    Note over Repo,PG: 僅能由 service_role 呼叫 RPC（已對 PUBLIC / anon / authenticated REVOKE EXECUTE）
    Repo->>PG: RPC create_order_atomic(buyerA, listingId, deliveryPayload)
    Repo->>PG: RPC create_order_atomic(buyerB, listingId, deliveryPayload)

    PG->>PG: BEGIN TRANSACTION（依帳號 UUID 先鎖買賣雙方，再鎖刊登）
    PG->>PG: 依 UUID 鎖住買賣雙方帳號，再鎖刊登並重驗
    PG->>PG: 檢核 seller_id != buyerA 與 status == 'ACTIVE'
    PG->>PG: 讀取 books 完整 7 項書目欄位＋成交價與書況說明
    PG->>PG: 讀取 system_settings.ship_deadline_hours (預設 72h, BR-012)
    PG->>PG: UPDATE public.listings SET status = 'LOCKED' (BR-002)
    PG->>PG: INSERT INTO public.orders (status='PENDING_SHIPMENT', 凍結快照與 ship_deadline)
    PG->>PG: COMMIT
    PG-->>Repo: 201 OrderDetailDto (Buyer A 建單成功)
    Repo-->>Svc: OrderDetailDto
    Svc-->>API: OrderDetailDto
    API-->>BuyerA: 201 Created (建立待出貨訂單，啟動出貨計時)

    Note over PG: Buyer B 待列鎖釋放後讀取已提交狀態
    PG->>PG: SELECT status FROM public.listings WHERE id = p_listing_id FOR UPDATE -> 'LOCKED'
    PG->>PG: RAISE EXCEPTION 'LISTING_ALREADY_ORDERED' (ROLLBACK，不建立重複訂單)
    PG-->>Repo: 錯誤碼 LISTING_ALREADY_ORDERED
    Repo-->>Svc: AppError(409, 'LISTING_ALREADY_ORDERED')
    Svc-->>API: 拋出 AppError
    API-->>BuyerB: 409 Conflict「此刊登已被下單，無法購買」
```

#### 下單原子鎖定與快照演算法步驟
1. **邊界驗證與守衛（Nitro 層）**：`POST /api/orders` 先以 `CreateOrderSchema`（`.strict()`）驗證收件方式與對應必要欄位（拒絕額外個資欄位如身分證字號或生日），再執行 `requireVerifiedUser(event)` 確認買家已登入、`isActive === true` 且 `isEmailVerified === true`。
2. **列鎖防競爭（PostgreSQL RPC 層）**：`OrderService.createOrder` 透過 `service_role` 呼叫 `public.create_order_atomic(...)`；先讀取賣家 ID，依 UUID 順序鎖定買賣雙方帳號並重驗，再鎖定刊登重驗賣家與狀態。帳號鎖和 Account 的停用／刪帳交易共用。
3. **前置條件核對**：
   - 若刊登不存在，回傳 `404 NOT_FOUND`。
   - 若 `listing.seller_id === p_buyer_id`，拋出 `403 FORBIDDEN`（不可購買自己的刊登）。
   - 若 `listing.status IN ('LOCKED', 'SOLD')`，立即中止交易並拋出 `409 LISTING_ALREADY_ORDERED`，訊息固定為「**此刊登已被下單，無法購買**」；若為 `INACTIVE`，回傳 `409 INVALID_STATE_TRANSITION`（「此刊登目前已下架，無法購買」）。
4. **7 項書目與價格／書況凍結（`FR-012`）**：於同一交易讀取 `public.books` 並將以下欄位完整複製寫入 `public.orders`，確保後續刊登價格或書目異動絕不影響既有訂單：
   - 成交價：`closing_price`（取當下 `listings.price`，NT\$1～100,000 整數）
   - 書況快照：`snapshot_condition`（取當下 `listings.condition_description`）
   - **完整 7 項書目快照**：`snapshot_book_title`、`snapshot_book_author`、`snapshot_book_isbn`、`snapshot_book_publisher`、`snapshot_book_edition`、`snapshot_book_category`、`snapshot_book_cover_url`。
5. **出貨期限快照（`BR-012`）**：讀取 `public.system_settings.ship_deadline_hours`（預設 `72`），計算 `ship_deadline = stage_started_at + make_interval(hours => v_ship_hours)`，寫入新訂單（`status = 'PENDING_SHIPMENT'`）並將 `listings.status` 更新為 `'LOCKED'`，一併提交。

---

### 3.2 賣家標記出貨、買家取貨、確認收貨與主動／逾期取消（`FR-013`～`FR-016`, `BR-003`～`BR-005`, `BR-012`, `BR-013`）

原始圖檔（Diagrams as Code）：[order_fulfillment_sequence.mmd](./order_fulfillment_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor Seller as 賣家
    actor Buyer as 買家
    participant API as Nitro API (/api/orders/*)
    participant Svc as OrderService
    participant SM as OrderStateMachine
    participant Clock as DeadlineClock
    participant Repo as SupabaseOrderRepository
    participant PG as PostgreSQL (Order Atomic RPCs)

    alt 分支 A：待出貨期間主動取消（FR-016, BR-013）
        Buyer->>API: POST /api/orders/:id/cancel (或賣家發起取消)
        API->>Svc: cancelOrder(actor, orderId, input, receivedAt)
        Svc->>SM: assertTransition(PENDING_SHIPMENT, CANCEL_MANUAL)
        Svc->>Clock: isBeforeDeadline(receivedAt, order.shipDeadline)
        alt receivedAt >= shipDeadline（已滿出貨期限）
            Clock-->>Svc: false
            Svc-->>API: AppError(422, 'DEADLINE_EXPIRED')
            API-->>Buyer: 422 逾出貨期限，拒絕操作
        else receivedAt < shipDeadline
            Clock-->>Svc: true
            Svc->>PG: RPC cancel_order_atomic(orderId, actorId, receivedAt, reason)
            PG->>PG: FOR UPDATE 鎖定訂單與刊登，複驗 PENDING_SHIPMENT 與 p_received_at < ship_deadline
            PG->>PG: orders.status = 'CANCELLED', listings.status = 'INACTIVE' (不自動恢復可售)
            PG-->>Svc: OrderDetailDto (賣家側遮蔽買家收件個資 BR-011)
            Svc-->>API: OrderDetailDto
            API-->>Buyer: 200 OK (訂單已取消，刊登轉已下架)
        end

    else 分支 B：正常履約出貨、取貨與確認收貨（FR-013 ~ FR-015）
        Seller->>API: POST /api/orders/:id/ship (shippingMethod 1~50字, trackingNumber 1~100英數連字號)
        API->>Svc: markShipped(sellerActor, orderId, input, receivedAt)
        Svc->>SM: assertTransition(PENDING_SHIPMENT, SHIP)
        Svc->>Clock: isBeforeDeadline(receivedAt, order.shipDeadline) -> true
        Svc->>Repo: shipOrderAtomic(actor, params)
        Repo->>PG: ship_order_atomic(orderId, sellerId, method, tracking, receivedAt)
        PG->>PG: 寫入 SHIPPED 物流及 SHIPPING 訂單，RETURNING 取得異動列
        PG-->>Repo: order_fulfillment_result（同交易訂單與物流欄位）
        Repo->>Repo: 映射 shipment，依賣家及新狀態套用個資投影
        Repo-->>Svc: FulfilledOrderDetail
        Svc-->>API: OrderDetailDto
        API-->>Seller: 200 OK（含物流明細）

        Buyer->>API: POST /api/orders/:id/pickup (手動點選已取貨 FR-014)
        API->>Svc: markPickedUp(buyerActor, orderId)
        Svc->>SM: assertTransition(SHIPPING, PICKUP)
        Svc->>Repo: markPickedUpAtomic(actor, orderId)
        Repo->>PG: mark_order_picked_up_atomic(orderId, buyerId)
        PG->>PG: 讀取現行 system_settings.confirm_deadline_hours (BR-012)
        PG->>PG: UPDATE shipments 為 DELIVERED 並 RETURNING 物流列
        alt 無 SHIPPED 物流列可更新
            PG-->>Repo: INTERNAL_ERROR，整筆回滾
            Repo-->>Svc: AppError
            Svc-->>API: 500 INTERNAL_ERROR
            API-->>Buyer: 500
        else 取得本次更新的物流列
            PG->>PG: UPDATE orders 為 PENDING_CONFIRMATION 並 RETURNING 訂單列
            PG-->>Repo: order_fulfillment_result（含本次 picked_up_at）
            Repo->>Repo: 映射 shipment，依買家及新狀態套用個資投影
            Repo-->>Svc: FulfilledOrderDetail
            Svc-->>API: OrderDetailDto
            API-->>Buyer: 200 OK（含物流明細）
        end

        Buyer->>API: POST /api/orders/:id/confirm (確認期限內點選確認收貨 FR-015)
        API->>Svc: confirmReceipt(buyerActor, orderId, receivedAt)
        Svc->>SM: assertTransition(PENDING_CONFIRMATION, CONFIRM_RECEIPT)
        Svc->>Clock: isBeforeDeadline(receivedAt, order.confirmDeadline) -> true
        Svc->>PG: RPC confirm_order_receipt_atomic(orderId, buyerId, receivedAt)
        PG->>PG: 讀取現行 system_settings.review_deadline_hours (BR-012)
        PG->>PG: orders.status='COMPLETED', listings.status='SOLD', 寫入 review_deadline
        PG-->>Svc: OrderDetailDto (賣家側立即遮蔽買家收件個資 BR-011)
        Svc-->>API: 200 OK (訂單完成，開啟評價期限)
        API-->>Buyer: 200 OK (OrderDetailDto)

    else 分支 C：逾期操作閘門與 pg_cron 自動結轉（BR-003, BR-005）
        Note over Clock,PG: 滿期限 (receivedAt >= deadline) API 立即回 422 DEADLINE_EXPIRED
        Note over Clock,PG: shared-infra pg_cron 每 30 秒執行 process_expired_orders()，於 60 秒內自動取消或自動完成
    end
```

#### 各階段流程與雙重時間閘門規則

API 入口擷取一次伺服器接收時間 `receivedAt`，用同一時點比較已保存截止，並經 Service 傳給 RPC 的 `p_received_at`。此值由伺服器提供。RPC 鎖列後再驗證狀態與截止，若排程或其他合法轉移已先提交，依目前狀態回 `409 INVALID_STATE_TRANSITION`。開始新階段時另於交易內讀取設定並記錄階段開始時間。

1. **賣家標記出貨（`FR-013`, `BR-003`）**：
   - 僅該筆訂單賣家可呼叫 `POST /api/orders/:id/ship`。
   - 檢核 `OrderStateMachine.assertTransition(status, 'SHIP')`（僅 `PENDING_SHIPMENT` 合法）與 `DeadlineClock.isBeforeDeadline(receivedAt, order.shipDeadline)`（`receivedAt < shipDeadline`）。
   - `shippingMethod` 去除前後空白後須為 1～50 字；`trackingNumber` 去除前後空白後須為 1～100 字元且僅接受 `[A-Za-z0-9-]`。
   - 原子 RPC 內再次以 `FOR UPDATE` 鎖定訂單並檢查 `p_received_at < ship_deadline`（防 TOCTOU 競態），建立 `public.shipments`（`status = 'SHIPPED'`, `shipped_at = NOW()`）並更新 `orders.status = 'SHIPPING'`。
2. **買家手動點選「已取貨」（`FR-014`, `BR-004`, `BR-012`）**：
   - 僅該筆訂單買家可呼叫 `POST /api/orders/:id/pickup`。
   - 檢核 `OrderStateMachine.assertTransition(status, 'PICKUP')`（僅 `SHIPPING` 合法）。
   - 原子 RPC 讀取當下 `system_settings.confirm_deadline_hours`（預設 `72`），更新 `shipments.status = 'DELIVERED'`、`shipments.picked_up_at = stage_started_at`，並將訂單轉為 `'PENDING_CONFIRMATION'` 且寫入 `confirm_deadline = picked_up_at + make_interval(hours => v_confirm_hours)`。找不到可更新的 `SHIPPED` 物流列時，以 `500 INTERNAL_ERROR` 回滾整筆交易。
   - 出貨與取貨皆由兩次異動的 `RETURNING` 取得訂單與物流，回傳 §6.2 的明列欄位。Repository 映射完整 `shipment`，依操作人與異動後狀態套用 §3.4 個資投影。有權時僅補讀受限收件欄位，物流資料來自此次 RPC。
3. **買家確認收貨與逾期自動完成（`FR-015`, `BR-004`, `BR-005`, `BR-012`）**：
   - 僅買家可呼叫 `POST /api/orders/:id/confirm`。
   - 檢核 `PENDING_CONFIRMATION` 且 `receivedAt < confirmDeadline`（滿期限即拒回 `422 DEADLINE_EXPIRED`）。
   - 原子 RPC 讀取當下 `system_settings.review_deadline_hours`（預設 `336`），將 `orders.status = 'COMPLETED'`、`listings.status = 'SOLD'`、寫入 `review_deadline` 並立即於賣家側遮罩收件個資。
   - 若買家於 `confirm_deadline` 屆滿前未確認亦未提爭議，由 `shared-infra` `pg_cron` 每 30 秒呼叫 `public.process_expired_orders()`，於到期後 60 秒內完成上述同等轉移。
4. **待出貨主動／逾期取消與刊登聯動（`FR-016`, `BR-003`, `BR-013`）**：
   - 僅該筆訂單買家或賣家可呼叫 `POST /api/orders/:id/cancel`（無須對方同意）。
   - 嚴格限制僅 `PENDING_SHIPMENT` 且 `receivedAt < shipDeadline` 可主動取消；`SHIPPING` 或 `PENDING_CONFIRMATION` 不可直接取消（須走確認收貨或爭議流程）。
   - 原子 RPC 將 `orders.status = 'CANCELLED'`（記錄 `cancelled_by` 與選填 `cancel_reason`），同時將 `listings.status = 'INACTIVE'`（**不自動恢復 `ACTIVE`**）；原訂單與快照完整保留。逾出貨期限未出貨者，由 `pg_cron` 於 60 秒內自動執行相同取消與刊登下架轉移。

---

### 3.3 純函式 6 狀態機轉移矩陣（`OrderStateMachine`, `NFR-002`）

`OrderStateMachine` 僅依下表決定合法轉移；任何未列於下表之 `(目前狀態, 事件)` 組合一律回傳 `false`／拋出 `AppError(409, 'INVALID_STATE_TRANSITION')`，且後端不提供任何繞過狀態機之管理端點（`FR-022`）：

| 目前狀態 | 觸發事件（`OrderTransitionEvent`） | 目標狀態 | 觸發來源 | 備註／期限限制 |
| :--- | :--- | :--- | :--- | :--- |
| `PENDING_SHIPMENT` | `SHIP` | `SHIPPING` | 賣家（`FR-013`） | 須 `receivedAt < ship_deadline` |
| `PENDING_SHIPMENT` | `CANCEL_MANUAL` | `CANCELLED` | 買家或賣家（`FR-016`） | 須 `receivedAt < ship_deadline`；刊登轉 `INACTIVE` |
| `PENDING_SHIPMENT` | `AUTO_CANCEL_EXPIRED` | `CANCELLED` | `pg_cron`（`BR-003`） | `ship_deadline <= NOW()`；刊登轉 `INACTIVE` |
| `SHIPPING` | `PICKUP` | `PENDING_CONFIRMATION` | 買家（`FR-014`） | 記錄 `picked_up_at` 與快照 `confirm_deadline` |
| `PENDING_CONFIRMATION` | `CONFIRM_RECEIPT` | `COMPLETED` | 買家（`FR-015`） | 須 `receivedAt < confirm_deadline`；刊登轉 `SOLD`、快照 `review_deadline` |
| `PENDING_CONFIRMATION` | `AUTO_COMPLETE_EXPIRED` | `COMPLETED` | `pg_cron`（`BR-005`） | `confirm_deadline <= NOW()`；刊登轉 `SOLD`、快照 `review_deadline` |
| `PENDING_CONFIRMATION` | `RAISE_DISPUTE` | `DISPUTED` | 買家 via `after-sales`（`FR-017`） | 須 `receivedAt < confirm_deadline`；暫停自動完成 |
| `DISPUTED` | `ADJUDICATE_BUYER_FAVORED` | `CANCELLED` | 管理員 via `after-sales`（`FR-018`, `BR-008`） | 刊登轉 `INACTIVE`（`BR-013`） |
| `DISPUTED` | `ADJUDICATE_SELLER_FAVORED` | `COMPLETED` | 管理員 via `after-sales`（`FR-018`, `BR-008`） | 刊登轉 `SOLD`、快照 `review_deadline` |
| `COMPLETED` / `CANCELLED` | （任何事件） | —（終態拒絕） | — | 終態不可逆轉；僅 `COMPLETED` 可於 `review_deadline` 前互評（`BR-009`） |

---

### 3.4 訂單查詢與收件個資動態遮罩演算法（`BR-011`, `NFR-008`, `NFR-009`）

1. **判定規則（`OrderPolicy.canViewRecipientPii`）**：
   ```ts
   const SELLER_PII_VISIBLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
     'PENDING_SHIPMENT',
     'SHIPPING',
     'PENDING_CONFIRMATION',
   ])

   export function canViewRecipientPii(
     viewerRole: 'BUYER' | 'SELLER' | 'OTHER',
     viewerId: string,
     order: Pick<OrderRow, 'buyerId' | 'sellerId' | 'status'>,
   ): boolean {
     if (viewerRole === 'BUYER' && viewerId === order.buyerId) {
       return true
     }
     if (viewerRole === 'SELLER' && viewerId === order.sellerId) {
       return SELLER_PII_VISIBLE_STATUSES.has(order.status)
     }
     return false
   }
   ```
2. **讀取分流執行流程**：
   - 列表查詢（`GET /api/orders`）與買賣家單筆詳情（`GET /api/orders/:id`）先以 `User Client`（受 RLS 約束）讀取訂單基本欄位、書目／書況快照與物流紀錄；因資料庫對 `authenticated` 角色已執行欄層 `REVOKE SELECT` 封鎖收件欄位，一般查詢絕不會意外帶出收件個資。當無關第三人受 `orders_participant_or_admin_select` RLS 過濾而查無資料（`null`）時，`OrderService.getOrderDetail` 回傳 `404 NOT_FOUND`（避免洩漏訂單 ID 是否存在）；同時於服務層保留 `403 FORBIDDEN` 作為非參與者資料列（如管理員誤呼會員端點）之縱深防禦。
   - 僅當 `OrderPolicy.canViewRecipientPii(...) === true`（例如買家本人，或該筆賣家且狀態在 `PENDING_SHIPMENT` / `SHIPPING` / `PENDING_CONFIRMATION`）時，始由 `OrderRepository.findRecipientPiiByOrderId(actor, orderId)` 透過 `Service Role Client` 帶入可信 `actor.userId`，在同一查詢中再次核對買／賣家身分與賣家可見狀態條件，補充載入收件欄位並組裝 `recipientPii`；其餘情況一律回傳 `recipientPii: null` 與 `isRecipientPiiMasked: true`。
   - 後台普通列表與普通詳情（`listOrdersForAdmin`、`getOrderDetailForAdmin`）嚴格規定使用當次請求之 `User Client`（`getUserClient(event)`）與 ADMIN RLS，只投影 §6.1 授權的訂單欄位及物流欄位，固定附上 `recipientPii: null`、`isRecipientPiiMasked: true`，不執行敏感查詢或顯式查閱稽核；若缺少請求上下文（`requestEvent`）必須直接拒絕執行，絕不得退回 `Service Role Client`。
   - Admin 的顯式查閱流程驗證輸入並組成伺服器內部的 `VerifiedRecipientPiiContext`（見 [Admin §3.3](../admin/SDS_admin.md)），再委派 `getRecipientPiiForAdmin`。Order 呼叫 `0007_order_rpcs.sql` 的 `read_order_recipient_pii_for_admin`。此 `SECURITY DEFINER` RPC 依序鎖定並重驗有效管理員、目標訂單與適用的爭議案件。同一交易完成資料讀取與稽核，消除分開查詢時的權限變更競態。無權、訂單不存在或情境不符均不交付資料。
   - RPC 依情境產生固定稽核備註 `ORDER` 或 `DISPUTE:<disputeId>`，透過 `append_audit_log` 同交易寫入一筆 `RECIPIENT_PII_VIEW`（`ORDER`／目標訂單 ID、前後狀態為 `null`）。只有稽核成功才交付 `RecipientPiiDto`。稽核失敗回 `500 INTERNAL_ERROR`，回應和日誌不含收件資料（`NFR-006`, `NFR-009`）。

---

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints（`server/api/orders/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`POST`** | `/api/orders` | `requireVerifiedUser` | `CreateOrderSchema`（Body） | **`201 Created`**：`OrderDetailDto`<br>**錯誤**：`400`, `401`, `403`（未驗證/停用/自購）, `404`, `409`（`LISTING_ALREADY_ORDERED` / `INVALID_STATE_TRANSITION`） | `FR-012`, `BR-002`, `BR-012`, `NFR-003`, `NFR-008` |
| **`GET`** | `/api/orders` | `requireAuth` | `ListOrdersQuerySchema`（Query: `role`, `status`, `page`, `pageSize`） | **`200 OK`**：`{ items: OrderSummaryDto[], total: number }`<br>**錯誤**：`400`, `401`, `403` | `FR-012`～`FR-016`, `NFR-009` |
| **`GET`** | `/api/orders/:id` | `requireAuth`（限該筆買家或賣家） | `OrderIdParamSchema`（UUID） | **`200 OK`**：`OrderDetailDto`（依 `BR-011` 動態遮罩 `recipientPii`）<br>**錯誤**：`400`, `401`, `403`, `404` | `FR-012`～`FR-016`, `BR-011`, `NFR-009` |
| **`POST`** | `/api/orders/:id/ship` | `requireAuth`（限該筆賣家） | `OrderIdParamSchema` + `ShipOrderSchema` | **`200 OK`**：`OrderDetailDto`（含完整 `shipment`）<br>**錯誤**：`400`, `401`, `403`, `404`, `409`（狀態不符）, `422`（`DEADLINE_EXPIRED`）, `500` | `FR-013`, `BR-003`, `NFR-002` |
| **`POST`** | `/api/orders/:id/pickup` | `requireAuth`（限該筆買家） | `OrderIdParamSchema` | **`200 OK`**：`OrderDetailDto`（含完整 `shipment`）<br>**錯誤**：`400`, `401`, `403`, `404`, `409`（狀態不符）, `500` | `FR-014`, `BR-004`, `BR-012`, `NFR-002` |
| **`POST`** | `/api/orders/:id/confirm` | `requireAuth`（限該筆買家） | `OrderIdParamSchema` | **`200 OK`**：`OrderDetailDto`（賣家側遮罩收件個資）<br>**錯誤**：`400`, `401`, `403`, `404`, `409`（狀態不符）, `422`（`DEADLINE_EXPIRED`） | `FR-015`, `BR-004`, `BR-005`, `BR-011`, `NFR-002` |
| **`POST`** | `/api/orders/:id/cancel` | `requireAuth`（限該筆買家或賣家） | `OrderIdParamSchema` + `CancelOrderSchema` | **`200 OK`**：`OrderDetailDto`（刊登轉 `INACTIVE`，賣家側遮罩收件個資）<br>**錯誤**：`400`, `401`, `403`, `404`, `409`（狀態不符）, `422`（`DEADLINE_EXPIRED`） | `FR-016`, `BR-003`, `BR-011`, `BR-013`, `NFR-002` |

> **管理後台端點分工註記**：管理員查閱所有訂單及顯式觸發查閱收件個資（必記 `RECIPIENT_PII_VIEW`）之 HTTP 端點掛載於 `server/api/admin/orders/`（由 `admin` 模組套用 `requireAdmin` 後分別委派 `getOrderDetailForAdmin` 與 `getRecipientPiiForAdmin`），本模組亦不提供任何直接變更訂單狀態之後台端點（`FR-022`, `NFR-002`）。

### 4.2 Zod 輸入驗證 Schema 契約（`shared/schemas/order.schema.ts`）

```ts
import { z } from 'zod'

export const OrderIdParamSchema = z.object({
  id: z.string().uuid('訂單編號格式不正確'),
})

const BaseRecipientFields = {
  listingId: z.string().uuid('刊登編號格式不正確'),
  recipientName: z.string().trim().min(1, '收件人姓名為必填').max(100, '收件人姓名最多 100 字'),
  recipientPhone: z
    .string()
    .trim()
    .min(7, '收件人電話長度不足')
    .max(20, '收件人電話最多 20 字元')
    .regex(/^[0-9+\-\s()]+$/, '收件人電話格式不正確'),
}

export const CreateOrderSchema = z.discriminatedUnion('deliveryType', [
  z
    .object({
      ...BaseRecipientFields,
      deliveryType: z.literal('HOME_DELIVERY'),
      recipientAddress: z.string().trim().min(1, '宅配地址為必填').max(300, '宅配地址最多 300 字'),
    })
    .strict(),
  z
    .object({
      ...BaseRecipientFields,
      deliveryType: z.literal('CONVENIENCE_STORE'),
      storeChain: z.string().trim().min(1, '超商名稱為必填').max(50, '超商名稱最多 50 字'),
      storeName: z.string().trim().min(1, '門市名稱為必填').max(100, '門市名稱最多 100 字'),
    })
    .strict(),
])

export const ShipOrderSchema = z
  .object({
    shippingMethod: z
      .string()
      .trim()
      .min(1, '物流方式為必填（1～50 字）')
      .max(50, '物流方式不可超過 50 字'),
    trackingNumber: z
      .string()
      .trim()
      .min(1, '模擬託運單號為必填（1～100 字元）')
      .max(100, '模擬託運單號不可超過 100 字元')
      .regex(/^[A-Za-z0-9-]+$/, '模擬託運單號僅接受英文字母、數字與連字號 (-)'),
  })
  .strict()

export const CancelOrderSchema = z
  .object({
    reason: z.string().trim().max(300, '取消備註最多 300 字').optional(),
  })
  .strict()

export const ListOrdersQuerySchema = z.object({
  role: z.enum(['buyer', 'seller', 'all']).default('all'),
  status: z
    .enum([
      'PENDING_SHIPMENT',
      'SHIPPING',
      'PENDING_CONFIRMATION',
      'COMPLETED',
      'CANCELLED',
      'DISPUTED',
    ])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
})
```

### 4.3 公開 Service 介面與 Repository 契約

```ts
// shared/types/order.ts
export type OrderStatus =
  | 'PENDING_SHIPMENT'
  | 'SHIPPING'
  | 'PENDING_CONFIRMATION'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'DISPUTED'

export type DeliveryType = 'HOME_DELIVERY' | 'CONVENIENCE_STORE'
export type ShipmentStatus = 'SHIPPED' | 'DELIVERED'

export interface BookSnapshotDto {
  title: string
  author: string
  isbn: string | null
  publisher: string | null
  edition: string | null
  category: BookCategory
  coverUrl: string | null
}

export interface RecipientPiiDto {
  deliveryType: DeliveryType
  recipientName: string
  recipientPhone: string
  recipientAddress: string | null
  storeChain: string | null
  storeName: string | null
}

export interface ShipmentDto {
  id: string
  orderId: string
  shippingMethod: string
  trackingNumber: string
  status: ShipmentStatus
  shippedAt: string
  pickedUpAt: string | null
}

export interface OrderSummaryDto {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  closingPrice: number
  bookSnapshot: BookSnapshotDto
  status: OrderStatus
  deliveryType: DeliveryType
  createdAt: string
  updatedAt: string
  shipDeadline: string
  confirmDeadline: string | null
  reviewDeadline: string | null
}

export interface OrderDetailDto {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  closingPrice: number
  bookSnapshot: BookSnapshotDto
  snapshotCondition: string
  status: OrderStatus
  deliveryType: DeliveryType
  recipientPii: RecipientPiiDto | null
  isRecipientPiiMasked: boolean
  shipment: ShipmentDto | null
  cancelledBy: string | null
  cancelReason: string | null
  createdAt: string
  updatedAt: string
  shipDeadline: string
  confirmDeadline: string | null
  reviewDeadline: string | null
}

export type FulfilledOrderDetail = OrderDetailDto & { shipment: ShipmentDto }

export type MaskedOrderDetail = Omit<OrderDetailDto, 'recipientPii' | 'isRecipientPiiMasked'> & {
  recipientPii: null
  isRecipientPiiMasked: true
}

// 僅由 Admin 依已通過檢核的伺服器資料組成，不用作 HTTP 請求型別。
export type VerifiedRecipientPiiContext =
  | { context: 'ORDER'; orderId: string }
  | { context: 'DISPUTE'; orderId: string; disputeId: string }

// 供 after-sales 與 account 模組呼叫的最小唯讀上下文
export interface OrderAfterSalesContext {
  orderId: string
  listingId: string
  buyerId: string
  sellerId: string
  status: OrderStatus
  confirmDeadline: string | null
  reviewDeadline: string | null
}

// server/modules/order/order.service.ts（對外唯一公開入口）
export interface IOrderService {
  createOrder(actor: AuthContext, input: z.infer<typeof CreateOrderSchema>): Promise<OrderDetailDto>
  listMyOrders(
    actor: AuthContext,
    event: H3Event,
    query: z.infer<typeof ListOrdersQuerySchema>,
  ): Promise<{ items: OrderSummaryDto[]; total: number }>
  getOrderDetail(actor: AuthContext, event: H3Event, orderId: string): Promise<OrderDetailDto>
  markShipped(
    actor: AuthContext,
    orderId: string,
    input: z.infer<typeof ShipOrderSchema>,
    receivedAt: Date,
  ): Promise<FulfilledOrderDetail>
  markPickedUp(actor: AuthContext, orderId: string): Promise<FulfilledOrderDetail>
  confirmReceipt(actor: AuthContext, orderId: string, receivedAt: Date): Promise<OrderDetailDto>
  cancelOrder(
    actor: AuthContext,
    orderId: string,
    input: z.infer<typeof CancelOrderSchema>,
    receivedAt: Date,
  ): Promise<OrderDetailDto>
  // 跨模組公開方法
  listOrdersForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>>
  getOrderDetailForAdmin(adminActor: AuthContext, orderId: string): Promise<MaskedOrderDetail>
  getRecipientPiiForAdmin(
    adminActor: AuthContext,
    orderId: string,
    context: VerifiedRecipientPiiContext,
  ): Promise<RecipientPiiDto>
  getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
  hasOpenOrdersForUser(userId: string): Promise<boolean>
}
```

管理員列表與普通詳情由 Nitro Route Handler 依請求建立之 `User Client`（`SupabaseClientProvider.getUserClient(event)`）及既有 `orders_participant_or_admin_select` RLS 讀取，沿用 [Admin §4.2](../admin/SDS_admin.md#42-adminservice-公開方法與回應型別) 的 `AdminOrderSummary`。普通詳情固定遮罩，顯式查閱依 §3.4；若缺少當次請求上下文（`requestEvent`），Repository 必須拒絕執行且不得退回 `Service Role Client`。用於判斷交易身分的查詢上下文限伺服器使用；`hasOpenOrdersForUser` 供 UI 預檢等非關鍵路徑使用，帳號刪除交易內之最終檢核仍由 Account `delete_user_account_data` RPC 原子執行。

#### Order Repository 履約與後台讀取介面

```ts
interface OrderRepository {
  shipOrderAtomic(actor: AuthContext, params: {
    orderId: string
    shippingMethod: string
    trackingNumber: string
    receivedAt: Date
  }): Promise<FulfilledOrderDetail>
  markPickedUpAtomic(actor: AuthContext, orderId: string): Promise<FulfilledOrderDetail>
  findOrdersForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>>
  findMaskedOrderForAdmin(actor: AuthContext, orderId: string): Promise<MaskedOrderDetail | null>
  findRecipientPiiByOrderId(actor: AuthContext, orderId: string): Promise<RecipientPiiDto | null>
  findRecipientPiiForAdmin(actor: AuthContext, orderId: string, context: VerifiedRecipientPiiContext): Promise<RecipientPiiDto>
}
```

查詢 Adapter 使用當次請求的 Client（管理員普通查詢僅限當次請求之 `User Client`，缺少請求上下文即拒絕執行，不得退回 `Service Role Client`）。`findRecipientPiiByOrderId(actor, orderId)` 以伺服器驗證取得的可信 `actor.userId` 在敏感查詢內重新核對買家本人身分，或賣家本人身分且訂單處於 `PENDING_SHIPMENT`／`SHIPPING`／`PENDING_CONFIRMATION`，條件不符時回傳 `null`。顯式查閱查詢重驗目前管理員，無權時拋出共用 `403`，管理員有權但查無訂單時拋出 `404 NOT_FOUND`。正式接線使用 `read_order_recipient_pii_for_admin`，由該交易核對情境、權限及稽核。UUID 參數中的賣家／買家 ID 來自 `actor.userId`。兩支履約 RPC 以相同的 snake_case 欄位契約回傳單筆 `order_fulfillment_result`，見 §6.2。Repository 依欄名映射訂單欄位及 7 項快照，組裝 `shipment` 的 `id`、`orderId`、`shippingMethod`、`trackingNumber`、`status`、`shippedAt`、`pickedUpAt`。RPC 失敗，或結果缺少物流欄位、物流與訂單不匹配、取貨結果缺 `picked_up_at`，均不得組裝成功 DTO；結果契約異常回 `500 INTERNAL_ERROR`。

### 4.4 錯誤碼與訊息清單（對齊 `SDS_shared_infra.md` 註冊表）

| 錯誤碼（`ErrorCode`） | HTTP Status | 觸發條件與對應需求 | 對外回應訊息 |
| :--- | :---: | :--- | :--- |
| `UNAUTHORIZED` | `401` | 未登入或 Session JWT 無效 | `請先登入後再操作` |
| `ACCOUNT_SUSPENDED` | `403` | 帳號遭管理員停用（`isActive === false`） | `您的帳號已被停用，無法執行此操作` |
| `EMAIL_NOT_VERIFIED` | `403` | 未驗證 Email 使用者嘗試下單（`FR-003`, `FR-012`） | `請先完成 Email 驗證後方可下單` |
| `FORBIDDEN` | `403` | 購買自己刊登（`FR-012`）、非該筆訂單買／賣家操作出貨／取貨／確認／取消或讀取訂單 | `您無權限對此訂單執行此操作`（自購時為 `不可購買自己的刊登`） |
| `VALIDATION_ERROR` | `400` | 收件個資缺漏／多餘欄位（`NFR-008`）、物流方式或託運單號格式／長度不符（`FR-013`） | 對應欄位驗證錯誤說明（由 Zod 生成） |
| `NOT_FOUND` | `404` | 指定之刊登 ID 或訂單 ID 不存在 | `找不到指定的刊登或訂單` |
| `LISTING_ALREADY_ORDERED` | `409` | 並發下單競爭失敗或刊登處於 `LOCKED`／`SOLD`（`FR-012`, `BR-002`, `NFR-003`） | **`此刊登已被下單，無法購買`** |
| `INVALID_STATE_TRANSITION` | `409` | 違反 `OrderStateMachine` 6 狀態轉移表（`NFR-002`）或下單對象刊登為 `INACTIVE` | `目前訂單或刊登狀態不允許執行此操作` |
| `INTERNAL_ERROR` | `500` | 履約物流缺失／結果不完整或後台顯式查閱稽核失敗 | 共用錯誤訊息，無收件欄位 |
| `DEADLINE_EXPIRED` | `422` | `receivedAt >= deadline`（滿出貨／確認期限拒絕操作，`BR-003`, `BR-004`, `BR-012`） | `已超過操作期限，無法執行此操作` |

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

### 5.1 雙 Supabase Client 最小權限分層（對齊架構 `v0.1.1`）

| 存取情境 | 使用 Client | 受 RLS 約束 | 安全設計與防繞過保護 |
| :--- | :--- | :---: | :--- |
| **買賣雙方查詢訂單列表與非個資基本欄位、管理員查詢普通訂單列表與遮罩詳情** | `User Client`（`getUserClient(event)`） | **是** | 帶入使用者 JWT，由 `orders_participant_or_admin_select` RLS 確保一般會員僅能讀取 `buyer_id = auth.uid()` 或 `seller_id = auth.uid()`、有效管理員僅讀取非個資投影；同時透過欄層 `REVOKE SELECT` 使 `User Client` 無法直接讀出收件個資欄位 |
| **寫入型原子交易 RPC**（下單、出貨、取貨、確認、取消） | `Service Role Client`（`getServiceRoleClient()`） | 否（繞過 RLS） | 呼叫前強制通過 Nitro `ServerGuards`；顯式傳入已驗證之 `actorId` 至 RPC 內部複驗買／賣家身分、前置狀態與 `p_received_at < deadline`；且所有 RPC 對 `PUBLIC, anon, authenticated` 撤銷執行權 |
| **受 Policy 核准之買賣雙方收件個資補充讀取／管理員顯式個資查閱／跨模組唯讀上下文** | `Service Role Client`（`getServiceRoleClient()`） | 否（繞過 RLS） | 嚴格受限於：(1) `OrderPolicy.canViewRecipientPii` 回傳 `true`（`findRecipientPiiByOrderId`）；(2) 顯式查閱通過 `requireAdmin`，並由 `read_order_recipient_pii_for_admin` 在交易內核對目標、角色及追加稽核（`findRecipientPiiForAdmin`）；(3) `after-sales`／`account` 僅取得最小上下文欄位（不含個資） |

### 5.2 角色權限隔離與操作守衛矩陣

| 操作行為 | 允許角色與前置身分 | 資源擁有權檢查 | 禁止情境 |
| :--- | :--- | :--- | :--- |
| **建立訂單（下單）** | `requireVerifiedUser`（已登入、未停用、`isEmailVerified === true`） | `actorId !== listing.sellerId` | 訪客、未驗證帳號、停用帳號、賣家自購、非 `ACTIVE` 刊登 |
| **查詢訂單與收件資訊** | `requireAuth`（本人）或 `requireAdmin`（後台） | `actorId === order.buyerId \|\| actorId === order.sellerId` | 非該筆訂單之第三人（`User Client` 受 RLS 隱藏回 `404 NOT_FOUND`，保留應用層非參與者 `403 FORBIDDEN` 縱深防禦；原設計採雙重阻擋隔離第三人，實作對齊 RLS 不洩漏資源存在性） |
| **標記出貨** | `requireAuth` | `actorId === order.sellerId` | 買家、第三人、管理員（`FR-022` 禁代操作） |
| **標記已取貨／確認收貨** | `requireAuth` | `actorId === order.buyerId` | 賣家、第三人、管理員 |
| **主動取消（待出貨期間）** | `requireAuth` | `actorId === order.buyerId \|\| actorId === order.sellerId` | 進入 `SHIPPING` 後的任何角色、第三人、管理員 |
| **後台查閱訂單／個資** | `requireAdmin` | 普通詳情只讀安全欄位；顯式查閱核對情境及目前管理員權限，並同步寫入 `RECIPIENT_PII_VIEW` | 一般會員；管理員亦不得呼叫任何狀態變更 API |

### 5.3 收件個資最小化與動態遮罩矩陣（`BR-011`, `NFR-008`, `NFR-009`）

1. **個資最小化強制攔截（`NFR-008`）**：
   - 宅配僅收集：`recipientName`、`recipientPhone`、`recipientAddress`；超商取貨僅收集：`recipientName`、`recipientPhone`、`storeChain`（超商名稱）、`storeName`（門市名稱）。
   - Zod Schema 使用 `.strict()`，資料表透過 `CHECK` 約束依 `delivery_type` 強制互斥填寫，系統絕不收集身分證字號或出生年月日。
2. **「角色 × 訂單狀態」收件個資可見性矩陣（`BR-011`, `NFR-009`）**：

| 查詢者角色 | `PENDING_SHIPMENT`（待出貨） | `SHIPPING`（運送中） | `PENDING_CONFIRMATION`（待確認收貨） | `DISPUTED`（爭議處理中） | `COMPLETED`（訂單完成） | `CANCELLED`（已取消） |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **該筆訂單買家** | 可見 | 可見 | 可見 | 可見 | 可見 | 可見 |
| **該筆訂單賣家** | **可見** | **可見** | **可見** | **遮罩隱藏（`null`）** | **遮罩隱藏（`null`）** | **遮罩隱藏（`null`）** |
| **系統管理員** | 僅顯式查閱端點可見（必記 `audit_logs`） | 僅顯式查閱端點可見（必記 `audit_logs`） | 僅顯式查閱端點可見（必記 `audit_logs`） | 僅顯式查閱端點可見（必記 `audit_logs`） | 僅顯式查閱端點可見（必記 `audit_logs`） | 僅顯式查閱端點可見（必記 `audit_logs`） |
| **其他使用者** | 禁止存取（RLS 回 `404`／縱深 `403`） | 禁止存取（RLS 回 `404`／縱深 `403`） | 禁止存取（RLS 回 `404`／縱深 `403`） | 禁止存取（RLS 回 `404`／縱深 `403`） | 禁止存取（RLS 回 `404`／縱深 `403`） | 禁止存取（RLS 回 `404`／縱深 `403`） |

### 5.4 並發鎖定與 TOCTOU 防護

- **列鎖定互斥（`NFR-003`）**：下單 RPC 對 `public.listings` 取得 `FOR UPDATE` 列鎖，並配合 `public.orders` 的部分唯一索引 `uq_orders_active_listing` 形成資料庫雙重防重複下單保險。
- **交易內複驗期限與狀態**。履約 RPC 先鎖定並重驗當前帳號，再鎖定訂單及核對參與關係、合法狀態。適用期限的操作使用伺服器傳入的 `p_received_at` 複驗。取消與完成再鎖刊登，限定由 `LOCKED` 轉移。管理員顯式查閱依序鎖帳號、訂單及適用的爭議列，並在同一交易追加稽核。停用若先提交，查閱重驗即失敗。

### 5.5 非適用標準聲明

- 醫療器材軟體安全與風險管理條款（IEC 62304 醫療相關安全分類、IEC 81001-5-1、ISO 14971）依課程 HW5 規範標註為 **`N/A`**；本模組安全設計完全對齊 [SRS.md](../../../SRS.md) 之 `NFR-002`、`NFR-003`、`NFR-008`、`NFR-009`。

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

> **欄位對應註記**：`docs/uml/02_class_diagram.mmd` 中 `Order` 實體以 `storeName` 簡稱超商資訊；為完整落實 [SRS.md](../../../SRS.md) `NFR-008`（「超商取貨另必填**超商名稱**與**門市名稱**」），本表拆分為 `store_chain`（超商名稱）與 `store_name`（門市名稱）兩欄位。`orders` 核心欄位名稱亦與 [SDS_shared_infra.md](../shared-infra/SDS_shared_infra.md) 中 `process_expired_orders()` 排程完全對齊。

### 6.1 資料表、約束、索引與 RLS 定義（`supabase/migrations/0006_orders_and_shipments.sql`）

```sql
-- 1. 訂單主表（含完整 7 項書目快照、書況快照、收件個資與各階段期限快照）
CREATE TABLE public.orders (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id               uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  buyer_id                 uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  seller_id                uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  closing_price            integer NOT NULL CHECK (closing_price BETWEEN 1 AND 100000),

  -- 完整 7 項書目快照與書況快照（FR-012, Q-019）
  snapshot_book_title      text NOT NULL CHECK (char_length(btrim(snapshot_book_title)) BETWEEN 1 AND 200),
  snapshot_book_author     text NOT NULL CHECK (char_length(btrim(snapshot_book_author)) BETWEEN 1 AND 200),
  snapshot_book_isbn       text,
  snapshot_book_publisher  text CHECK (snapshot_book_publisher IS NULL OR char_length(btrim(snapshot_book_publisher)) <= 200),
  snapshot_book_edition    text CHECK (snapshot_book_edition IS NULL OR char_length(btrim(snapshot_book_edition)) <= 200),
  snapshot_book_category   text NOT NULL CHECK (snapshot_book_category IN (
                             'LITERATURE', 'BUSINESS', 'SCIENCE', 'HUMANITIES',
                             'ART_DESIGN', 'COMPUTER_IT', 'LANGUAGE', 'EXAM',
                             'COMIC_LIGHT_NOVEL', 'LIFESTYLE', 'CHILDREN', 'OTHER'
                           )),
  snapshot_book_cover_url  text,
  snapshot_condition       text NOT NULL CHECK (char_length(btrim(snapshot_condition)) BETWEEN 1 AND 2000),

  -- 6 狀態機（NFR-002）
  status                   text NOT NULL DEFAULT 'PENDING_SHIPMENT' CHECK (status IN (
                             'PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION',
                             'COMPLETED', 'CANCELLED', 'DISPUTED'
                           )),

  -- 收件個資最小化（NFR-008）
  delivery_type            text NOT NULL CHECK (delivery_type IN ('HOME_DELIVERY', 'CONVENIENCE_STORE')),
  recipient_name           text NOT NULL CHECK (char_length(btrim(recipient_name)) BETWEEN 1 AND 100),
  recipient_phone          text NOT NULL CHECK (
                             char_length(btrim(recipient_phone)) BETWEEN 7 AND 20
                             AND recipient_phone ~ '^[0-9+() -]+$'
                           ),
  recipient_address        text CHECK (recipient_address IS NULL OR char_length(btrim(recipient_address)) <= 300),
  store_chain              text CHECK (store_chain IS NULL OR char_length(btrim(store_chain)) <= 50),
  store_name               text CHECK (store_name IS NULL OR char_length(btrim(store_name)) <= 100),

  -- 取消追蹤欄位（FR-016）
  cancelled_by             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  cancel_reason            text CHECK (cancel_reason IS NULL OR char_length(btrim(cancel_reason)) <= 300),

  -- 時間戳與各階段期限快照（BR-012）
  created_at               timestamptz NOT NULL DEFAULT NOW(),
  updated_at               timestamptz NOT NULL DEFAULT NOW(),
  ship_deadline            timestamptz NOT NULL,
  confirm_deadline         timestamptz,
  review_deadline          timestamptz,

  CONSTRAINT chk_orders_no_self_purchase CHECK (buyer_id <> seller_id),
  CONSTRAINT chk_orders_delivery_fields CHECK (
    (
      delivery_type = 'HOME_DELIVERY'
      AND recipient_address IS NOT NULL AND char_length(btrim(recipient_address)) > 0
      AND store_chain IS NULL AND store_name IS NULL
    )
    OR
    (
      delivery_type = 'CONVENIENCE_STORE'
      AND store_chain IS NOT NULL AND char_length(btrim(store_chain)) > 0
      AND store_name IS NOT NULL AND char_length(btrim(store_name)) > 0
      AND recipient_address IS NULL
    )
  )
);

-- 部分索引（Partial Indexes）與查詢索引
-- (a) 資料庫層級防止同一刊登同時存在多筆未取消訂單（BR-002, NFR-003）；取消後若賣家手動重上架（BR-013）可再下新單
CREATE UNIQUE INDEX uq_orders_active_listing
  ON public.orders (listing_id)
  WHERE status <> 'CANCELLED';

-- (b) 支援 shared-infra pg_cron 每 30 秒掃描到期訂單（BR-003, BR-005）
CREATE INDEX idx_orders_pending_ship_deadline
  ON public.orders (ship_deadline)
  WHERE status = 'PENDING_SHIPMENT';

CREATE INDEX idx_orders_pending_confirm_deadline
  ON public.orders (confirm_deadline)
  WHERE status = 'PENDING_CONFIRMATION';

-- (c) 支援帳號刪除檢核是否有未結束訂單（FR-024）與雙方歷史查詢
CREATE INDEX idx_orders_open_buyer
  ON public.orders (buyer_id)
  WHERE status IN ('PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED');

CREATE INDEX idx_orders_open_seller
  ON public.orders (seller_id)
  WHERE status IN ('PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED');

CREATE INDEX idx_orders_buyer_created ON public.orders (buyer_id, created_at DESC);
CREATE INDEX idx_orders_seller_created ON public.orders (seller_id, created_at DESC);

-- 2. 模擬物流紀錄表（FR-013, FR-014）
CREATE TABLE public.shipments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  shipping_method text NOT NULL CHECK (char_length(btrim(shipping_method)) BETWEEN 1 AND 50),
  tracking_number text NOT NULL CHECK (
                    char_length(tracking_number) BETWEEN 1 AND 100
                    AND tracking_number ~ '^[A-Za-z0-9-]+$'
                  ),
  status          text NOT NULL DEFAULT 'SHIPPED' CHECK (status IN ('SHIPPED', 'DELIVERED')),
  shipped_at      timestamptz NOT NULL DEFAULT NOW(),
  picked_up_at    timestamptz,

  CONSTRAINT chk_shipments_delivered_timestamp CHECK (
    (status = 'SHIPPED' AND picked_up_at IS NULL)
    OR (status = 'DELIVERED' AND picked_up_at IS NOT NULL)
  )
);

-- 3. RLS 縱深防禦與收件個資欄層保護（對齊架構 v0.1.1）
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;

-- 禁止 anon / authenticated 直接 SELECT 收件個資欄位（防範繞過 Nitro 直連 PostgREST 竊取個資 BR-011 / NFR-009）
REVOKE ALL ON public.orders FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, listing_id, buyer_id, seller_id, closing_price,
  snapshot_book_title, snapshot_book_author, snapshot_book_isbn,
  snapshot_book_publisher, snapshot_book_edition, snapshot_book_category,
  snapshot_book_cover_url, snapshot_condition, status, delivery_type,
  cancelled_by, cancel_reason, created_at, updated_at,
  ship_deadline, confirm_deadline, review_deadline
) ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;

REVOKE ALL ON public.shipments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shipments TO authenticated;
GRANT ALL ON public.shipments TO service_role;

-- 僅允許買賣參與者與管理員 SELECT（不開任何 INSERT / UPDATE / DELETE Policy）
CREATE POLICY "orders_participant_or_admin_select"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (
      ((SELECT auth.uid()) = buyer_id OR (SELECT auth.uid()) = seller_id)
      AND EXISTS (
        SELECT 1 FROM public.users WHERE id = (SELECT auth.uid()) AND is_active AND deleted_at IS NULL
      )
    )
  );

CREATE POLICY "shipments_participant_or_admin_select"
  ON public.shipments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = shipments.order_id)
  );
```

### 6.2 核心原子寫入 PostgreSQL RPC Functions（`supabase/migrations/0007_order_rpcs.sql`）

```sql
-- 1. 下單並原子鎖定刊登與凍結快照（FR-012, BR-002, BR-012, NFR-003）
CREATE OR REPLACE FUNCTION public.create_order_atomic(
  p_buyer_id uuid,
  p_listing_id uuid,
  p_delivery_type text,
  p_recipient_name text,
  p_recipient_phone text,
  p_recipient_address text DEFAULT NULL,
  p_store_chain text DEFAULT NULL,
  p_store_name text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_buyer record;
  v_seller_id uuid;
  v_listing record;
  v_book record;
  v_ship_hours integer;
  v_stage_started_at timestamptz;
  v_order public.orders;
BEGIN
  SELECT seller_id INTO v_seller_id FROM public.listings WHERE id = p_listing_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:LISTING_NOT_FOUND';
  END IF;

  PERFORM id FROM public.users
   WHERE id IN (p_buyer_id, v_seller_id)
   ORDER BY id
   FOR SHARE;

  -- 交易內再次確認買家狀態（防同時停用、未驗證或已刪帳）
  SELECT id, is_active, is_email_verified, deleted_at
    INTO v_buyer
    FROM public.users
   WHERE id = p_buyer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED:BUYER_NOT_FOUND';
  END IF;
  IF NOT v_buyer.is_active OR v_buyer.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED:BUYER_SUSPENDED';
  END IF;
  IF NOT v_buyer.is_email_verified THEN
    RAISE EXCEPTION 'EMAIL_NOT_VERIFIED:BUYER_UNVERIFIED';
  END IF;

  -- 取得刊登排他列鎖，防止並發重複售出
  SELECT *
    INTO v_listing
    FROM public.listings
   WHERE id = p_listing_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:LISTING_NOT_FOUND';
  END IF;
  IF v_listing.seller_id = p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:SELF_PURCHASE_NOT_ALLOWED';
  END IF;
  IF v_listing.status IN ('LOCKED', 'SOLD') THEN
    RAISE EXCEPTION 'LISTING_ALREADY_ORDERED:此刊登已被下單，無法購買';
  END IF;
  IF v_listing.status <> 'ACTIVE' OR v_listing.seller_id <> v_seller_id OR NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = v_seller_id AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:LISTING_NOT_ACTIVE';
  END IF;

  SELECT *
    INTO v_book
    FROM public.books
   WHERE id = v_listing.book_id;

  SELECT ship_deadline_hours
    INTO v_ship_hours
    FROM public.system_settings
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.listings
     SET status = 'LOCKED',
         updated_at = v_stage_started_at
   WHERE id = v_listing.id;

  INSERT INTO public.orders (
    listing_id, buyer_id, seller_id, closing_price,
    snapshot_book_title, snapshot_book_author, snapshot_book_isbn,
    snapshot_book_publisher, snapshot_book_edition, snapshot_book_category,
    snapshot_book_cover_url, snapshot_condition, status,
    delivery_type, recipient_name, recipient_phone,
    recipient_address, store_chain, store_name,
    created_at, updated_at, ship_deadline
  )
  VALUES (
    v_listing.id, p_buyer_id, v_listing.seller_id, v_listing.price,
    v_book.title, v_book.author, v_book.isbn,
    v_book.publisher, v_book.edition, v_book.category::text,
    v_book.cover_url, v_listing.condition_description, 'PENDING_SHIPMENT',
    p_delivery_type, btrim(p_recipient_name), btrim(p_recipient_phone),
    NULLIF(btrim(p_recipient_address), ''),
    NULLIF(btrim(p_store_chain), ''),
    NULLIF(btrim(p_store_name), ''),
    v_stage_started_at, v_stage_started_at, v_stage_started_at + make_interval(hours => v_ship_hours)
  )
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 出貨／取貨共用的具名結果，欄位與順序明列，排除收件個資。
CREATE TYPE public.order_fulfillment_result AS (
  id uuid,
  listing_id uuid,
  buyer_id uuid,
  seller_id uuid,
  closing_price integer,
  snapshot_book_title text,
  snapshot_book_author text,
  snapshot_book_isbn text,
  snapshot_book_publisher text,
  snapshot_book_edition text,
  snapshot_book_category text,
  snapshot_book_cover_url text,
  snapshot_condition text,
  status text,
  delivery_type text,
  cancelled_by uuid,
  cancel_reason text,
  created_at timestamptz,
  updated_at timestamptz,
  ship_deadline timestamptz,
  confirm_deadline timestamptz,
  review_deadline timestamptz,
  shipment_id uuid,
  shipment_order_id uuid,
  shipping_method text,
  tracking_number text,
  shipment_status text,
  shipped_at timestamptz,
  picked_up_at timestamptz
);

-- 2. 賣家標記出貨（FR-013, BR-003）
CREATE OR REPLACE FUNCTION public.ship_order_atomic(
  p_order_id uuid,
  p_seller_id uuid,
  p_shipping_method text,
  p_tracking_number text,
  p_received_at timestamptz
)
RETURNS public.order_fulfillment_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_shipment public.shipments;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_seller_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.seller_id <> p_seller_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_SELLER';
  END IF;
  IF v_order.status <> 'PENDING_SHIPMENT' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_SHIPMENT';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at) OR p_received_at >= v_order.ship_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:SHIP_DEADLINE_PASSED';
  END IF;
  v_stage_started_at := clock_timestamp();

  INSERT INTO public.shipments (order_id, shipping_method, tracking_number, status, shipped_at)
  VALUES (v_order.id, btrim(p_shipping_method), btrim(p_tracking_number), 'SHIPPED', v_stage_started_at)
  RETURNING * INTO v_shipment;

  UPDATE public.orders
     SET status = 'SHIPPING',
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN ROW(
    v_order.id, v_order.listing_id, v_order.buyer_id, v_order.seller_id, v_order.closing_price,
    v_order.snapshot_book_title, v_order.snapshot_book_author, v_order.snapshot_book_isbn,
    v_order.snapshot_book_publisher, v_order.snapshot_book_edition, v_order.snapshot_book_category,
    v_order.snapshot_book_cover_url, v_order.snapshot_condition, v_order.status, v_order.delivery_type,
    v_order.cancelled_by, v_order.cancel_reason, v_order.created_at, v_order.updated_at,
    v_order.ship_deadline, v_order.confirm_deadline, v_order.review_deadline,
    v_shipment.id, v_shipment.order_id, v_shipment.shipping_method, v_shipment.tracking_number,
    v_shipment.status, v_shipment.shipped_at, v_shipment.picked_up_at
  )::public.order_fulfillment_result;
END;
$$;

-- 3. 買家標記已取貨並啟動確認期限（FR-014, BR-004, BR-012）
CREATE OR REPLACE FUNCTION public.mark_order_picked_up_atomic(
  p_order_id uuid,
  p_buyer_id uuid
)
RETURNS public.order_fulfillment_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_shipment public.shipments;
  v_confirm_hours integer;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_buyer_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_BUYER';
  END IF;
  IF v_order.status <> 'SHIPPING' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_SHIPPING';
  END IF;

  SELECT confirm_deadline_hours INTO v_confirm_hours FROM public.system_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.shipments
     SET status = 'DELIVERED',
         picked_up_at = v_stage_started_at
   WHERE order_id = v_order.id AND status = 'SHIPPED'
  RETURNING * INTO v_shipment;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:SHIPPED_SHIPMENT_MISSING';
  END IF;

  UPDATE public.orders
     SET status = 'PENDING_CONFIRMATION',
         confirm_deadline = v_stage_started_at + make_interval(hours => v_confirm_hours),
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN ROW(
    v_order.id, v_order.listing_id, v_order.buyer_id, v_order.seller_id, v_order.closing_price,
    v_order.snapshot_book_title, v_order.snapshot_book_author, v_order.snapshot_book_isbn,
    v_order.snapshot_book_publisher, v_order.snapshot_book_edition, v_order.snapshot_book_category,
    v_order.snapshot_book_cover_url, v_order.snapshot_condition, v_order.status, v_order.delivery_type,
    v_order.cancelled_by, v_order.cancel_reason, v_order.created_at, v_order.updated_at,
    v_order.ship_deadline, v_order.confirm_deadline, v_order.review_deadline,
    v_shipment.id, v_shipment.order_id, v_shipment.shipping_method, v_shipment.tracking_number,
    v_shipment.status, v_shipment.shipped_at, v_shipment.picked_up_at
  )::public.order_fulfillment_result;
END;
$$;

-- 4. 買家確認收貨並開啟評價期限（FR-015, BR-004, BR-012）
CREATE OR REPLACE FUNCTION public.confirm_order_receipt_atomic(
  p_order_id uuid,
  p_buyer_id uuid,
  p_received_at timestamptz
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_review_hours integer;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_buyer_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_BUYER';
  END IF;
  IF v_order.status <> 'PENDING_CONFIRMATION' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_CONFIRMATION';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at) OR v_order.confirm_deadline IS NULL OR p_received_at >= v_order.confirm_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:CONFIRM_DEADLINE_PASSED';
  END IF;

  SELECT review_deadline_hours INTO v_review_hours FROM public.system_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.listings
     SET status = 'SOLD',
         updated_at = v_stage_started_at
   WHERE id = v_order.listing_id AND status = 'LOCKED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  UPDATE public.orders
     SET status = 'COMPLETED',
         review_deadline = v_stage_started_at + make_interval(hours => v_review_hours),
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 5. 買家或賣家於待出貨期間主動取消，聯動刊登轉 INACTIVE（FR-016, BR-013）
CREATE OR REPLACE FUNCTION public.cancel_order_atomic(
  p_order_id uuid,
  p_actor_id uuid,
  p_received_at timestamptz,
  p_reason text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_actor_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_actor_id AND v_order.seller_id <> p_actor_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_PARTICIPANT';
  END IF;
  IF v_order.status <> 'PENDING_SHIPMENT' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_SHIPMENT';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at) OR p_received_at >= v_order.ship_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:SHIP_DEADLINE_PASSED';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.listings
     SET status = 'INACTIVE',
         updated_at = v_stage_started_at
   WHERE id = v_order.listing_id AND status = 'LOCKED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  UPDATE public.orders
     SET status = 'CANCELLED',
         cancelled_by = p_actor_id,
         cancel_reason = NULLIF(btrim(p_reason), ''),
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 強制撤銷公開與前端角色執行權，僅限 Nitro service_role 呼叫（對齊架構 v0.1.1）
REVOKE EXECUTE ON FUNCTION public.create_order_atomic(uuid, uuid, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_atomic(uuid, uuid, text, text, text, text, text, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.ship_order_atomic(uuid, uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ship_order_atomic(uuid, uuid, text, text, timestamptz) TO service_role;

REVOKE EXECUTE ON FUNCTION public.mark_order_picked_up_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_picked_up_atomic(uuid, uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.confirm_order_receipt_atomic(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_order_receipt_atomic(uuid, uuid, timestamptz) TO service_role;

REVOKE EXECUTE ON FUNCTION public.cancel_order_atomic(uuid, uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_atomic(uuid, uuid, timestamptz, text) TO service_role;
```

### 6.3 管理員顯式查閱收件資訊 RPC

`read_order_recipient_pii_for_admin(p_actor_id uuid, p_order_id uuid, p_context text, p_dispute_id uuid DEFAULT NULL)` 只授予 `service_role` 執行。`ORDER` 情境省略爭議 ID，`DISPUTE` 情境必須提供與訂單相符的爭議 ID。函式在使用爭議情境時查驗由 `0008` 建立的關聯，維持 `0007`、`0008` 的執行順序。

成功回傳一列 `delivery_type`、`recipient_name`、`recipient_phone`、`recipient_address`、`store_chain`、`store_name`。一般訂單查詢沿用欄層白名單和 RLS。該筆訂單的買賣方須仍有效且未刪除，物流查詢沿用同一份訂單可見性。收件電話資料庫約束與 Order 輸入格式一致，期限 RPC 拒絕無限的接收時間。

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面／SQL | 驗證方式／備註 |
| :--- | :--- | :--- |
| **`FR-012`** | `POST /api/orders`, `requireVerifiedUser`, `CreateOrderSchema`, `OrderService.createOrder`, `public.create_order_atomic` | 驗證 7 項書目快照、書況／成交價凍結、非自購檢查與立即鎖定刊登（`UT-ORD-01`, `UT-ORD-06`～`UT-ORD-08`） |
| **`FR-013`** | `POST /api/orders/:id/ship`, `ShipOrderSchema`, `OrderService.markShipped`, `public.ship_order_atomic`, `public.shipments` | 驗證物流方式 1～50 字、單號 1～100 `[A-Za-z0-9-]` 與訂單／物流狀態聯動（`UT-ORD-09`, `UT-ORD-10`, `UT-ORD-19`, `INT-ORD-01`） |
| **`FR-014`** | `POST /api/orders/:id/pickup`, `OrderService.markPickedUp`, `public.mark_order_picked_up_atomic` | 驗證買家手動取貨更新 `DELIVERED`、`PENDING_CONFIRMATION` 與快照 `confirm_deadline`（`UT-ORD-11`, `UT-ORD-19`, `INT-ORD-01`） |
| **`FR-015`** | `POST /api/orders/:id/confirm`, `OrderService.confirmReceipt`, `public.confirm_order_receipt_atomic`, `shared-infra` `process_expired_orders()` | 驗證買家手動確認與逾期自動完成皆轉 `COMPLETED`、刊登轉 `SOLD` 並開啟 `review_deadline`（`UT-ORD-12`） |
| **`FR-016`** | `POST /api/orders/:id/cancel`, `CancelOrderSchema`, `OrderService.cancelOrder`, `public.cancel_order_atomic` | 驗證待出貨期內買／賣家主動取消與非 `PENDING_SHIPMENT` 拒取消（`UT-ORD-13`, `UT-ORD-14`） |
| **`BR-002`** | `public.create_order_atomic`（`FOR UPDATE`）, `uq_orders_active_listing` 部分唯一索引 | 並發搶購整合測試驗證僅 1 筆成功且刊登轉 `LOCKED`（`UT-ORD-08` + 並發測試） |
| **`BR-003`** | `OrderPolicy.assertWithinDeadline`, `DeadlineClock.isBeforeDeadline`, `public.ship_order_atomic` 內 `p_received_at < ship_deadline`, `pg_cron` 排程 | 邊界時間測試 `now === ship_deadline` 拒出貨與 60 秒內自動取消（`UT-ORD-03`, `UT-ORD-10`） |
| **`BR-004`** | `OrderPolicy.assertWithinDeadline`, `public.mark_order_picked_up_atomic`, `public.confirm_order_receipt_atomic` | 驗證取貨啟動確認計時、邊界時間 `now === confirm_deadline` 拒確認收貨（`UT-ORD-03`, `UT-ORD-12`） |
| **`BR-005`** | `idx_orders_pending_confirm_deadline`, `shared-infra` `process_expired_orders()` | 與 `shared-infra` 排程整合測試驗證逾確認期限且非 `DISPUTED` 訂單於 60 秒內自動完成 |
| **`BR-011`** | `OrderPolicy.canViewRecipientPii`, `OrderPolicy.maskRecipientPii`, `public.orders` 欄層 `REVOKE SELECT` | 驗證賣家於 `PENDING_SHIPMENT / SHIPPING / PENDING_CONFIRMATION` 可見、其餘 3 狀態回 `null`（`UT-ORD-04`, `UT-ORD-05`） |
| **`BR-012`** | `create_order_atomic`, `mark_order_picked_up_atomic`, `confirm_order_receipt_atomic` 各階段當下快照 `system_settings` | 驗證調整期限不影響已開始計時之訂單階段（`UT-ORD-15`） |
| **`BR-013`** | `public.cancel_order_atomic`, `pg_cron` 自動取消, `uq_orders_active_listing`（`WHERE status <> 'CANCELLED'`） | 驗證取消後刊登轉 `INACTIVE` 不自動恢復可售；手動重上架後新訂單不受阻（`UT-ORD-13`） |
| **`NFR-002`** | `OrderStateMachine` 6 狀態轉移表與所有 RPC 前置狀態檢核 | 全狀態 × 全事件單元測試矩陣驗證合法轉移通過、非法轉移一律回 `409 INVALID_STATE_TRANSITION`（`UT-ORD-01`, `UT-ORD-02`） |
| **`NFR-003`** | `public.create_order_atomic`（`SELECT ... FOR UPDATE` + 失敗回傳「此刊登已被下單，無法購買」） | 並發兩買家同時呼叫下單僅一筆成立，失敗者不建單且回 `409` 與指定提示訊息（`UT-ORD-08`） |
| **`FR-022`、`NFR-006`** | `getOrderDetailForAdmin`、`getRecipientPiiForAdmin`、`read_order_recipient_pii_for_admin` | `UT-ORD-17`、`UT-ORD-20`、Admin `INT-ADM-04` |
| **`NFR-008`** | `CreateOrderSchema`（`.strict()` 互斥驗證宅配／超商欄位）, `chk_orders_delivery_fields` CHECK 約束 | 驗證缺必要欄位或夾帶身分證／生日等多餘欄位回 `400 VALIDATION_ERROR`（`UT-ORD-06`, `UT-ORD-07`） |
| **`NFR-009`** | `OrderPolicy.maskRecipientPii`, `OrderService.getOrderDetail`, `OrderService.getOrderDetailForAdmin`、`getRecipientPiiForAdmin`, `orders` RLS＋欄層權限 | 驗證第三人受 RLS 阻擋回 `404`（非參與者列縱深防禦回 `403`）、前端直查 PII 遭 Postgres 拒絕、管理員查閱必記 `RECIPIENT_PII_VIEW`（`UT-ORD-05`, `UT-ORD-16`, `UT-ORD-17`, `UT-ORD-20`、Admin `INT-ADM-04`） |

---

## 8. 單元測試規劃（Unit Test Plan）

[DR-02／DR-09 設計與驗證紀錄](../../appendix/ai_design_review_order_admin.md)

所有測試置於 `tests/unit/order/*.spec.ts`，以 Vitest 搭配純函式直測及 Fake `OrderRepository`／Fake `DeadlineClock`／Fake `AuditLogService` 執行，無須連線真實資料庫（作為 `#35` STS 與正式實作階段之自動化測試基線）：

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| **`UT-ORD-01`** | `OrderStateMachine` | 依序驗證所有 9 組合法轉移事件（含 `PENDING_SHIPMENT -> SHIPPING -> PENDING_CONFIRMATION -> COMPLETED` 與爭議／取消分支） | 回傳正確目標 `OrderStatus`，`canTransition()` 回傳 `true` |
| **`UT-ORD-02`** | `OrderStateMachine` | 測試所有非法轉移組合（如 `PENDING_SHIPMENT` 直接轉 `COMPLETED`、`SHIPPING` 觸發 `CANCEL_MANUAL`、`COMPLETED`/`CANCELLED` 任何轉移） | `canTransition()` 回傳 `false`，`assertTransition()` 拋出 `AppError(409, 'INVALID_STATE_TRANSITION')` |
| **`UT-ORD-03`** | `OrderPolicy` | 驗證時間邊界：`now` 早於期限 1 毫秒（`now < deadline`）、剛好等於期限（`now === deadline`）與晚於期限（`now > deadline`） | `now < deadline` 通過；`now === deadline` 與 `now > deadline` 皆拋出 `AppError(422, 'DEADLINE_EXPIRED')` |
| **`UT-ORD-04`** | `OrderPolicy` | 以賣家身分測試 6 種訂單狀態下 `maskRecipientPii()` 之結果 | `PENDING_SHIPMENT`、`SHIPPING`、`PENDING_CONFIRMATION` 回傳完整收件個資；`DISPUTED`、`COMPLETED`、`CANCELLED` 回傳 `null` |
| **`UT-ORD-05`** | `OrderPolicy` | 以買家本人、第三人（非買非賣）呼叫 `canViewRecipientPii()` | 買家於 6 狀態皆為 `true`；第三人一律 `false` |
| **`UT-ORD-06`** | `CreateOrderSchema` | 驗證宅配（缺 `recipientAddress` 或多傳 `storeName`）與超商取貨（缺 `storeChain` 或 `storeName`）以及夾帶額外個資欄位（如 `idNumber`） | `.strict()` 與 `discriminatedUnion` 檢核失敗，回傳 `VALIDATION_ERROR` |
| **`UT-ORD-07`** | `OrderService` | 買家對自己刊登下單（`actor.userId === listing.sellerId`） | 拒絕建單並拋出 `AppError(403, 'FORBIDDEN')` |
| **`UT-ORD-08`** | `OrderService` | 模擬並發競爭失敗：Fake `OrderRepository.createOrderAtomic` 拋出 `LISTING_ALREADY_ORDERED` | 回傳 `AppError(409, 'LISTING_ALREADY_ORDERED')` 且訊息為「此刊登已被下單，無法購買」，不寫入重複訂單 |
| **`UT-ORD-09`** | `ShipOrderSchema` | 測試 `shippingMethod`（全空白／超過 50 字／含前後空白剛好 50 字）與 `trackingNumber`（含中文或特殊符號 `@`／超過 100 字元／合法 `TW-2026-001`） | 不合規輸入遭 Zod 拒絕；前後空白經 trim 後落在 1～50 字與合法 `[A-Za-z0-9-]` 者通過 |
| **`UT-ORD-10`** | `OrderService` | 賣家於 `now === shipDeadline` 呼叫 `markShipped()`，以及買家嘗試呼叫 `markShipped()` | 逾期回 `422 DEADLINE_EXPIRED` 且不呼叫 RPC；買家呼叫回 `403 FORBIDDEN` |
| **`UT-ORD-11`** | `OrderService` | 買家於 `SHIPPING` 呼叫 `markPickedUp()`，以及賣家嘗試呼叫 `markPickedUp()` | 買家呼叫成功轉 `PENDING_CONFIRMATION` 與 `DELIVERED`；賣家呼叫回 `403 FORBIDDEN` |
| **`UT-ORD-12`** | `OrderService` | 買家於確認期限內呼叫 `confirmReceipt()` 與於 `now === confirmDeadline` 呼叫 `confirmReceipt()` | 期限內成功轉 `COMPLETED`（且回傳 DTO 若為賣家視角則遮罩個資）；滿期限回 `422 DEADLINE_EXPIRED` |
| **`UT-ORD-13`** | `OrderService` | 買家與賣家各自於 `PENDING_SHIPMENT` 期內呼叫 `cancelOrder()` | 皆無須對方同意即成功轉 `CANCELLED`，聯動刊登轉 `INACTIVE` 並立即對賣家遮罩收件個資 |
| **`UT-ORD-14`** | `OrderService` | 於 `SHIPPING` 或 `PENDING_CONFIRMATION` 狀態呼叫 `cancelOrder()` | 拋出 `AppError(409, 'INVALID_STATE_TRANSITION')`，拒絕取消 |
| **`UT-ORD-15`** | `OrderService` / Snapshot | 驗證建單快照：下單回傳 DTO 完整保存 7 項書目欄位、`snapshotCondition`、`closingPrice` 與當下 `shipDeadline`（不受後續更改設定影響） | `bookSnapshot` 7 欄位與 `closingPrice` 完整保留且與建單時刻快照一致 |
| **`UT-ORD-16`** | `OrderService` | 驗證 `getOrderDetail()` 在第三人受 `User Client` + RLS 阻擋查無列時回傳 `404 NOT_FOUND`、非參與者取得資料列時由服務層縱深防禦回傳 `403 FORBIDDEN`，以及對賣家在 `COMPLETED` 狀態回傳 `isRecipientPiiMasked: true` 且 `recipientPii: null` | 嚴格隔離第三人（對齊 RLS 不洩漏資源存在性），並確保結束狀態不外洩買家個資 |
| **`UT-ORD-17`** | `OrderService` | 使用已核對的訂單／爭議情境顯式查閱，分別令稽核成功與失敗；另測角色無效及情境 ID 不符 | 成功只回 `RecipientPiiDto`，且寫一筆含系統情境備註的 `RECIPIENT_PII_VIEW`；稽核失敗回 `500` 且無收件欄位；無權或不符時不提交查閱稽核 |
| **`UT-ORD-18`** | `OrderService` | 呼叫 `hasOpenOrdersForUser(userId)` 測試使用者分別擁有 `DISPUTED` 訂單與僅有 `COMPLETED`／`CANCELLED` 訂單 | 存在進行中／爭議訂單時回傳 `true`（阻擋 `FR-024` 刪帳）；僅終態訂單時回傳 `false` |
| **`UT-ORD-19`** | `SupabaseOrderRepository` | 真實 Repository 注入 Fake RPC Client，分別提供出貨、固定取貨時間與缺少物流欄位的 RPC 回應。 | 出貨具方法、單號、`SHIPPED`、`shippedAt` 及 `pickedUpAt: null`；取貨具完整 `DELIVERED` 物流及指定 `pickedUpAt`。保留各操作人的個資投影；缺物流時回 `500`。 |
| **`UT-ORD-20`** | `OrderService` | 呼叫普通後台詳情 | 僅走安全欄位查詢，固定遮罩，無敏感欄位查詢或稽核。 |

PostgreSQL `INT-ORD-01` 納入 #35 STS，在 #36 的本地／CI 環境以實際 RPC 驗證出貨及取貨的回傳欄位等於該交易寫入值。另置入 `SHIPPING` 但缺物流的測試訂單，取貨須回內部錯誤，訂單狀態、階段期限及時間戳維持原值。
