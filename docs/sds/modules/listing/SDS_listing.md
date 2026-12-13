# SDS-MOD-02：書籍與刊登管理模組（Listing Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-02` |
| 所屬模組 | 書籍與刊登管理模組（`listing`） |
| 文件版本 | `v1.1` |
| 文件狀態 | **實作前設計基線候選（2026-12-10，依 #34 最終整合檢查更新）** |
| 負責組員 | `@hsiang051`（Issue #8 指派） |
| 對應程式碼目錄 | `app/pages/listings/`, `app/components/listing/`, `server/api/books/`, `server/api/listings/`, `server/modules/listing/`, `tests/unit/listing/` |
| 同資料夾圖檔規範 | 本模組之 `.mmd` 檔一律存放於本資料夾（例如 `./listing_class_diagram.mmd`、`./listing_publish_sequence.mmd`） |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [設計決策](../../architecture/03_design_decisions.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS.md](../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組負責書目（`Book`）建立與去重（含透過 ISBN 查詢外部 API 或手動填寫），以及賣家實體書刊登（`Listing`）之建立、編輯、下架與取消後手動重新上架管理。

範圍依 SRS v1.0 與 [Issue #8](https://github.com/hsiang051/NTUST-SE-Project/issues/8)。實體書跨刊登辨識、自動實拍辨識、管理員逐筆預審及獨立檢舉均排除於 MVP（BR-001、Q-016）。交易爭議中的實拍與書況由管理員依 FR-018 人工判斷。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| **`FR-004`** | 個人檔案顯示賣家刊登數量（透過 `ListingService.countListingsBySeller` 提供唯讀統計） | 協作（與 `account`） |
| **`FR-005`** | 賣家建立、編輯、上架、下架刊登；狀態為 `ACTIVE / LOCKED / SOLD / INACTIVE`；`LOCKED` 與 `SOLD` 不可編輯；`INACTIVE` 經確認在庫、更新書況與檢核後可手動重上架 | 主責 |
| **`FR-006`** | 輸入 ISBN 透過外部 API（Google Books API 或 Open Library API）帶入書名、作者、出版社與封面；查無資料提示手動填寫 | 主責（外部呼叫委派 `shared-infra`） |
| **`FR-007`** | 手動填寫書目（書名、作者、12 項預設分類必填；ISBN、出版社、版次、封面選填；符合字數與 ISBN-10/13 格式限制） | 主責 |
| **`FR-008`** | 每筆刊登必填 1～5 張實拍照片與賣家實拍聲明，於建立送出與上架時檢核 | 主責 |
| **`FR-021`** | 管理員查看所有刊登並強制下架違規刊登（`ACTIVE → INACTIVE` 並同交易寫入稽核） | 協作（與 `admin`） |
| **`BR-001`** | 一筆刊登代表一本實體書；價格限新臺幣整數 NT$1～100,000 | 主責 |
| **`BR-010`** | `Book` 與 `Listing` 分開保存；有 ISBN 以 ISBN 去重，無 ISBN 不自動去重，不同版次視為不同書目 | 主責 |
| **`BR-013`** | 訂單取消後刊登轉 `INACTIVE`，須由賣家手動確認在庫、更新書況並通過檢核後方可重新上架 | 協作（與 `order`） |
| **`NFR-007`** | 上傳圖片須檢查格式（JPEG/PNG/WebP）、大小（≤5 MB）與實圖解碼 | 委派 `shared-infra` |

---

## 2. 元件設計說明（Component Design Description）

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| `IsbnLookupSchema`、`BookInputSchema` | `shared/schemas/listing.schema.ts` | 驗證輸入，將有效的完整 ISBN 轉為相同的 ISBN-13。 | `shared/utils/isbn.ts` |
| `ListingService` | `server/modules/listing/listing.service.ts` | 模組唯一公開入口。編排 ISBN 查詢、本人刊登查詢及寫入，將資料組為 DTO。 | `ListingPolicy`、`ListingRepository`、`ExternalBookClient`、`ImageUploadService` |
| `ListingPolicy` | `server/modules/listing/listing.policy.ts` | 以純函式檢查擁有權、操作與狀態、價格、書況、照片數量與實拍聲明。 | `shared/types`、`shared/constants` |
| `ListingRepository` | `server/modules/listing/listing.repository.ts` | 定義資料存取介面並封裝 Supabase 實作。一般讀取走 User Client，寫入呼叫特定 PostgreSQL RPC。 | `SupabaseClientProvider`、`shared/types` |
| `ExternalBookClient` | `server/modules/shared-infra/external-book.client.ts` | 依 ISBN 向 Google Books API 或 Open Library API 查詢，封裝供應商選擇、資料轉換、逾時與降級。 | 由 `shared-infra` 管理 Adapter |
| `ImageUploadService` | `server/modules/shared-infra/image-upload.service.ts` | 共用上傳端點委派格式、大小及完整解碼檢核。Listing 在建立、換照片及重新上架前，透過 `verifyOwnedImages` 查驗照片路徑的用途、歸屬與存在性。 | 由 `shared-infra` 管理圖片驗證與 Storage Adapter |

前端以 HTTP 與 `shared/` 共用契約互動。Nitro Route Handler 執行守衛、解析 DTO、呼叫 Service 和轉換 HTTP 錯誤。Service 接收伺服器建立的權限上下文，依賴透過建構子或工廠注入。Listing 沿用 `DD-03` 的共用 Adapter，Policy 維持純函式。圖中 `ListingPhoto` 為持久化明細，對應 UML 的 `Listing.photoUrls`。`Book` 的選填欄位見第 6 節；依 Part A 決議 1A，`seller_id` 維持 `NOT NULL`，刪帳後指向去識別化帳號列。照片查驗採用已合併的 [PR #13](https://github.com/hsiang051/NTUST-SE-Project/pull/13) 所定義的 `ImageUploadService.verifyOwnedImages`。

原始圖檔：[listing_class_diagram.mmd](./listing_class_diagram.mmd)

```mermaid
classDiagram
    direction TB

    class ListingApi {
        <<Nitro>>
    }

    class ListingSchemas {
        <<Zod>>
        +IsbnLookupSchema
        +BookInputSchema
    }

    class IsbnUtils {
        <<shared/utils/isbn.ts>>
        +compactIsbn(input) string
        +normalizeIsbn(input) string?
    }

    class ListingService {
        +lookupBookByIsbn(actor, isbn13) IsbnLookupDto
        +listMyListings(actor) ListingDtoArray
        +getMyListing(actor, listingId) ListingDto
        +createListing(actor, input) ListingDto
        +editListing(actor, listingId, input) ListingDto
        +delistListing(actor, listingId) ListingDto
        +relistListing(actor, listingId, input) ListingDto
        +countListingsBySeller(actor, sellerId) number
        +listListingsForAdmin(actor, page) Page~AdminListingSummary~
        +getListingForAdmin(actor, id) AdminListingDetail
        +forceDelistForAdmin(actor, id) void
    }

    class ListingPolicy {
        +assertOwner(actorId, sellerId)
        +assertAllowedAction(action, status)
        +assertPublishRequirements(conditionDescription, price, photoPaths, photoDeclaration)
    }

    class ListingRepository {
        <<interface>>
        +findOwnedListings(actorId) ListingArray
        +findOwnedListing(actorId, listingId) Listing
        +createListing(actorId, input) Listing
        +editListing(actorId, listingId, input) Listing
        +delistListing(actorId, listingId) Listing
        +relistListing(actorId, listingId, input) Listing
    }

    class ExternalBookClient {
        <<interface>>
        +lookupByIsbn(isbn13) ExternalBookMetadata?
    }

    class ImageUploadService {
        <<shared-infra>>
        +verifyOwnedImages(params) VerifiedImageRef[]
    }

    class Book {
        +UUID id
        +String isbn
        +String title
        +String author
        +String publisher
        +String edition
        +BookCategory category
        +String coverUrl
    }

    class Listing {
        +UUID id
        +UUID bookId
        +UUID sellerId
        +Integer price
        +String conditionDescription
        +Boolean photoDeclaration
        +ListingStatus status
        +DateTime createdAt
        +DateTime updatedAt
    }

    class ListingPhoto {
        +UUID listingId
        +Integer position
        +String storagePath
    }

    class ListingStatus {
        <<enumeration>>
        ACTIVE
        LOCKED
        SOLD
        INACTIVE
    }

    class BookCategory {
        <<enumeration>>
        LITERATURE
        BUSINESS
        SCIENCE
        HUMANITIES
        ART_DESIGN
        COMPUTER_IT
        LANGUAGE
        EXAM
        COMIC_LIGHT_NOVEL
        LIFESTYLE
        CHILDREN
        OTHER
    }

    ListingApi ..> ListingSchemas : validate
    ListingApi ..> ListingService : delegate
    ListingSchemas ..> IsbnUtils : normalize full ISBN
    ListingService --> ListingPolicy
    ListingService --> ListingRepository
    ListingService --> ExternalBookClient : shared-infra
    ListingService --> ImageUploadService
    ListingRepository ..> Listing
    Book "1" -- "0..*" Listing
    Listing "1" *-- "1..5" ListingPhoto
    Listing --> ListingStatus
    Book --> BookCategory
```

## 3. 核心流程與演算法（Workflows and Algorithms）

### 3.1 ISBN 自動帶入與手動填寫（UC08～UC09，FR-006、FR-007）

1. Nitro 驗證賣家，由 `IsbnLookupSchema` 呼叫共用 `normalizeIsbn` 取得 ISBN-13，再交給 `ListingService.lookupBookByIsbn`。Service 把正規化的 ISBN-13 傳給 `ExternalBookClient.lookupByIsbn` 取得書名、作者、出版社與封面候選。分類與版次由賣家填寫。
2. 找到可用候選時僅帶入表單。賣家可修正欄位，送出時仍適用完整 `BookInputSchema`。外部候選超出欄位限制時由表單提示修正，保留其他已填資料。
3. 查無資料或共用查詢完成降級後仍無結果，回傳 `found: false` 及「查無資料，請手動填寫」。賣家可保留其合法 ISBN，手動填寫書目。非法 ISBN 在呼叫外部服務前回 `400`。查詢流程只回傳表單候選。

### 3.2 書目識別與去重（FR-007、BR-010）

1. `shared/utils/isbn.ts` 的純函式 `normalizeIsbn(input: string): string | null` 是完整 ISBN 格式、校驗碼及轉換的單一來源。`compactIsbn` 去除 ASCII 連字號與空白字元並轉大寫。ISBN-10 前九碼為數字，末碼可為數字或 `X`（代表 10），加權總和（權重 10 至 1）須可被 11 整除。有效 ISBN-10 取前九碼加上 `978` 前綴，重算 ISBN-13 校驗碼。ISBN-13 須為以 `978`／`979` 開頭的 13 位數字，校驗碼依前十二碼的 1、3 交替加權總和補至 10 的倍數。成功回傳 13 位 ISBN 字串，格式或校驗碼錯誤回傳 `null`。
   `IsbnLookupSchema` 與 `BookInputSchema.isbn` 均呼叫此函式。查詢 ISBN 必填。建檔時缺省、空白或明確空值存為 `NULL`，其餘輸入必須通過校驗，並以正規化結果作為書目儲存鍵。
2. 建立交易內，無 ISBN 時直接插入新 `Book`，即使書名、作者與版次相同也各自保留。有 ISBN 時以唯一索引與 `INSERT … ON CONFLICT … DO NOTHING` 仲裁同時建立，再於同交易以第二個查詢取回既有 `Book`（採 PostgreSQL `READ COMMITTED`，見第 6.3 節）。
3. 同一正規化 ISBN 的既有書目須先取得列鎖，再核對版次。輸入留空或與既有版次相符時沿用原書目。既有版次為 `NULL` 且本次有填時，只補上版次欄位，與新刊登一併提交。兩側都有值且不同時回 `409 CONFLICT`，提示「請確認 ISBN 與版次」。若確認既有資料填錯，由團隊核對實際 ISBN 和版次後更正共用書目。不同版次採各自正確的 ISBN，確無 ISBN 時另建書目。建立回應採實際關聯的書目。既有訂單保留成立時的快照。

### 3.3 建立刊登並上架（UC10，FR-005、FR-008、BR-001、NFR-007）

1. 賣家經 `POST /api/uploads/images` 逐張上傳實拍照片，指定用途 `listing_photo`。共用服務驗證 JPEG／PNG／WebP、單張 ≤ 5 MB 及實際解碼，成功才寫入 Storage。表單收集回傳的 `path`。
2. 賣家送出書目、書況、價格、1～5 個互異的照片路徑及實拍聲明 `true`。Service 檢核寫入身分與業務條件，呼叫 `verifyOwnedImages({ actorId: actor.userId, purpose: "listing_photo", paths: photoPaths })`。共用服務查驗每張照片的存在、用途與擁有者，沿用上傳時的格式、大小及解碼結果。查驗成功後用 `VerifiedImageRef[]` 的 `path` 寫入照片明細，並使用伺服器產生的 `publicUrl` 組裝回應。失敗時依 §4.2 回應，停止寫入。
3. `listing_create` 在同一交易重驗賣家、建立或重用書目、建立一筆對應一本實體書的 `Listing` 和所有照片明細。建立成功即為 `ACTIVE` 並回 `201`。資料庫寫入失敗時書目、刊登、照片明細一起回滾，已驗證的上傳照片仍可用於重送表單。若請求逾時而結果不明，先重新整理本人刊登清單確認結果，避免重複建立。

### 3.4 編輯、下架與手動重新上架（UC11，FR-005、FR-008、BR-013）

| 操作／事件 | 原狀態 → 結果 | 檢核與主責 |
| :--- | :--- | :--- |
| 建立 | 無 → `ACTIVE` | Listing 驗證賣家、書目、書況、價格及照片 |
| 編輯 | `ACTIVE` → `ACTIVE`，`INACTIVE` → `INACTIVE` | 本人可編輯書況、價格或替換照片集合。欄位更新後仍須滿足照片與價格規則。 |
| 賣家手動下架 | `ACTIVE` → `INACTIVE` | 僅本人操作，停止公開展示及接受新下單，保留刊登、照片及既有交易 |
| 賣家手動重新上架 | `INACTIVE` → `ACTIVE` | 本人明確確認仍持有該書，送出本次檢視後的書況與完整刊登資料，重新檢查照片與聲明 |
| 買家下單成功 | `ACTIVE` → `LOCKED` | Order 原子建單並鎖定刊登（FR-012、BR-002） |
| 訂單取消 | `LOCKED` → `INACTIVE` | 人工、逾期或裁決買家有理均保留舊訂單並維持不可售（BR-013） |
| 訂單完成 | `LOCKED` → `SOLD` | Order 或裁決流程依架構原子更新 |
| 管理員強制下架 | `ACTIVE` → `INACTIVE` | Admin 守衛及稽核，Listing 端契約見 §6.3（FR-021） |
| 帳號停用／刪帳 | `ACTIVE` → `INACTIVE` | Account 擁有交易，鎖定帳號與在售刊登後下架。停用同交易稽核。 |

- `LOCKED` 與 `SOLD` 禁止賣家編輯、下架及重新上架。賣家端點僅支援表中列出的操作。編輯採欄位更新，有換照片時依 §3.3 呼叫 `verifyOwnedImages`；§4.3 定義照片替換條件。
- 下架由 Listing 經 Repository 呼叫 `listing_delist`，將原刊登轉為 `INACTIVE`。此流程使用 `shared-infra` 提供的 Supabase Client；照片物件、照片明細與原有公開網址均保留。
- 重新上架須於同一請求送出 `inStockConfirmed: true`、本次書況、價格及照片集合。可沿用仍有效的既有照片，完整照片集合須依 §3.3 呼叫 `verifyOwnedImages` 查驗。賣家重新檢視後可送出與原值相同的書況描述。成功後沿用原刊登 ID，舊訂單資料及快照保持原樣，新下單由 Order 建立新訂單並按 BR-002 競爭鎖定。
- 更新前 Service 查驗目前擁有權與狀態，再由 RPC 對 `listings` 同一列取鎖並重新判定。若下單先取得鎖並已轉 `LOCKED`，賣家寫入回 `409`。若賣家先完成編輯，後續成功下單以新資料建立快照。若賣家先下架，後續下單無法通過 `ACTIVE` 條件。

原始圖檔：[listing_publish_sequence.mmd](./listing_publish_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor Seller as 賣家
    participant API as Nitro Listing API
    participant Shared as shared-infra
    participant Service as ListingService
    participant Policy as ListingPolicy
    participant Repo as ListingRepository
    participant DB as PostgreSQL RPC

    opt 建立時以 ISBN 帶入書目
        Seller->>API: GET /api/books/isbn?isbn=...
        API->>API: requireVerifiedUser 與 IsbnLookupSchema 使用 normalizeIsbn
        alt 守衛與 ISBN 驗證通過
            API->>Service: lookupBookByIsbn(actor, isbn13)
            Service->>Shared: ExternalBookClient.lookupByIsbn(isbn13)
            Shared-->>Service: 書目候選或 null
            Service-->>API: IsbnLookupDto
            API-->>Seller: 帶入欄位或提示「查無資料，請手動填寫」
        else 守衛或 ISBN 驗證失敗
            API-->>Seller: 4xx，未呼叫外部查詢
        end
    end

    opt 上傳新實拍照片
        Seller->>Shared: POST /api/uploads/images（listing_photo）
        Shared->>Shared: 驗證帳號、大小、真實格式與完整解碼
        alt 驗證通過
            Shared-->>Seller: 201，上傳後的 Storage path
        else 驗證失敗
            Shared-->>Seller: 4xx，說明拒絕原因
        end
    end

    Seller->>API: POST /api/listings 或 POST /api/listings/{id}/relist
    API->>API: requireVerifiedUser 與 Zod 檢核
    Note over API: 建立時 BookInputSchema 以 normalizeIsbn 處理有填的 ISBN
    alt 守衛或欄位檢核失敗
        API-->>Seller: 4xx，無刊登異動
    else 通過
        API->>Service: createListing 或 relistListing
        opt 手動重新上架
            Service->>Repo: findOwnedListing(actorId, listingId)（User Client）
            Repo-->>Service: 本人刊登或查無
        end
        Service->>Policy: 檢核擁有權、狀態與上架條件
        alt 擁有權、狀態或上架條件不符
            Service-->>API: 業務錯誤，無刊登異動
            API-->>Seller: 統一錯誤回應
        else 上架條件通過
            Service->>Shared: verifyOwnedImages({ actorId, purpose: listing_photo, paths: photoPaths })
            Shared-->>Service: VerifiedImageRef[] 或查驗錯誤
            alt 查驗失敗
                Service-->>API: 400／403／422 或 503，無刊登異動
                API-->>Seller: 統一錯誤回應
            else 查驗通過
                Service->>Repo: createListing 或 relistListing
                Repo->>DB: listing_create 或 listing_relist（Service Role Client、actorId）
                alt 建立
                    DB->>DB: 重驗帳號，按 ISBN 規則建立或重用書目
                    DB->>DB: 同交易寫入 ACTIVE 刊登與實拍照片
                else 重新上架
                    DB->>DB: 重驗帳號並鎖定刊登列，重驗本人與 INACTIVE
                    DB->>DB: 同交易更新書況、價格及照片，轉 ACTIVE
                end
                DB-->>Repo: 已提交的刊登或回滾錯誤
                Repo-->>Service: 刊登資料或錯誤
                Service-->>API: ListingDto 或錯誤
                API-->>Seller: 建立 201、重新上架 200 或統一錯誤回應
            end
        end
    end
```

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints（`server/api/books/` & `server/api/listings/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| GET | `/api/books/isbn?isbn=…` | `requireVerifiedUser` | `IsbnLookupSchema` | `200 IsbnLookupDto` | FR-006 |
| GET | `/api/listings` | `requireAuth` | 無 | `200 ListingDto[]`，本人刊登，按建立時間及 ID 由新至舊 | FR-005 |
| GET | `/api/listings/:id` | `requireAuth` ＋本人 | `ListingIdSchema` | `200 ListingDto` | FR-005 |
| POST | `/api/listings` | `requireVerifiedUser` | `CreateListingSchema` | `201 ListingDto` | FR-005、FR-007、FR-008、BR-001、BR-010 |
| PATCH | `/api/listings/:id` | `requireAuth` ＋未停用、本人 | `ListingIdSchema` ＋ `EditListingSchema` | `200 ListingDto` | FR-005、FR-008、BR-001 |
| POST | `/api/listings/:id/delist` | `requireAuth` ＋未停用、本人 | `ListingIdSchema`，無 body | `200 ListingDto` | FR-005 |
| POST | `/api/listings/:id/relist` | `requireVerifiedUser` ＋本人 | `ListingIdSchema` ＋ `RelistListingSchema` | `200 ListingDto` | FR-005、FR-008、BR-013 |

共用上傳相依為 `POST /api/uploads/images`（`multipart/form-data`、`file`、`purpose=listing_photo`）。實際上傳規格由 [Shared Infra SDS](../shared-infra/SDS_shared_infra.md) 管理。Browse 的公開書籍查詢仍由 Browse 提供。

### 4.2 公開 Service 介面與錯誤碼

以下方法由 Nitro 路由或經確認的模組使用。可選欄位及 `null` 規則見 §4.3。

```ts
// 由已驗證可信 Session 及伺服器端帳號狀態建立。
type ListingActor = { userId: string; isActive: boolean; isEmailVerified: boolean }

interface ListingService {
  lookupBookByIsbn(actor: ListingActor, isbn13: string): Promise<IsbnLookupDto>
  listMyListings(actor: ListingActor): Promise<ListingDto[]>
  getMyListing(actor: ListingActor, listingId: string): Promise<ListingDto>
  createListing(actor: ListingActor, input: CreateListingInput): Promise<ListingDto>
  editListing(actor: ListingActor, listingId: string, input: EditListingInput): Promise<ListingDto>
  delistListing(actor: ListingActor, listingId: string): Promise<ListingDto>
  relistListing(actor: ListingActor, listingId: string, input: RelistListingInput): Promise<ListingDto>
  countListingsBySeller(actor: AuthContext, sellerId: string): Promise<number>
  listListingsForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminListingSummary>>
  getListingForAdmin(actor: AuthContext, id: string): Promise<AdminListingDetail>
  forceDelistForAdmin(actor: AuthContext, id: string): Promise<void>
}
```

`countListingsBySeller` 供 Account 查閱個人檔案，接受本人或有效管理員，以 User Client 計算該賣家全部刊登。

`ListingDto` 含 `id`、`book`（`id` 及七項書目欄位）、`price`、`conditionDescription`、`status`、`photoDeclaration`、按位置排序的 `photos: { path, url }[]`、`createdAt`、`updatedAt`（ISO 8601）。賣家回填 `path` 以保留既有照片。`url` 由伺服器根據受信任的 Storage 路徑產生；寫入時可採用 `VerifiedImageRef.publicUrl`。`IsbnLookupDto` 為 `{ found: true, book: { title, author, publisher, coverUrl } }` 或 `{ found: false, message: "查無資料，請手動填寫" }`，其中 `publisher`、`coverUrl` 可為 `null`。

錯誤依 [Shared Infra SDS](../shared-infra/SDS_shared_infra.md) §4.3，由 `toHttpError` 統一成 `{ error: { code, message, details, requestId } }`。欄位驗證可在 `details` 附安全的欄位路徑。資料庫錯誤轉成對應業務碼。

| HTTP | code | 情境／顯示訊息 |
| :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | 缺少欄位、ISBN 格式或校驗碼錯誤、文字或價格超限、照片數量或路徑格式錯誤、路徑重複、缺少聲明或庫存確認。可在 `details` 標示對應欄位。 |
| 401 | `UNAUTHORIZED` | 未登入或工作階段失效。請先登入。 |
| 403 | `EMAIL_NOT_VERIFIED` | 查詢 ISBN、建立或上架時未驗證 Email。請先完成 Email 驗證。 |
| 403 | `ACCOUNT_SUSPENDED` | 停用帳號嘗試寫入。帳號已停用。 |
| 403 | `FORBIDDEN` | 引用他人上傳的照片或跨用途引用。請使用本人上傳的刊登照片。 |
| 404 | `NOT_FOUND` | 刊登不存在或非本人，統一顯示「找不到刊登」。 |
| 409 | `INVALID_STATE_TRANSITION` | 操作不適用當前狀態（含並行狀態轉移）。刊登狀態已變更或無法執行此操作。 |
| 409 | `CONFLICT` | ISBN 已對應其他非空版次。請確認 ISBN 與版次。 |
| 422 | `IMAGE_NOT_FOUND` | 照片路徑對應的物件不存在。請重新上傳該張實拍照片。 |
| 413／422 | `IMAGE_TOO_LARGE`／`IMAGE_UNSUPPORTED_FORMAT`／`IMAGE_CORRUPTED` | 共用上傳端點回報超過 5 MB、實際格式不支援或解碼失敗。 |
| 503 | `EXTERNAL_SERVICE_UNAVAILABLE` | 照片驗證所需的 Storage 暫時無法存取。請稍後重試。ISBN 查無資料或逾時降級見 §3.1。 |
| 500 | `INTERNAL_ERROR` | 未預期例外。暫時無法處理刊登。 |

### 4.3 Zod Schema 欄位規則

`shared/schemas/listing.schema.ts` 定義下列輸入及回應契約。Schema 嚴格解析物件，未知鍵視為錯誤。文字先修剪前後空白，字數以 Unicode code point 計，與 PostgreSQL `char_length` 對齊。

| Schema／欄位 | 規則 |
| :--- | :--- |
| `ListingIdSchema` | path param `id` 為 UUID。 |
| `IsbnLookupSchema` | query `isbn` 必填，使用 §3.2 的共用 `normalizeIsbn` 輸出有效 ISBN-13。 |
| `BookInputSchema.title`、`author` | 必填文字，修剪後 1～200 字。 |
| `BookInputSchema.publisher`、`edition` | 選填文字，修剪後最多 200 字。缺省、空白或明確傳入空值均轉 `null`。 |
| `BookInputSchema.isbn` | 選填，缺省、空白或明確傳入空值均轉 `null`，其餘輸入使用 §3.2 的共用 `normalizeIsbn` 驗證並輸出 ISBN-13。 |
| `BookInputSchema.category` | 必填 `BookCategory`，採下表 12 項。 |
| `BookInputSchema.coverUrl` | 選填，缺省、空白或明確傳入空值均轉 `null`，有值須為 HTTP(S) URL。由瀏覽器顯示書目封面，Nitro 不代抓使用者提供的 URL。 |
| `CreateListingSchema` | 必填 `book`（`BookInputSchema`）、`conditionDescription`、`price`、`photoPaths`、`photoDeclaration`。 |
| `EditListingSchema` | `conditionDescription`、`price` 或 `photoPaths` 至少提供一欄。若替換 `photoPaths`，須同送 `photoDeclaration: true`；未替換照片時沿用既有照片及聲明，省略聲明欄位。 |
| `RelistListingSchema` | 必填 `conditionDescription`、`price`、`photoPaths`、`photoDeclaration` 且 `inStockConfirmed: true`。 |
| `conditionDescription` | 必填時修剪後 1～2,000 字，自由文字。 |
| `price` | JSON 數字，限新臺幣整數 1～100,000（含邊界）。 |
| `photoPaths`、`photoDeclaration` | 照片路徑為 1～5 個互異、符合共用上傳格式的 UUID 物件路徑，副檔名為 `jpg`、`png` 或 `webp`，依輸入順序顯示。聲明須為布林字面值 `true`。Zod 檢查形狀，伺服器依 §5 查驗照片用途、擁有者及實際物件是否存在。 |

| `BookCategory` | 顯示名稱 | `BookCategory` | 顯示名稱 |
| :--- | :--- | :--- | :--- |
| `LITERATURE` | 文學小說 | `BUSINESS` | 商業理財 |
| `SCIENCE` | 自然科普 | `HUMANITIES` | 人文社科 |
| `ART_DESIGN` | 藝術設計 | `COMPUTER_IT` | 電腦資訊 |
| `LANGUAGE` | 語言學習 | `EXAM` | 考試用書 |
| `COMIC_LIGHT_NOVEL` | 漫畫輕小說 | `LIFESTYLE` | 生活風格 |
| `CHILDREN` | 童書 | `OTHER` | 其他 |

## 5. 安全與存取控制設計（Component & Interface Secure Design）

| 邊界 | 控制 |
| :--- | :--- |
| Nitro 守衛 | `requireAuth` 驗證 Session。ISBN 查詢、刊登建立及重新上架另須 `requireVerifiedUser`，取應用層的 `users.is_email_verified` 與 `is_active` 狀態。編輯與下架要求本人及未停用。本人以 Session ID 比對 `seller_id`，並在 RPC 內再次檢查。 |
| Nitro User Client | `SupabaseClientProvider.getUserClient(event)`（內部封裝 `serverSupabaseClient(event)`）帶入請求的 JWT，由本人列表／詳情及後台唯讀查詢使用。Browse 公開讀取同樣受 RLS 約束，匿名僅可看允許公開的在售資料。 |
| Nitro Service Role Client | `SupabaseClientProvider.getServiceRoleClient()`（透過請求範圍 Adapter 封裝 `serverSupabaseServiceRole(event)`）限第 6.3 節的原子寫入或特權狀態操作。守衛完成後由伺服器傳入 `actorId`，RPC 按操作重查帳號、擁有權及前置狀態。瀏覽器只經 Nitro 呼叫業務操作，金鑰留在伺服器。 |
| 前端輸入 | Zod 拒絕額外鍵（如 `sellerId`、`actorId`、`status`）。任意 URL 只允許用作書目封面，刊登實拍引用只能來自共用上傳。書況與書目文字以純文字顯示。 |
| 實拍照片 | Storage 寫入限通過共用上傳管線。Listing 透過 `verifyOwnedImages` 確認物件存在於 `listing-photos`、用途為 `listing_photo`，且路徑的賣家 UUID 等於伺服器驗證取得的 `actorId`。該路徑前綴由伺服器在上傳時產生，檔案禁止使用者覆寫或刪除。重新上架沿用原物件時也須重新確認引用資格。 |
| 個資最小化 | Listing 僅使用賣家識別碼做授權與關聯。公開刊登回應限展示內容及賣家公開暱稱、平均評價（FR-004、FR-011），本人 DTO 限第 4.2 節欄位。帳號憑證、Email 及買家收件資料均由原主責模組管理。醫療器材相關網路安全與風險條款（IEC 81001-5-1、ISO 14971）為 `N/A`。 |

錯誤輸出省略權限查驗細節、原始 SQL、堆疊及憑證。`listing-photos` 沿用 [Shared Infra SDS](../shared-infra/SDS_shared_infra.md) §5.3 的公開唯讀設定。下架後，公開瀏覽只顯示仍為 `ACTIVE` 的刊登；持有原照片網址的人仍可讀取保留的照片。

## 6. 資料模型與持久化設計（Data Schema & Persistence）

### 6.1 PostgreSQL Schema、約束與索引（`supabase/migrations/0005_listing.sql`）

欄位位於 `public` schema。`ListingStatus` 與 `BookCategory` 分別映射為 PostgreSQL `listing_status` 與 `book_category` enum，採 §3.4／§4.3 的值。所有主鍵 UUID 保持穩定，時間使用 `timestamptz`，顯示為 Asia/Taipei。各欄位預設 `NOT NULL`，表內標示可空者除外。

| 資料表 | 欄位、型別與約束 |
| :--- | :--- |
| `books` | `id uuid PK DEFAULT gen_random_uuid()`；`isbn text NULL`，有值時須為以 978 或 979 開頭的 13 位數字；`title text`、`author text`（修剪後 1～200 字）；`publisher text NULL`、`edition text NULL`（有值時修剪後 1～200 字）；`category book_category`；`cover_url text NULL`（有值為 HTTP(S) URL，由 Zod 驗證）。 |
| `listings` | `id uuid PK DEFAULT gen_random_uuid()`；`book_id uuid`，FK 至 `books(id) ON DELETE RESTRICT`；`seller_id uuid NOT NULL`，FK 至 `public.users(id) ON DELETE RESTRICT`，刪帳後仍指向去識別化歷史列；`price integer CHECK (price BETWEEN 1 AND 100000)`；`condition_description text`（修剪後 1～2,000 字）；`photo_declaration boolean CHECK (photo_declaration)`；`status listing_status` 由 RPC 設定；`created_at timestamptz DEFAULT now()`、`updated_at timestamptz DEFAULT now()`，寫入成功時更新後者。 |
| `listing_photos` | `listing_id uuid`，FK 至 `listings(id) ON DELETE RESTRICT`；`position smallint CHECK (position BETWEEN 1 AND 5)`；`storage_path text`（共用服務產生的路徑，桶別固定為刊登照片）；複合 PK `(listing_id, position)`，同一刊登 `UNIQUE (listing_id, storage_path)`。 |

必填文字在資料庫以 `CHECK (char_length(btrim(column)) BETWEEN 1 AND upper_bound)` 拒絕空白或超限值，RPC 僅寫入已依 §4.3 修剪的文字。刊登不存在庫存數量欄位。成立的刊登相片以寫入 RPC 在交易內維持 1～5 張與連續順序；編輯替換採同交易重建明細。照片與 DB 分開儲存，Listing 保留上傳物件供表單重試，下架與重上架均保留原訂單與評價。

| 索引 | 用途 |
| :--- | :--- |
| `CREATE UNIQUE INDEX books_isbn_uq ON public.books (isbn) WHERE isbn IS NOT NULL` | ISBN 去重與並行仲裁，無 ISBN 可有多本 |
| `listings (seller_id, created_at DESC, id DESC)` | 本人管理清單 |
| `listings (book_id, price) WHERE status = 'ACTIVE'` | 在售書籍頁與價格範圍查詢 |
| `book_id` 一般索引 | 支援 FK 關聯及依書目查找各狀態刊登 |
| `listing_photos` 主鍵與唯一索引 | 依刊登取出排序後的照片，限制同刊登重複路徑 |

### 6.2 RLS Policy

三表以 `ENABLE ROW LEVEL SECURITY` 啟用 RLS，對 `anon`／`authenticated` 撤銷 `INSERT / UPDATE / DELETE / TRUNCATE`，且僅定義 `SELECT` Policy。RLS 約束資料列，API 仍依用途投影資料。公開讀取的 `authenticated` 分支與 `anon` 相同，另外允許本人讀取如下。

| 表 | SELECT Policy（`TO anon, authenticated`） |
| :--- | :--- |
| `listings` | 公開角色可見 `ACTIVE`。登入者若為仍有效且未刪除的本人，亦可見本人刊登；本人 Service 另以可信賣家 ID 過濾。 |
| `books` | `EXISTS (SELECT 1 FROM public.listings l WHERE l.book_id = books.id)`。子查詢受 `listings` RLS 篩選，需至少一筆可見的關聯刊登。 |
| `listing_photos` | `EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_photos.listing_id)`。照片明細比照刊登可見性。 |

另對 `authenticated` 提供以 `public.is_admin()` 為條件的 `listings` SELECT policy，允許有效管理員經 Listing 公開後台介面查閱全量；書目與照片依關聯列可見性。依 FR-021 由 `listListingsForAdmin`、`getListingForAdmin` 組成 [Admin §4.2](../admin/SDS_admin.md#42-adminservice-公開方法與回應型別) 的 DTO，去識別化賣家仍有 `sellerId`。

Listing 提供下列公開唯讀投影給 Browse。以查詢者權限套用底層 RLS，另固定篩選 `ACTIVE`。下表所需欄位授予 `anon`／`authenticated` SELECT：`listings` 的 `id`、`book_id`、`seller_id`、`price`、`condition_description`、`status`，`listing_photos` 的 `listing_id`、`storage_path`、`position`，以及 Browse §6.1 的書目欄位。本人與後台投影的其餘刊登欄位授予 `authenticated` SELECT，列可見性仍依各自 policy。

```sql
CREATE VIEW public.browse_active_listings
WITH (security_invoker = true) AS
SELECT l.id AS listing_id,
       l.book_id,
       l.seller_id,
       l.price,
       l.condition_description,
       ARRAY(
         SELECT p.storage_path
         FROM public.listing_photos AS p
         WHERE p.listing_id = l.id
         ORDER BY p.position
       ) AS photo_paths
FROM public.listings AS l
WHERE l.status = 'ACTIVE';

REVOKE ALL ON public.browse_active_listings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.browse_active_listings TO anon, authenticated;
```

### 6.3 核心寫入／特權 RPC

下列介面均為 SDS 規格，參數一律以具名欄位綁定。`p_input jsonb` 的內容對應各操作已檢核的 DTO（建立時 ISBN 已正規化），五支 RPC 回傳 `jsonb` 物件，由 `book`（`books` 資料列）、`listing`（`listings` 資料列）及 `photos`（依 `position` 排序的 `listing_photos` 資料列陣列）組成。欄位沿用資料庫 snake_case，Repository 再映射對外 DTO 與圖片 URL。賣家身分 `p_actor_id` 由 Nitro 建立。RPC 重讀存在且未停用的帳號，建立及重新上架另重驗 Email，並將帳號狀態鎖在交易內（例如 `FOR SHARE`）。更新用 `SELECT … FOR UPDATE` 鎖住刊登列，重驗原狀態和擁有權後才讀寫附屬資料。所有違反前置條件的操作回滾整筆交易。

| RPC（`public`） | 交易內容 |
| :--- | :--- |
| `listing_create(p_actor_id uuid, p_input jsonb)` | 依 §3.2 解析書目。部分唯一索引的衝突目標用 `ON CONFLICT (isbn) WHERE isbn IS NOT NULL DO NOTHING`，有衝突時在下一個 SQL statement 鎖定已提交書目（`FOR UPDATE`）並依 §3.2 核對或補填版次。一併寫入刊登、聲明與照片。 |
| `listing_edit(p_actor_id uuid, p_listing_id uuid, p_input jsonb)` | 只允許 `ACTIVE` 或 `INACTIVE`。以鎖內現況合併部分欄位；有新照片集合才換明細，並檢核最後一次寫入結果。 |
| `listing_delist(p_actor_id uuid, p_listing_id uuid)` | 受限的狀態異動，只允許本人將 `ACTIVE` 轉成 `INACTIVE`，與交易使用相同刊登列鎖。 |
| `listing_relist(p_actor_id uuid, p_listing_id uuid, p_input jsonb)` | 只允許 `INACTIVE`。驗證庫存確認、必填欄位、照片及實拍聲明後，在同一交易更新資料並改為 `ACTIVE`。 |
| `listing_force_delist(p_actor_id uuid, p_listing_id uuid)` | 鎖定並重驗有效管理員，再鎖定該筆刊登。限定 `ACTIVE → INACTIVE`，以 `append_audit_log` 寫入 `LISTING_FORCE_DELIST`。查無刊登回 404，狀態不符回 409，稽核失敗整筆回滾。 |

照片路徑格式、數量、唯一性與聲明由 RPC 再確認。物件存在性與上傳驗證由 Service 在進入 RPC 前向共用服務查驗。修改刊登與替換照片均透過這些寫入路徑，保留跨表一致性；跨模組訂單 RPC 僅依第 3.4 節協調刊登狀態轉移。
權限按 SDS 架構規範（[系統架構總覽 §2.2](../../architecture/02_architecture_overview.md#22-系統部署拓樸與信任邊界deployment-trust-boundaries)）設定。基準 migration 由團隊指定 RPC 建立角色並依架構套用 `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated`。Listing 各函式另明確撤權及授權。

```sql
REVOKE EXECUTE ON FUNCTION public.listing_create(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.listing_edit(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.listing_delist(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.listing_relist(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.listing_force_delist(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.listing_create(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.listing_edit(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.listing_delist(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.listing_relist(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.listing_force_delist(uuid, uuid) TO service_role;
```

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-004` | `ListingService.countListingsBySeller` | 提供 Account 個人檔案與後台使用者詳情之刊登數量唯讀查詢 |
| `FR-005` | `ListingService`、`ListingPolicy`、四個賣家寫入 RPC | UT-LST-01、02、08、09；驗證本人權限、四種狀態與同列並行鎖定 |
| `FR-006` | `GET /api/books/isbn`、`ExternalBookClient` | UT-LST-03、04；命中帶入欄位，查無／逾時降級可手動完成 |
| `FR-007` | `BookInputSchema`、`BookCategory`、`listing_create` | UT-LST-03、05；必填、選填、正規化、12 分類與文字邊界 |
| `FR-008` | `ListingPolicy`、`ImageUploadService`、`listing_create`／`listing_relist` | UT-LST-06、07、09；建立與重新上架檢查 1～5 張及實拍聲明 |
| `BR-001` | `CreateListingSchema`、`listings.price`、`listing_create` | UT-LST-05、08；價格邊界，每次合法建立僅新增一筆刊登 |
| `BR-010` | `books`／`listings` FK、`books_isbn_uq`、`listing_create` | UT-LST-03、10；資料庫整合驗證同 ISBN 並行只有一筆書目，各刊登均連至該筆書目 |
| `BR-013` | `ListingPolicy`、`POST /api/listings/:id/relist`、`listing_relist` | UT-LST-01、09；跨模組驗證三種取消均轉 `INACTIVE`、舊訂單與快照保留、新訂單沿用防重複鎖定 |
| `FR-021` | `AdminService` 委派 `listListingsForAdmin`、`getListingForAdmin`、`forceDelistForAdmin`、`listing_force_delist` | 由 [Admin §8](../admin/SDS_admin.md#8-單元測試規劃unit-test-plan) `UT-ADM-05`、`INT-ADM-03` 驗證強制下架與權限隔離 |
| `NFR-007` | `POST /api/uploads/images`、`ImageUploadService` | UT-LST-07 驗證拒絕未驗證引用；JPEG／PNG／WebP、5 MB 邊界、偽造格式與損壞檔案由 Shared Infra 測試 |

## 8. 單元測試規劃（Unit Test Plan）

規劃於 `tests/unit/listing/` 使用 Vitest。Policy 及 Zod 測試為純函式，Service 測試注入 Fake Repository、Fake 外部書目及 Fake 共用圖片介面。資料庫的交易及權限需用整合測試驗證。

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| `UT-LST-01` | `listing.policy.spec.ts` | 以資料表遍歷四種狀態的編輯、下架、重新上架 | 只允許 §3.4 的賣家操作，`LOCKED`／`SOLD` 全拒絕 |
| `UT-LST-02` | `listing.service.spec.ts` | 未登入列入路由整合驗證；在 Service 測未驗證建立／重新上架、停用寫入及他人刊登 | 失敗時 Repository 不寫入；他人刊登以 `NOT_FOUND` 回應 |
| `UT-LST-03` | `listing.schema.spec.ts` | 含分隔符 ISBN-10（含末碼 X）、等價 ISBN-13、合法 979、錯校驗碼、空白 | 同一版本正規化成同一值；不合法拒絕；書目空白選填正規化成 `null` |
| `UT-LST-04` | `listing.service.spec.ts` | 外部回傳命中、查無、逾時後回 `null` | 命中僅回四個候選欄位；無結果回指定提示；查詢不呼叫寫入 |
| `UT-LST-05` | `listing.schema.spec.ts` | 價格 0／1／100,000／100,001／小數／數字字串；文字全空白、200／201、2,000／2,001 字；有效和無效分類 | 僅接受合法範圍及 12 項分類，去除前後空白 |
| `UT-LST-06` | `listing.schema.spec.ts` | 0／1／5／6 張照片、重複路徑、聲明缺失或為 `false`、替換照片未聲明 | 只接受 1～5 個互異有效路徑且聲明為 `true`；替換照片必須同送聲明 |
| `UT-LST-07` | `listing.service.spec.ts` | 注入 Fake 圖片服務，查驗成功或回報路徑格式錯誤、他人或錯用途照片、物件不存在、Storage 暫不可用 | 成功時寫入已驗證的 `path`；分別回 `400 VALIDATION_ERROR`、`403 FORBIDDEN`、`422 IMAGE_NOT_FOUND`、`503 EXTERNAL_SERVICE_UNAVAILABLE` 並停止寫入 |
| `UT-LST-08` | `listing.service.spec.ts` | 合法建立；編輯／下架時 RPC 回報刊登已被下單鎖定 | 建立發出一次原子寫入並回傳一筆 `ACTIVE`；前置狀態失效回 `409` |
| `UT-LST-09` | `listing.service.spec.ts` | `INACTIVE` 缺少庫存確認、缺書況、照片失效、沿用仍有效照片 | 無法通過檢核時保留 `INACTIVE`；合法請求更新書況並在相同 ID 重新上架 |
| `UT-LST-10` | `listing.service.spec.ts` | Fake Repository 回傳既有 ISBN 書目、回傳補填版次的書目、回傳無 ISBN 新書目，或回報相同 ISBN 的非空版次衝突 | 回應反映實際關聯的書目。只有原版次空白可補填，不同非空版次回 `409` |

後續整合驗證涵蓋 `books_isbn_uq` 並行去重、無 ISBN 與不同版次各自建檔、照片明細寫入失敗時整筆交易回滾、匿名／他人／本人查詢的 RLS 可見範圍、`anon` 與 `authenticated` 皆無表寫入及寫入 RPC 執行權限，以及編輯或下架與下單競爭的快照一致性。跨模組另驗證人工取消、逾期取消與裁決買家有理的三條路徑及重新上架後的新下單。以上均為測試規劃。

## 9. 設計決策與待人工確認事項

### 9.1 主要設計決策

| 決策 | 理由 | 取捨 |
| :--- | :--- | :--- |
| 建立即上架；重新上架以單次動作重驗並更新 | 對齊 UML UC10／UC11 及 BR-013。直接用四種既有狀態表示實體書的可售與交易進度。 | 重新上架需再次提交完整刊登資料。 |
| 以標準化 ISBN 唯一鍵共用書目，無 ISBN 各自建檔 | 同一本書不同寫法可共用書目，賣家維護自己的刊登。 | 同 ISBN 的原版次空白時可補填。有疑義的不同版次需人工確認。 |
| 先走共用上傳，再於刊登送出與上架時查驗照片引用 | 沿用 NFR-007 與 DD-03 的解碼及 Storage 驗證管線，避免 Listing 直接處理第三方 SDK。 | 上傳成功而表單尚未送出的照片可能先留在 Storage，重試時可沿用。 |
| 一般讀取用 User Client，核心寫入集中於受限 RPC | RLS 保護讀取，原子寫入支援刊登、書目及照片一致性，並以相同列鎖解決訂單競爭。 | 賣家寫入需在 API 與 SQL 分別核對帳號及狀態，實作時需做整合測試。 |

### 9.2 整合決議與實作驗證

- ISBN 補填與衝突處理採 §3.2。實作驗證並發補填由書目列鎖序列化。不同的非空版次由團隊核對，確認舊資料填錯才更正。
- 刪帳保留刊登、照片及 `seller_id`，歷史賣家顯示「已刪除使用者」。停用／刪帳與賣家寫入依帳號再刊登的鎖定順序協調。
- Browse 使用 §6.2 的公開投影。管理員強制下架沿用 §6.3，後續重新上架沿用 §3.4 的檢核。
- 未附掛的上傳照片先保留供表單重試。清理時機屬實作階段事項。

Part A 的工具、原始提示詞及模組設計紀錄見 [Listing AI Usage Log](./listing_ai_usage_log.md)。
