# SDS-MOD-03：瀏覽與搜尋模組（Browse Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-03` |
| 所屬模組 | 瀏覽與搜尋模組（`browse`） |
| 文件版本與狀態 | `v1.0`（2026-12-07，HW5 Part A 細部設計，待團隊審查） |
| 負責組員 | `hsiang051`（[Issue #9](https://github.com/hsiang051/NTUST-SE-Project/issues/9)） |
| 對應程式碼目錄 | `app/pages/index.vue`、`app/pages/books/`、`app/components/browse/`、`server/api/books/`、`server/modules/browse/`、`tests/unit/browse/` |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md) ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [SRS v1.0](../../../../SRS.md) ｜ [UML v1.2](../../../uml/UML_DIAGRAMS.md) |
| Part A 紀錄 | [Browse AI Usage Log](./browse_ai_usage_log.md) |

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

Browse 提供公開唯讀的書籍搜尋、分類與價格篩選，以及書目和在售刊登詳情。訪客、未驗證會員及其他角色取得相同的公開資料；兩支端點分別對應 UML 的 UC06、UC07。站內訊息（`FR-025`）、收藏（`FR-026`）與上架通知（`FR-027`）依 SRS Q-003 排除。ISBN 外部書目查詢與下單分別屬 Listing 和 Order。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 備註 |
| :--- | :--- | :--- |
| `FR-009` | 依書名、作者、ISBN，以不分大小寫的字面包含比對搜尋 | 主責 |
| `FR-010` | 依 12 項分類、選填最低與最高價格篩選，與搜尋條件取交集 | 主責 |
| `FR-011` | 顯示完整書目與其所有 `ACTIVE` 刊登，含賣家暱稱、價格、書況、照片及平均評價 | 主責 |
| `NFR-001` | 手機與電腦均可操作瀏覽、搜尋及篩選 | 與 Shared Infra 協作 |
| `FR-004` | 一般使用者可見的賣家檔案資訊限暱稱與平均評價 | 採用 Account 的公開契約 |

### 1.2 跨模組依賴

| 主責 | Browse 使用的公開契約 |
| :--- | :--- |
| [Listing](../listing/SDS_listing.md)（[PR #16 草稿](https://github.com/hsiang051/NTUST-SE-Project/blob/c6229479c082402997f0ad639a3cee8abecab224/docs/sds/modules/listing/SDS_listing.md)） | 書目欄位、12 類別、`ACTIVE` 刊登與依序排列的實拍照片，以 §6 的唯讀投影提供。 |
| [Account](../account/SDS_account.md) | `public.public_user_profiles` 提供 `id`、`nickname`、`average_rating`。以 `id` 關聯賣家；Browse 回應的賣家欄位限暱稱與平均評價。 |
| [Shared Infra](../shared-infra/SDS_shared_infra.md)（[PR #13 草稿](https://github.com/hsiang051/NTUST-SE-Project/blob/1137fc4ed3fcfdddc1a5a8b615d093a4fccea612/docs/sds/modules/shared-infra/SDS_shared_infra.md)） | `getUserClient(event)`、`toHttpError`、公開 `listing-photos` 儲存桶及前台響應式版型。 |

## 2. 元件設計說明（Component Design Description）

| 元件名稱 | 檔案路徑 | 職責說明 | 依賴介面 |
| :--- | :--- | :--- | :--- |
| 首頁、書籍頁與顯示元件 | `app/pages/index.vue`、`app/pages/books/[id].vue`、`app/components/browse/` | 首頁管理篩選表單與結果；書籍頁顯示書目、一覽刊登及載入、空結果或錯誤狀態。兩頁沿用共用前台版型。 | 兩支 GET API、共用 Zod schema／DTO、`@nuxt/ui` |
| Books API | `server/api/books/index.get.ts`、`server/api/books/[id].get.ts` | 驗證參數；取得請求範圍的 User Client 並組裝 Repository 與 Service；統一轉換 HTTP 錯誤。 | `BrowseSearchQuerySchema`、`BookIdParamSchema`、`getUserClient`、`BrowseService`、`toHttpError` |
| `BrowseService` | `server/modules/browse/browse.service.ts` | 公開應用入口。委派搜尋與詳情查詢，將詳情查無結果轉成 `NOT_FOUND`。 | `BrowseRepository`、共用 `AppError` |
| `BrowseRepository` 與 `SupabaseBrowseRepository` | `server/modules/browse/browse.repository.ts` | Repository 介面供 Service 注入及測試。Supabase 實作組合參數化讀取、分批關聯、欄位投影與公開照片網址。 | User Client、Listing 與 Account 公開讀取契約、`listing-photos` |
| Policy | `shared/schemas/browse.schema.ts`、查詢與投影規則見 §3、§5 | Zod 處理輸入，資料庫投影限制 `ACTIVE`，Repository 明列輸出欄位。獨立 Policy 類別為 `N/A`。 | 共用分類、價格常數 |
| Adapter | User Client 與其 Storage API，由 Repository 使用 | 重用既有 Supabase 持久化介接與公開 URL 產生器。Browse 專屬 Adapter 為 `N/A`。 | User Client 的 `storage.from('listing-photos').getPublicUrl(path)` |

首頁以 URL query 為已套用的搜尋狀態，表單暫存於元件內。套用或清除條件時回到第一頁，上一頁／下一頁保留其他查詢條件。手機版的搜尋欄、分類、價格與套用按鈕可換行或堆疊，結果及刊登卡片由單欄隨空間展開。封面、照片提供替代文字及缺圖佔位，書名、書況等長文字可換行。依 SRS NFR-001 在實際展示手機與電腦檢查操作。

類別圖原始檔見 [browse_class_diagram.mmd](./browse_class_diagram.mmd)。

```mermaid
classDiagram
    direction LR

    class BrowsePage {
        <<Nuxt>>
    }
    class BookDetailPage {
        <<Nuxt>>
    }
    class BooksApi {
        <<Nitro>>
        +search()
        +detail()
    }
    class BrowseSchemas {
        <<Zod>>
        +BrowseSearchQuerySchema
        +BookIdParamSchema
    }
    class BrowseService {
        +searchBooks(query) BrowseSearchDto
        +getBookDetail(bookId) BookDetailDto
    }
    class BrowseRepository {
        <<interface>>
        +searchBooks(query) BrowseSearchDto
        +findBookDetail(bookId) BookDetailDto?
    }
    class SupabaseBrowseRepository
    class SupabaseClientProvider {
        <<Shared Infra>>
        +getUserClient(event) SupabaseClient
    }
    class ListingReadProjection {
        <<Listing>>
        +books
        +browse_active_listings
    }
    class PublicUserProfiles {
        <<Account>>
        +id
        +nickname
        +average_rating
    }
    class ListingPhotoBucket {
        <<Shared Infra>>
        +getPublicUrl(storagePath) string
    }

    BrowsePage ..> BooksApi : search
    BookDetailPage ..> BooksApi : open detail
    BooksApi ..> BrowseSchemas : validate
    BooksApi ..> BrowseService : delegate
    BooksApi ..> SupabaseClientProvider : inject User Client
    BrowseService --> BrowseRepository
    BrowseRepository <|.. SupabaseBrowseRepository
    SupabaseBrowseRepository ..> ListingReadProjection : SELECT
    SupabaseBrowseRepository ..> PublicUserProfiles : SELECT
    SupabaseBrowseRepository ..> ListingPhotoBucket : resolve public URLs
```

## 3. 核心流程與演算法（Workflows and Algorithms）

### 3.1 搜尋與交集篩選（FR-009、FR-010）

1. 首頁送出 `GET /api/books`。Nitro 依 §4.3 驗證並正規化參數。首頁初次載入以無篩選條件取得在售書目。
2. `q` 有值時，對書名、作者及 ISBN 取 OR，採不分大小寫的字面子字串比對。對符合 ISBN 片段形狀的輸入（去除空白與連字號後為 1～13 位數字，或 1～9 位數字加末碼 `X`），ISBN 條件也比對去除分隔符後的值。完整且通過校驗的 ISBN-10 另比對其等價 ISBN-13（加 `978` 並重算校驗碼），對齊 Listing 的儲存格式。書名與作者仍使用修剪後的原詞，部分 ISBN 及未通過校驗的詞仍可做字面比對。空的 ISBN 欄位僅略過該欄比對。
3. 書目需同時符合關鍵字及分類（有提供時），且至少有**同一筆** `ACTIVE` 刊登同時滿足已填的價格下限、上限，兩界皆含端點。只填一側時只套用該側，兩側留空時仍需至少一筆在售刊登。
4. 以書目為查詢根，透過 Listing 投影做存在性條件，等價於 `EXISTS`。例如 PostgREST 空嵌入 `offer:browse_active_listings()` 加 `offer=not.is.null`，將兩價格條件都放在 `offer.price`，確保多筆刊登不會重複列出書目，也不會分別湊成價格條件。分類與價格分別採固定欄位的型別化相等／範圍過濾。
5. 書目以 `title ASC, id ASC` 排序，每頁 24 筆，多取 1 筆判斷 `hasNext`。僅回傳該頁最多 24 筆書目，查無符合結果或頁碼越界時回 `200` 與空陣列。

查詢值與 SQL 結構分離。PostgREST 實作可用 `imatch`（PostgreSQL `~*`）配合固定 `***=` 前綴，將其後的搜尋文字整體視為字面值。組合 OR 過濾時僅使用固定欄位與運算子；每個值以雙引號包裹，值內反斜線與雙引號按 PostgREST 語法跳脫，交由 SDK 進行 URL 編碼。百分號、底線、星號與括號等字元皆維持字面意義。參見 [PostgreSQL 字面模式](https://www.postgresql.org/docs/15/functions-matching.html#POSIX-METASYNTAX)、[PostgREST URL 語法](https://docs.postgrest.org/en/v13/references/api/url_grammar.html)及[資源嵌入](https://docs.postgrest.org/en/v13/references/api/resource_embedding.html)。

### 3.2 書籍詳情與全部在售刊登（FR-011）

1. `GET /api/books/:id` 驗證 UUID，查該書目的公開欄位及其在售刊登存在性。不存在或沒有 `ACTIVE` 刊登時統一回 `404 NOT_FOUND`。
2. 讀取該書目下的 `browse_active_listings`，依 `listing_id ASC` 分批查詢，每批最多 100 筆，續批取嚴格大於前一批最後 ID 的資料，讀到空批才結束，避免資料 API 的單次列數上限截斷結果。詳情使用該書目的全部在售刊登，搜尋頁的分類與價格條件只影響搜尋結果。若開始讀取明細時已全數離開 `ACTIVE`，回同樣的 `404`。
3. 將明細的賣家 ID 去重，按最多 100 筆的 ID 集合向 Account 公開檢視批次取值。以 ID 回配暱稱與平均評價，`null` 在 UI 顯示「尚無評價」。找不到明細所對應的 Account 公開列屬契約異常，與查詢失敗同樣回 `500 INTERNAL_ERROR`。
4. 依照片 `position` 順序將可信 Storage 路徑轉成 `listing-photos` 公開 URL。回應明列可公開欄位，組成 `BookDetailDto`。分批讀取反映各查詢當下的資料，跨批次允許刊登狀態變動；重新開啟頁面再查最新狀態，下單由 Order 依 `FR-012` 重新查驗。

循序圖原始檔見 [browse_search_sequence.mmd](./browse_search_sequence.mmd)。

```mermaid
sequenceDiagram
    actor Reader as 訪客或會員
    participant UI as Nuxt Browse 頁面
    participant API as Nitro Books API
    participant Svc as BrowseService
    participant Repo as BrowseRepository
    participant DB as Supabase User Client 與 RLS

    Reader->>UI: 開啟首頁或送出搜尋及篩選
    UI->>API: GET /api/books
    API->>API: 驗證 BrowseSearchQuerySchema
    alt 輸入不合法
        API-->>UI: 400 VALIDATION_ERROR
    else 輸入合法
        API->>Svc: searchBooks(query)
        Svc->>Repo: searchBooks(query)
        Repo->>DB: 查書目及符合價格條件的 ACTIVE 刊登存在性
        DB-->>Repo: 排序後的一頁及下一頁判斷資料
        Repo-->>Svc: BrowseSearchDto
        Svc-->>API: BrowseSearchDto
        API-->>UI: 200 書目清單或空結果
    end

    opt 選取書目或直接開啟書籍頁
        Reader->>UI: 開啟書籍頁
        UI->>API: GET /api/books/:id
        API->>API: 驗證 BookIdParamSchema
        alt UUID 格式不合法
            API-->>UI: 400 VALIDATION_ERROR
        else UUID 合法
            API->>Svc: getBookDetail(bookId)
            Svc->>Repo: findBookDetail(bookId)
            Repo->>DB: 查書目及其 ACTIVE 刊登存在性
            alt 書目不存在或無 ACTIVE 刊登
                DB-->>Repo: 無公開書目
                Repo-->>Svc: null
                Svc-->>API: NOT_FOUND
                API-->>UI: 404 NOT_FOUND
            else 書目可見
                DB-->>Repo: 書目公開欄位
                loop 依刊登 ID 分批讀取，直到沒有下一批
                    Repo->>DB: 查 ACTIVE 刊登與其依序排列的照片路徑
                    DB-->>Repo: 一批公開刊登及照片路徑
                end
                alt 刊登已全數離開 ACTIVE
                    Repo-->>Svc: null
                    Svc-->>API: NOT_FOUND
                    API-->>UI: 404 NOT_FOUND
                else 仍有可顯示刊登
                    loop 依不重複的賣家 ID 分批
                        Repo->>DB: 讀取 Account 公開暱稱與平均評價
                        DB-->>Repo: 公開賣家資料
                    end
                    Repo->>Repo: 產生公開照片 URL 並投影 DTO
                    Repo-->>Svc: BookDetailDto
                    Svc-->>API: BookDetailDto
                    API-->>UI: 200 書目與在售刊登
                end
            end
        end
    end

    Note over API,DB: 任何查詢失敗皆由 API 轉為 500 INTERNAL_ERROR
```

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints（`server/api/books/`）

| Method | Path | 權限守衛 | Input Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| GET | `/api/books` | Public | `BrowseSearchQuerySchema` | `200 BrowseSearchDto`、`400`、`500` | FR-009、FR-010 |
| GET | `/api/books/:id` | Public | `BookIdParamSchema` | `200 BookDetailDto`、`400`、`404`、`500` | FR-011 |

兩端點以 `Cache-Control: no-store` 提供動態資料。`/api/books/isbn` 保留為 Listing 的靜態路由，依其 `requireVerifiedUser` 契約辦理。實作檢查該固定路由優先於 Browse 的動態 `:id`。

### 4.2 公開 Service 介面與回傳契約

```ts
// BrowseService 的公開方法
interface BrowseService {
  searchBooks(query: BrowseSearchQuery): Promise<BrowseSearchDto>
  getBookDetail(bookId: string): Promise<BookDetailDto>
}

// shared/types/browse.ts
interface BrowseSearchQuery {
  q?: string
  category?: BookCategory
  minPrice?: number
  maxPrice?: number
  page: number
}

interface BookCardDto {
  id: string
  title: string
  author: string
  category: BookCategory
  coverUrl: string | null
}

interface BrowseSearchDto {
  books: BookCardDto[]
  page: number
  hasNext: boolean
}

interface ActiveListingDto {
  id: string
  price: number
  conditionDescription: string
  photoUrls: string[]
  seller: Pick<PublicUserProfileDto, 'nickname' | 'averageRating'>
}

interface BookDetailDto {
  book: BookCardDto & {
    isbn: string | null
    publisher: string | null
    edition: string | null
  }
  listings: ActiveListingDto[]
}
```

`BookCategory` 採共用分類型別。`PublicUserProfileDto` 採 Account 型別，平均評價為 `number | null`，有值時沿用其 1.0～5.0、至小數一位的規則。刊登價格為新臺幣整數。缺少封面、ISBN、出版社或版次以 `null` 呈現。詳細刊登 DTO 的 `id` 為刊登本身的 UUID。

### 4.3 Zod Schema 欄位規則

| Schema／欄位 | 驗證及正規化 |
| :--- | :--- |
| `BrowseSearchQuerySchema` | 選填條件僅接受單一字串，拒絕重複鍵形成的陣列與未知查詢鍵。僅 `q`、`category`、`minPrice`、`maxPrice` 的空字串或全空白字串視為未提供。 |
| `q` | 修剪前後空白，修剪後最多 200 字，拒絕 NUL 字元。採 §3.1 的字面包含比對。 |
| `category` | 必須為下表其中一個共用分類值。 |
| `minPrice`、`maxPrice` | 修剪後接受十進位數字字串，轉為新臺幣整數 1～100,000，拒絕負數、小數、加號、科學記號及非數字。均有值時以 Zod 跨欄位檢核 `minPrice <= maxPrice`。 |
| `page` | 省略時預設 1。提供時須為十進位正整數字串，最大 89,478,485，確保以 24 筆計算的查詢範圍（含預讀一筆）不超過 32 位有號整數。 |
| `BookIdParamSchema.id` | 必填 UUID。 |

| `BookCategory` | 顯示名稱 | `BookCategory` | 顯示名稱 |
| :--- | :--- | :--- | :--- |
| `LITERATURE` | 文學小說 | `BUSINESS` | 商業理財 |
| `SCIENCE` | 自然科普 | `HUMANITIES` | 人文社科 |
| `ART_DESIGN` | 藝術設計 | `COMPUTER_IT` | 電腦資訊 |
| `LANGUAGE` | 語言學習 | `EXAM` | 考試用書 |
| `COMIC_LIGHT_NOVEL` | 漫畫輕小說 | `LIFESTYLE` | 生活風格 |
| `CHILDREN` | 童書 | `OTHER` | 其他 |

### 4.4 錯誤碼

沿用 Shared Infra PR #13 的 `toHttpError`，格式為 `{ error: { code, message, details?, requestId } }`。驗證錯誤的 `details` 僅列使用者可修正的欄位及原因。

| 錯誤碼 | HTTP | 對外訊息 | 觸發情境 |
| :--- | :---: | :--- | :--- |
| `VALIDATION_ERROR` | 400 | 請確認搜尋條件或書籍網址 | 查詢字串、價格區間或路徑 UUID 不合法。 |
| `NOT_FOUND` | 404 | 找不到可瀏覽的書籍 | UUID 合法但無對應書目或可見的在售刊登。 |
| `INTERNAL_ERROR` | 500 | 暫時無法載入書籍資料，請稍後再試 | 讀取失敗或跨模組資料契約異常。 |

## 5. 安全與存取控制設計（Component & Interface Secure Design）

| 邊界 | 設計 |
| :--- | :--- |
| Nitro 權限 | 公開 GET 支援匿名與有 Session 請求；權限守衛 `requireAuth`、`requireVerifiedUser`、`requireAdmin` 於此為 `N/A`。 |
| 雙 Client 分層 | 採 `getUserClient(event)` 封裝的 `serverSupabaseClient(event)`，以 `anon` 或請求 JWT 在 PostgreSQL RLS 下讀取。Service Role Client 與特權 RPC 於 Browse 為 `N/A`。 |
| 狀態隔離 | Listing RLS 也允許賣家讀取自己的非在售刊登。Browse 的查詢一律經帶固定 `ACTIVE` 條件的 Listing 投影，以統一各角色的公開可見性。 |
| 資料最小化 | SELECT 欄位與 DTO 採白名單。賣家子物件只回暱稱及平均評價。賣家 UUID 僅用於關聯，Email、註冊時間、角色、驗證狀態、帳號狀態和收件個資均排除於 Browse 查詢及回應。 |
| 搜尋、畫面與錯誤 | 依 §3.1 驗證並跳脫 PostgREST 值；PostgREST 依固定運算子繫結 SQL 值。以 Vue 純文字插值呈現書目、暱稱及書況。封面僅顯示 Listing 驗證的 HTTP(S) URL，由瀏覽器讀取。錯誤回應省略 SQL、堆疊和憑證。 |
| 照片公開性 | 照片網址限可信的 `listing-photos` 路徑，不接受請求指定 bucket 或物件路徑。依核准的 Shared Infra／Listing 草稿契約，公開 URL 可含作為路徑片段的賣家 UUID；下架後 Browse 停止回傳該刊登與照片網址，先前已取得的公開網址仍能讀取保留照片。 |
| 非適用規範 | IEC 81001-5-1、ISO 14971 的醫療器材資安與風險條款為 `N/A`。 |

## 6. 資料模型與持久化設計（Data Schema & Persistence）

### 6.1 PostgreSQL 讀取契約與欄位約束

| 來源及主責 | 使用欄位與約束 |
| :--- | :--- |
| `public.books`（Listing） | 核准讀取 `id uuid`、`title`、`author`、`category book_category` 與可空的 `isbn`、`publisher`、`edition`、`cover_url`。必填性、字數與 ISBN 唯一規則由 Listing 管理。 |
| `public.browse_active_listings`（Listing，擬定名稱） | 以現有 `listings` 的 `id`、`book_id`、`seller_id`（在售時必填 UUID）、`price`、`condition_description` 及 `listing_photos` 的 `storage_path`、`position` 投影。只含 `ACTIVE`，每筆刊登一列，照片依 1～5 的順序組成陣列。 |
| `public.public_user_profiles`（Account） | `id uuid`、`nickname text NOT NULL`、可空的 `average_rating numeric(2,1)`。只經此公開檢視關聯，沿用 Account 的 SELECT 授權及公開欄位。 |

下例定義 Listing 要提供的公開投影；實作時由表擁有者建立並驗證授權。照片路徑取自關聯明細，書目關聯保留原 `book_id` 欄位供 PostgREST 推導既有外鍵。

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

### 6.2 RLS 與索引

- `books`、`listings` 及 `listing_photos` 沿用 Listing §6.2 的 RLS。Listing 投影以查詢者權限執行，所需底層 SELECT 授權及 RLS 由 Listing 明確提供，投影另外固定限制 `ACTIVE`。搜尋、詳情都對 Listing 投影檢查存在性。Account 的公開檢視依其既有設計公開有限欄位，基礎 `public.users` 的本人／管理員讀取規則仍由 Account 保護。參見 [Supabase View 權限](https://supabase.com/docs/guides/database/views)。
- 採用 Listing 已提案的 `listings (book_id, price) WHERE status = 'ACTIVE'` 部分索引、`listing_photos (listing_id, position)` 主鍵索引，以及書目與帳號的既有 UUID 主鍵。ISBN 唯一索引維護書目識別，可供完整 ISBN 等值查詢使用。
- 以展示用資料及 `EXPLAIN` 驗證查詢後再評估新增索引。若字面包含搜尋是瓶頸，由 Listing 評估各搜尋欄位的 `pg_trgm` 索引，並驗證短關鍵字；一般 B-tree 不能取代包含比對。分類與分批詳情索引也依實測決定。參見 [PostgreSQL pg_trgm](https://www.postgresql.org/docs/16/pgtrgm.html)。

### 6.3 核心寫入與特權 RPC

`N/A`。Browse 不建立自有資料表，不定義寫入或特權 RPC，所以本模組沒有對應的 `REVOKE EXECUTE` 語句。Listing、Account、Shared Infra 既有的寫入與特權函式依原模組規範授權。

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面 | 驗證方式／備註 |
| :--- | :--- | :--- |
| `FR-009` | `BrowseSearchQuerySchema`、`GET /api/books`、`BrowseRepository.searchBooks` | UT-BRW-01、03；INT-BRW-01 驗證三個欄位及字面比對。 |
| `FR-010` | 首頁篩選表單、`GET /api/books`、Listing 公開投影 | UT-BRW-01、02、04；INT-BRW-01 驗證分類、同一刊登價格交集及分頁。 |
| `FR-011` | 書籍頁、`GET /api/books/:id`、Listing 與 Account 公開投影、照片桶 | UT-BRW-05～10；INT-BRW-02～04 驗證公開角色一致、多批結果及狀態變動。 |
| `NFR-001` | 首頁、書籍頁、Browse 顯示元件及共用前台版型 | UI-BRW-01 於展示手機與電腦操作。 |
| `FR-004`（協作） | Account `public_user_profiles`、`ActiveListingDto.seller` | UT-BRW-07、08；INT-BRW-02 驗證公開投影與欄位最小化。 |

## 8. 單元測試規劃（Unit Test Plan）

以下 Vitest 案例供後續實作。Schema 測試用固定資料，Service 注入 Fake Repository，Repository 測試用假的 User Client 驗證查詢及欄位對應。

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| UT-BRW-01 | `browse.schema.spec.ts` | 空白參數、12 項合法分類、未知分類、重複鍵、未知鍵及過長關鍵字 | 空白選填值省略，12 項合法值通過，其餘不合法輸入拒絕。 |
| UT-BRW-02 | `browse.schema.spec.ts` | 僅填上限／下限、兩界相等、價格 1／100,000、倒置區間、0／100,001、小數及科學記號 | 接受合法價格與相等區間，拒絕超限、倒置及不合法格式。 |
| UT-BRW-03 | `browse.repository.spec.ts` | 混合大小寫關鍵字、ISBN 片段、連字 ISBN、完整 ISBN-10（含末碼 X）、符號與引號 | 固定書名／作者／ISBN OR 條件，原詞保留字面意義，按規則增加 ISBN 候選。 |
| UT-BRW-04 | `browse.repository.spec.ts` | 兩價格界線、相同書名、24／25 筆及超出最後一頁 | 同一投影別名套用兩界；書目以標題與 ID 排序；回應裁切至 24 筆並正確設定 `hasNext`。 |
| UT-BRW-05 | `browse.schema.spec.ts` | 有效及無效的 UUID；缺省、零、負值及超出上限的頁碼 | UUID 與合法頁碼通過，缺省頁碼為 1，其他遭拒。 |
| UT-BRW-06 | `browse.service.spec.ts` | 搜尋無結果；詳情不存在或在售刊登消失 | 搜尋回空清單；詳情查無資料轉 `NOT_FOUND`。 |
| UT-BRW-07 | `browse.repository.spec.ts` | 多筆刊登共用賣家，包含 `average_rating = null`、小數評價與額外私有欄位 | ID 去重後查詢；評價保持 `null` 或數字；賣家子物件僅含暱稱與評價。 |
| UT-BRW-08 | `browse.repository.spec.ts` | 賣家關聯查無 Account 公開列，或任一資料來源回讀取錯誤 | 回傳可由錯誤映射轉為 `INTERNAL_ERROR` 的錯誤，無部分詳情。 |
| UT-BRW-09 | `browse.repository.spec.ts` | 資料 API 分批回傳，最後一批前收到少於要求筆數的資料；每筆有依序的照片路徑 | 依嚴格遞增刊登 ID 續查至空批，資料完整；按路徑順序產出公開 URL。 |
| UT-BRW-10 | `browse.service.spec.ts` | 詳情包含選填書目欄位為空的書、合法刊登與照片 | 透過公開介面保留 `null` 與全部在售明細。 |

| 驗證編號 | 層級 | 驗證情境 |
| :--- | :--- | :--- |
| INT-BRW-01 | Nitro／PostgREST | 以資料驗證三欄不分大小寫包含、符號字面比對、分類 AND、價格含邊界。安排一本書的兩筆在售刊登各只滿足一側價格界線，確認整本被排除。再驗證同書多筆命中只佔一個結果、分頁順序及 `/api/books/isbn` 路由分流。 |
| INT-BRW-02 | RLS／API | 比較訪客、未驗證會員、刊登賣家、其他會員及管理員的公開回應。混合 `ACTIVE`、`LOCKED`、`SOLD`、`INACTIVE`，確認皆只見 `ACTIVE`，且回應及公開帳號檢視均未暴露非公開欄位。 |
| INT-BRW-03 | RLS／API | 在售清單跨多批，書籍頁顯示全部在售刊登、正確的圖片順序及評價。賣家下架最後一筆後，重新搜尋不見該書，在書目 UUID 上取得統一 `404`；保留照片的原網址仍可讀。 |
| INT-BRW-04 | 跨模組 | 停用賣家後重新搜尋與讀取詳情，該賣家原 `ACTIVE` 刊登已退出可見範圍；同書目其他賣家的 `ACTIVE` 刊登仍顯示。確認解除停用後由 Listing 的手動重新上架流程恢復。 |
| UI-BRW-01 | 人工展示 | 於實際使用的手機與電腦操作搜尋、分類及單側／雙側價格篩選，檢查分頁、空結果、詳情、缺圖與無評價狀態，欄位、按鈕及內容無妨礙操作的錯位或遮擋。 |

## 9. 設計決議與實作前確認

| 項目 | 決議及需團隊確認的細節 |
| :--- | :--- |
| Listing 公開唯讀投影 | 使用者核准以公開唯讀投影提供在售資料，沒有在售刊登時詳情回 `404`。請 Listing 確認 §6 投影的實際名稱、PostgREST 書目關聯、欄位授權及計畫索引。 |
| Shared Infra 與 Listing 照片 | 使用者接受照片 URL 內含賣家 UUID 的路徑形式，以及下架後原公開 URL 仍能讀取。實作前覆核 PR #13 與 PR #16 最終合併版本的 bucket、URL 格式及錯誤封裝。 |
| Account／Listing／Admin 停用 | 使用者決議停用帳號時一併下架其在售刊登。Browse 只查 `ACTIVE`；由停用流程將該賣家的 `ACTIVE` 轉為 `INACTIVE`，保留 `LOCKED`、`SOLD` 及既有交易。依現行 Listing 行為，解除停用後沿用手動重上架。請主責模組確認停用與下架的原子邊界、鎖順序、與下單或上架併發的處理，以及 Admin 的稽核責任。 |
| Account／Listing 刪帳與公開檔案 | 已合併的 Account 刪帳規格先下架 `ACTIVE` 再去識別化帳號，保留 `public.users` 歷史列；Listing PR 的歷史 `seller_id` 清空契約仍待兩側收斂。Browse 依賴在售刊登總有可關聯的 Account 公開列，並沿用 Account 的 `average_rating` 型別。 |
