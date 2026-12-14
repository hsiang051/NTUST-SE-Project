# SDS-MOD-01：帳號與驗證模組（Account Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-01` |
| 文件版本 | `v1.1` |
| 所屬模組 | 帳號與驗證模組（`account`） |
| 制定日期 | 2026-12-10 |
| 文件狀態 | **實作前設計基線候選（v1.1，依 #34 最終整合檢查更新）** |
| 負責組員 | `Achang0611` |
| 對應程式碼目錄 | `app/pages/auth/`, `app/pages/profile/`, `app/components/account/`, `server/api/auth/`, `server/api/users/`, `server/modules/account/`, `shared/schemas/account.schema.ts`, `tests/unit/account/` |
| 同資料夾圖檔清單 | [account_class_diagram.mmd](./account_class_diagram.mmd)、[account_verification_sequence.mmd](./account_verification_sequence.mmd)、[account_deletion_sequence.mmd](./account_deletion_sequence.mmd) |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md)（v0.1.1） ｜ [設計決策](../../architecture/03_design_decisions.md)（`DD-04`） ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [Shared Infra SDS](../shared-infra/SDS_shared_infra.md) ｜ [SRS.md](../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

---

## 1. 模組範疇與負責需求（Scope & Allocated SRS Requirements）

本模組負責平台會員帳號全生命週期管理：帳號註冊、Email＋密碼登入與登出、混合式註冊 Email 驗證與重寄、公開／私人個人檔案檢視、暱稱與密碼修改，以及無未結交易與爭議前提下之安全刪帳（刪除登入憑證與個資、保留既有交易與評價並將評價署名改為「已刪除使用者」）。

> **明確不包含範圍（依 SRS v1.0 決議）**：
> - 不提供註冊後修改 Email 功能及其衍生重新驗證流程（Q-010）。
> - 不提供依訂單結束時間定期自動刪除個資或去識別化功能（Q-017）。
> - 不提供 OAuth／第三方社群登入（僅 Email + 密碼）。

### 1.1 分配之 SRS 需求清單

| 需求編號 | 需求摘要 | 責任歸屬 |
| :--- | :--- | :--- |
| **`FR-001`** | 帳號註冊：必填 Email（唯一）、密碼（最少 8 字元，須含英文字母與數字）及暱稱 | 主責 |
| **`FR-002`** | 以 Email 與密碼登入；錯誤時統一顯示「Email 或密碼不正確」 | 主責 |
| **`FR-003`** | 註冊 Email 驗證：註冊後寄送驗證連結，點擊完成驗證；未驗證帳號可登入與瀏覽，不可建立刊登與下單 | 主責（寄信委派 `shared-infra`） |
| **`FR-004`** | 個人檔案：顯示暱稱、平均評價、註冊時間、刊登數量；僅可編輯暱稱與密碼，Email 註冊後不可修改；暱稱與平均評價公開，其餘限本人與管理員可見；同一帳號可兼任買賣家 | 主責 |
| **`FR-024`** | 申請刪除帳號：有未結束訂單或爭議時須先處理完才能刪帳；符合條件後刪除登入憑證與個人檔案，既有評價保留並改署名「已刪除使用者」，不連帶刪除既有交易 | 主責（透過原子 RPC 檢核 `order`、`after-sales`、`listing`） |
| **`NFR-004`** | 密碼須以 bcrypt（cost factor ≥ 10）雜湊保存 | 採用 Supabase Auth（GoTrue 預設 cost = 10） |
| **`NFR-005`** | 系統角色識別（`SystemRole`: `MEMBER` / `ADMIN`）與個人檔案欄位存取控制 | 與 `shared-infra` 協作 |
| **`NFR-008`** | 帳號個資最小化（僅收集 Email、暱稱與密碼，不收身分證字號、生日） | 主責 |

### 1.2 資料表擁有權與跨模組互動

- **本模組擁有之資料庫資產**：`public.users`、`public.email_verification_tokens`、`auth.users` `BEFORE UPDATE` Trigger（封鎖 Email 變更）、`public.register_user_with_verification_token` RPC（`0012_account_registration.sql`）、`public.consume_email_verification_token` RPC、`public.rotate_email_verification_token` RPC、`public.delete_user_account_data` RPC。
- **跨模組介面**：
  - 依賴 `shared-infra`：`EmailGateway`（寄送驗證信）、`DeadlineClock`（初次核發 Token 的 24h 效期）、`SupabaseClientProvider`（雙 Client 分流）、`ServerGuards`、`AppError`。
  - 對 Admin 公開 `setUserActiveStatus(operatorId, targetUserId, isActive)`、`grantAdmin(actor, id)`、`listUsersForAdmin(actor, page)` 和 `getUserForAdmin(actor, id)`。回應型別沿用 [Admin §4.2、§4.4](../admin/SDS_admin.md)，交易見 §6.4。
  - 刊登數透過 Listing 的 `countListingsBySeller(actor, sellerId)` 讀取。刪帳與停用透過本模組的原子 RPC 協調 Listing、Order 與 After-Sales 的資料表。

---

## 2. 元件設計說明（Component Design Description）

### 2.1 內部元件職責與依賴表

| 元件／介面名稱 | 檔案路徑 | 職責說明 | 依賴介面／SOUP |
| :--- | :--- | :--- | :--- |
| **`AccountService`** | `server/modules/account/account.service.ts` | 本模組唯一對外公開入口；編排註冊補償回滾、登入、驗證 Token 核發／重寄／消費、個人檔案讀寫、修改密碼、安全刪帳與帳號停用／恢復 | `AccountPolicy`, `AccountRepository`, `ListingService`, `AuthAdminAdapter`, `EmailGateway`, `DeadlineClock` |
| **`AccountPolicy`** | `server/modules/account/account.policy.ts` | 零外部依賴純函式：Email 正規化、密碼強度驗證、暱稱修剪驗證、公開／私人檔案 DTO 投影（刪帳前置檢核由 `delete_user_account_data` RPC 原子執行） | 僅 `shared/types`, `shared/constants` |
| **`AccountRepository` / `SupabaseAccountRepository`** | `server/modules/account/account.repository.ts` | 封裝 `public.users`、`public.email_verification_tokens` 查詢與 `service_role` 原子 RPC（驗證 Token 消耗與重寄換發、刪帳去識別化、後台帳號管理）；一般讀取走 `User Client` + RLS | `SupabaseClientProvider` |
| **`AuthAdminAdapter` / `SupabaseAuthAdminAdapter`** | `server/modules/account/auth-admin.adapter.ts` | 以 DIP 封裝 Supabase Auth（GoTrue）操作：`createUser(email_confirm: true)`、`deleteUser`、`signInWithPassword`、`signOut`、`verifyCurrentPassword`、`updateUserById`（僅改密碼） | `SupabaseClientProvider` |

### 2.2 模組類別與介面結構圖

原始圖檔（Diagrams as Code）：[account_class_diagram.mmd](./account_class_diagram.mmd)

```mermaid
classDiagram
    direction TB

    class AccountService {
        -AccountPolicy policy
        -AccountRepository repo
        -ListingService listingService
        -AuthAdminAdapter authAdapter
        -EmailGateway emailGateway
        -DeadlineClock clock
        +register(input) UserProfileDto
        +login(event, input) UserProfileDto
        +logout(event) void
        +verifyEmail(rawToken) void
        +resendVerification(actor) void
        +getMyProfile(event, actor) UserProfileDto
        +getPublicProfile(event, userId) PublicUserProfileDto
        +updateNickname(actor, input) UserProfileDto
        +changePassword(actor, input) void
        +requestAccountDeletion(event, actor, input) void
        +setUserActiveStatus(operatorId, targetUserId, isActive) UserProfileDto
        +listUsersForAdmin(actor, page) Page~AdminUserSummary~
        +getUserForAdmin(actor, id) AdminUserDetail
        +grantAdmin(actor, id) void
    }

    class ListingService {
        <<interface>>
        +countListingsBySeller(actor, sellerId) Integer
    }

    class AccountPolicy {
        +normalizeEmail(rawEmail) String
        +validatePasswordStrength(password) Boolean
        +validateNickname(rawNickname) String
        +toPublicProfileDto(userRow) PublicUserProfileDto
        +toPrivateProfileDto(userRow, listingCount) UserProfileDto
    }

    class AccountRepository {
        <<interface>>
        +createUserWithToken(params) UserRow
        +findById(event, userId) UserRow
        +findPublicById(event, userId) PublicUserRow
        +rotateVerificationTokenRpc(userId, tokenHash) VerificationMailTarget
        +consumeVerificationTokenRpc(tokenHash) UUID
        +updateNickname(userId, nickname) UserRow
        +setUserActiveStatusRpc(operatorId, targetUserId, isActive) UserRow
        +grantAdminRpc(operatorId, targetUserId) void
        +deleteAccountDataRpc(userId) void
    }

    class SupabaseAccountRepository {
        -SupabaseClientProvider clientProvider
        +createUserWithToken(params) UserRow
        +findById(event, userId) UserRow
        +findPublicById(event, userId) PublicUserRow
        +rotateVerificationTokenRpc(userId, tokenHash) VerificationMailTarget
        +consumeVerificationTokenRpc(tokenHash) UUID
        +updateNickname(userId, nickname) UserRow
        +setUserActiveStatusRpc(operatorId, targetUserId, isActive) UserRow
        +grantAdminRpc(operatorId, targetUserId) void
        +deleteAccountDataRpc(userId) void
    }

    class AuthAdminAdapter {
        <<interface>>
        +createAuthUser(email, password) UUID
        +deleteAuthUser(userId) void
        +signInWithPassword(event, email, password) UUID
        +signOut(event) void
        +verifyCurrentPassword(email, password) Boolean
        +updatePassword(userId, newPassword) void
    }

    class SupabaseAuthAdminAdapter {
        -SupabaseClientProvider clientProvider
        +createAuthUser(email, password) UUID
        +deleteAuthUser(userId) void
        +signInWithPassword(event, email, password) UUID
        +signOut(event) void
        +verifyCurrentPassword(email, password) Boolean
        +updatePassword(userId, newPassword) void
    }

    class EmailGateway {
        <<interface>>
        +sendVerificationEmail(payload) void
    }

    class DeadlineClock {
        <<interface>>
        +nowUtc() Date
        +addHours(base, hours) Date
        +isBeforeDeadline(now, deadline) Boolean
        +formatTaipei(utcDate) String
    }

    class SupabaseClientProvider {
        <<interface>>
        +getUserClient(event) SupabaseClient
        +getServiceRoleClient() SupabaseClient
    }

    class UserProfileDto {
        +UUID id
        +String email
        +String nickname
        +SystemRole role
        +Boolean isEmailVerified
        +Float? averageRating
        +Integer listingCount
        +String registeredAt
    }

    class PublicUserProfileDto {
        +UUID id
        +String nickname
        +Float? averageRating
    }

    AccountRepository <|.. SupabaseAccountRepository
    AuthAdminAdapter <|.. SupabaseAuthAdminAdapter

    AccountService --> AccountPolicy
    AccountService --> AccountRepository
    AccountService --> ListingService : 取得賣家刊登數
    AccountService --> AuthAdminAdapter
    AccountService --> EmailGateway
    AccountService --> DeadlineClock
    AccountService ..> UserProfileDto : returns
    AccountService ..> PublicUserProfileDto : returns

    SupabaseAccountRepository --> SupabaseClientProvider
    SupabaseAuthAdminAdapter --> SupabaseClientProvider
```

---

## 3. 核心流程與演算法（Workflows and Algorithms）

### 3.1 註冊帳號、補償回滾與混合式 Email 驗證流程（`FR-001`, `FR-003`）

原始圖檔（Diagrams as Code）：[account_verification_sequence.mmd](./account_verification_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor User as 使用者瀏覽器 (Nuxt App)
    participant API as Nitro API (/api/auth/*)
    participant Svc as AccountService
    participant Auth as AuthAdminAdapter (GoTrue)
    participant Repo as AccountRepository (PostgreSQL)
    participant Mail as EmailGateway (Resend / SMTP)

    Note over User,Mail: 【階段一：註冊帳號與發放驗證信（FR-001, FR-003）】
    User->>API: POST /api/auth/register (email, password, nickname)
    API->>Svc: register(input)
    Svc->>Svc: 正規化 Email、驗證密碼強度與暱稱
    Svc->>Auth: createAuthUser(email, password, email_confirm=true)
    alt Email 已被註冊
        Auth-->>API: 409 CONFLICT (此 Email 已被註冊)
        API-->>User: 409 CONFLICT
    else 建立 GoTrue 帳號成功（bcrypt cost=10）
        Auth-->>Svc: authUserId
        Svc->>Svc: 產生 32-byte 隨機 rawToken 並計算 SHA-256 tokenHash
        Svc->>Repo: createUserWithToken(authUserId, email, nickname, tokenHash, now+24h)
        alt 資料庫寫入失敗（補償回滾）
            Repo-->>Svc: DB Error
            Svc->>Auth: deleteAuthUser(authUserId)（補償清除孤兒認證帳號）
            Svc-->>API: 500 INTERNAL_ERROR
            API-->>User: 500 INTERNAL_ERROR
        else 寫入 public.users (is_email_verified=false) 與 Token 成功
            Repo-->>Svc: UserRow
            Svc->>Mail: sendVerificationEmail({ toEmail, nickname, verificationUrl, expiresAtIso })
            Mail-->>Svc: 寄送完成（失敗僅記 Log，使用者可稍後重寄）
            Svc-->>API: UserProfileDto (isEmailVerified=false)
            API-->>User: 201 Created
        end
    end

    Note over User,Mail: 【階段二：未驗證可登入瀏覽，點擊驗證連結後解鎖刊登／下單（FR-002, FR-003）】
    User->>API: POST /api/auth/login (email, password)
    API-->>User: 200 OK (isEmailVerified=false，可瀏覽但禁刊登／下單)
    User->>User: 點擊驗證信連結開啟 /auth/verify?token=rawToken
    User->>API: POST /api/auth/verify-email (token=rawToken)
    API->>Svc: verifyEmail(rawToken)
    Svc->>Svc: 計算 tokenHash = sha256(rawToken)
    Svc->>Repo: consumeVerificationTokenRpc(tokenHash)
    alt Token 無效、已使用或逾 24h
        Repo-->>API: 409 CONFLICT (驗證連結無效或已過期)
        API-->>User: 409 CONFLICT
    else 驗證通過（原子更新 used_at 與 is_email_verified=true）
        Repo-->>Svc: userId
        Svc-->>API: verified=true
        API-->>User: 200 OK (解鎖建立刊登與下單權限)
    end

    Note over User,Mail: 【階段三：重寄驗證信（FR-003）】
    User->>API: POST /api/auth/verification/resend
    API->>Svc: resendVerification(actor)
    Svc->>Svc: 產生 rawToken 並計算 SHA-256 tokenHash
    Svc->>Repo: rotateVerificationTokenRpc(actor.userId, tokenHash)
    Repo->>Repo: 鎖帳號後重驗有效性、驗證旗標與 60 秒冷卻
    alt 帳號無效、已驗證或冷卻中
        Repo-->>Svc: 403 或 409
        Svc-->>API: AppError
        API-->>User: 403 或 409
    else 作廢舊 Token 並以鎖後時間核發新 Token
        Repo-->>Svc: 提交成功，VerificationMailTarget
        Svc->>Mail: sendVerificationEmail(新連結、RPC 回傳效期)
        alt 寄送成功
            Svc-->>API: sent=true
            API-->>User: 200 OK
        else 寄送失敗
            Svc-->>API: EXTERNAL_SERVICE_UNAVAILABLE
            API-->>User: 503，依原 60 秒冷卻重試
        end
    end
```

#### 驗證 Token 核發與重寄演算法
1. **高熵 Token 與單向雜湊**：以 `crypto.randomBytes(32).toString('hex')` 產生 64 字元十六進位 `rawToken`，寫入資料庫前以 `SHA-256` 雜湊為 `tokenHash`，確保資料庫外洩時無法偽造驗證連結；註冊時有效期限設為 `clock.addHours(now, 24)`；重寄效期由交易決定。
2. **防預載消費**：驗證信連結指向前端頁面 `/auth/verify?token=<rawToken>`，由頁面掛載後發送 `POST /api/auth/verify-email`，避免企業郵件掃描器對 `GET` 連結預載時提前消耗單次 Token。
3. **重寄驗證信冷卻（`POST /api/auth/verification/resend`）**：
   - Service 以伺服器驗證的 `actor.userId` 與新雜湊呼叫 `rotateVerificationTokenRpc`。RPC 先鎖帳號，在鎖內重驗未刪除、有效且尚未驗證，並以鎖後的 `clock_timestamp()` 和最近一次 Token 核發時間判斷 60 秒冷卻。滿 60 秒即可換發。
   - 用同一核發時間作廢所有未使用舊 Token，寫入新雜湊與 24 小時效期。Repository 將 RPC 回傳的收信地址、暱稱及新效期映射為 `VerificationMailTarget`。Service 等交易提交成功後才呼叫 `EmailGateway.sendVerificationEmail()`。
   - 換發遭拒時不寄信。寄信失敗回 `503 EXTERNAL_SERVICE_UNAVAILABLE`，已提交的 Token 保留，依同一冷卻規則再重寄。

---

### 3.2 登入認證、防枚舉與停用帳號攔截（`FR-002`, `FR-003`, `FR-020`）

1. 前端送出 `POST /api/auth/login`，經 `LoginSchema` 正規化 Email（trim + 小寫）。
2. 呼叫 `AuthAdminAdapter.signInWithPassword(event, email, password)`（透過 `serverSupabaseClient` 建立供本次查詢使用的 Session，暫存 SSR Session Cookie）；凡帳號不存在、已刪帳或密碼錯誤，一律拋出 `401 UNAUTHORIZED`（「Email 或密碼不正確」），不透露該 Email 是否存在。
3. 驗證通過後讀取 `public.users`：
   - 帳號列不存在或已標記刪除時，清除 Session 並回傳步驟 2 的統一 `401 UNAUTHORIZED`，避免透露帳號歷史。尚未刪除但 `is_active === false` 時，呼叫 `signOut(event)` 清除 Session 並回傳 `403 ACCOUNT_SUSPENDED`。
   - 若 `is_email_verified === false`，**允許登入成功**（`200 OK`），回傳 `UserProfileDto`（`isEmailVerified: false`），前端可正常瀏覽並在頁首提示完成 Email 驗證。
4. 完成帳號檢查與刊登數查詢、組成 `UserProfileDto` 後，才把暫存的所有 Session Cookie 分片寫入 HTTP Response。登入失敗時捨棄暫存的 Cookie。若已取得 Session，沿用 `signOut(event)` 撤銷；刊登數查詢失敗回傳 `500 INTERNAL_ERROR`。

---

### 3.3 個人檔案查詢、編輯暱稱與修改密碼（`FR-004`, `NFR-004`）

1. **公開檔案（`GET /api/users/:id/public`）**：透過 `User Client` 查詢指定使用者，經 `AccountPolicy.toPublicProfileDto()` 嚴格投影僅輸出 `{ id, nickname, averageRating }`；即使該帳號已刪帳仍可安全呈現 `nickname = '已刪除使用者'`。
2. **個人檔案（`GET /api/auth/me`）**：經 `requireAuth` 後透過 `User Client`（受 RLS 約束）讀取本人資料，並透過 `ListingService.countListingsBySeller(actor, actor.userId)` 取得刊登數，經 `AccountPolicy.toPrivateProfileDto()` 輸出完整欄位（`email`, `nickname`, `averageRating`, `registeredAt`, `listingCount`, `isEmailVerified`, `role`）。
3. **編輯暱稱（`PATCH /api/auth/profile`）**：`UpdateProfileSchema` 使用 `.strict()` 嚴格白名單僅接受 `nickname`（若夾帶 `email` 直接回 `400 VALIDATION_ERROR`），更新 `public.users.nickname` 後回傳最新 `UserProfileDto`。
4. **修改密碼（`PUT /api/auth/password`）**：先以 `AuthAdminAdapter.verifyCurrentPassword(actor.email, currentPassword)` 重新驗證舊密碼（防範遭竊 Session 靜默竄改密碼），驗證通過且 `newPassword` 通過強度檢核後，呼叫 GoTrue `updateUserById(actor.userId, { password: newPassword })` 以 bcrypt（cost=10）重新雜湊保存。

---

### 3.4 申請刪除帳號防競態交易與評價去識別化流程（`FR-024`, `Q-017`）

原始圖檔（Diagrams as Code）：[account_deletion_sequence.mmd](./account_deletion_sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor User as 會員本人 (Nuxt App)
    participant API as Nitro API (POST /api/auth/account/delete)
    participant Guard as ServerGuards (requireAuth)
    participant Svc as AccountService
    participant Auth as AuthAdminAdapter (GoTrue)
    participant PG as PostgreSQL RPC (delete_user_account_data)

    User->>API: POST /api/auth/account/delete (currentPassword)
    API->>Guard: requireAuth(event)
    Guard-->>API: AuthContext (actorId, email)

    API->>Svc: requestAccountDeletion(event, actor, currentPassword)
    Svc->>Auth: verifyCurrentPassword(actor.email, currentPassword)
    alt 目前密碼不正確
        Auth-->>API: 401 UNAUTHORIZED
        API-->>User: 401 UNAUTHORIZED
    else 密碼確認通過
        Svc->>PG: SELECT public.delete_user_account_data(actorId) (service_role)
        PG->>PG: BEGIN TRANSACTION
        PG->>PG: 先取有效管理員集合交易鎖，再鎖帳號列並檢查剩餘有效管理員
        alt 刪除會使有效管理員歸零
            PG-->>Svc: LAST_ACTIVE_ADMIN
            Svc-->>API: 409 CONFLICT
            API-->>User: 409 CONFLICT（須先指定另一位有效管理員）
        else 通過有效管理員檢核
            PG->>PG: 2. 鎖定並將本人剩餘 ACTIVE 刊登更新為 INACTIVE（阻斷並發下單競態）
            PG->>PG: 3. 檢查是否存在未結束訂單（非 COMPLETED/CANCELLED）或 PENDING 爭議
            alt 存在未結束訂單或未結爭議
                PG->>PG: RAISE EXCEPTION (自動 ROLLBACK 步驟 2 之下架異動)
                PG-->>API: 409 CONFLICT (尚有未結束訂單或爭議，無法刪除帳號)
                API-->>User: 409 CONFLICT
            else 符合刪帳條件（FR-024, Q-017）
                PG->>PG: 4. 刪除 email_verification_tokens
                PG->>PG: 5. 去識別化 public.users (email=NULL, nickname='已刪除使用者', is_active=false, deleted_at=NOW())
                PG->>PG: COMMIT（既有刊登、訂單、爭議、評價與稽核關聯保留）
                PG-->>Svc: 資料庫去識別化完成
                Svc->>Auth: deleteAuthUser(actorId)（永久刪除 auth.users 登入憑證）
                alt Auth 憑證刪除成功
                    Svc->>Auth: signOut(event)（清除瀏覽器 Session Cookie）
                    Svc-->>API: deleted=true
                    API-->>User: 200 OK (帳號已刪除，既有評價顯示「已刪除使用者」)
                else Auth 憑證刪除失敗
                    Svc-->>API: 500 INTERNAL_ERROR（維持停用，由受控維運重試）
                end
            end
        end
    end
```

#### 防競態鎖定順序與外鍵完整性設計說明
- **交易順序**。刪帳先取得 [Admin §6.3](../admin/SDS_admin.md#63-跨模組寫入與稽核交易契約) 的有效管理員集合交易鎖，再鎖定 `public.users` 帳號列；若這是最後一位有效管理員，在下架、刪除 Token、去識別化或呼叫 Auth 前回 `409 CONFLICT`。通過後才鎖定在售刊登並下架，然後檢核訂單與爭議。下單先依 UUID 順序鎖定買賣雙方帳號，再鎖定刊登。若下單先提交，刪帳會查到未結訂單並回滾。若刪帳先提交，下單會查到帳號不可用或刊登已下架。刪帳者作為買家或賣家均適用。
- **歷史資料**。`auth.users` 的登入憑證在去識別化交易完成後刪除。`public.users` 保留主鍵、清除 `email`、將 `nickname` 改為「已刪除使用者」並標記停用、已刪除。刊登的 `seller_id` 和訂單、爭議、評價及稽核關聯均保留。歷史核對可關聯同一已刪除帳號，評價署名及後台賣家顯示採去識別化暱稱。
- **跨服務失敗**。僅在 Auth 憑證刪除成功後回報刪帳成功。若 Auth 刪除失敗，應用層維持已停用的去識別化狀態並回 `500 INTERNAL_ERROR`。伺服器紀錄請求 ID 和待清理的 UUID 供維運核對。受控重試只接受已停用、已清除 Email 且有 `deleted_at` 的帳號。重試僅清理 GoTrue 身分，憑證已移除時仍可安全重試。操作方式見[本機 Supabase 指南](../../../../supabase/README.md#本機重試-auth-清理)。

---

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints（`server/api/auth/` & `server/api/users/`）

| Method | Path | 權限守衛 | Input Zod Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`POST`** | `/api/auth/register` | Public | `RegisterSchema` | `201 Created`: `UserProfileDto`（`isEmailVerified: false`）；`400`, `409` | `FR-001`, `FR-003`, `NFR-004` |
| **`POST`** | `/api/auth/login` | Public | `LoginSchema` | `200 OK`: `UserProfileDto`（設定 Session Cookie）；`400`, `401`, `403` | `FR-002`, `FR-003` |
| **`POST`** | `/api/auth/logout` | `requireAuth` | — | `204 No Content`（清除 Session Cookie） | `FR-002` |
| **`POST`** | `/api/auth/verify-email` | Public（憑單次 Token） | `VerifyEmailSchema` | `200 OK`: `{ verified: true }`；`400`, `409` | `FR-003` |
| **`POST`** | `/api/auth/verification/resend` | `requireAuth` | — | `200 OK`: `{ sent: true }`；`401`、`403`、`409`（已驗證或 60s 冷卻中）、`503` | `FR-003` |
| **`GET`** | `/api/auth/me` | `requireAuth` | — | `200 OK`: `UserProfileDto`（含 `email`, `registeredAt`, `listingCount`） | `FR-004`, `NFR-005` |
| **`PATCH`** | `/api/auth/profile` | `requireAuth` | `UpdateProfileSchema`（僅允許 `nickname`） | `200 OK`: `UserProfileDto`；`400`, `401`, `403` | `FR-004` |
| **`PUT`** | `/api/auth/password` | `requireAuth` | `ChangePasswordSchema` | `200 OK`: `{ updated: true }`；`400`, `401`, `403` | `FR-004`, `NFR-004` |
| **`POST`** | `/api/auth/account/delete` | `requireAuth` | `DeleteAccountSchema`（含 `currentPassword`） | `200 OK`: `{ deleted: true }`；`400`, `401`, `403`, `409`, `500` | `FR-024`, `Q-017` |
| **`GET`** | `/api/users/:id/public` | Public | `UuidParamSchema` | `200 OK`: `PublicUserProfileDto`（僅 `id`, `nickname`, `averageRating`）；`404` | `FR-004` |

> **設計註記**：刪除帳號端點採 `POST /api/auth/account/delete` 而非 `DELETE /api/auth/account`，因刪帳需於 Request Body 攜帶 `currentPassword` 進行二次密碼驗證，採 `POST` 可避免部分 HTTP 代理或瀏覽器中介層剝除 `DELETE` 請求主體。

### 4.2 Zod Schema 契約與公開 TypeScript 介面

```ts
// shared/schemas/account.schema.ts
import { z } from 'zod'

export const PasswordSchema = z
  .string()
  .min(8, '密碼長度至少須為 8 個字元')
  .refine(password => new TextEncoder().encode(password).byteLength <= 72, {
    message: '密碼長度不可超過 72 個 UTF-8 位元組',
  })
  .regex(/[A-Za-z]/, '密碼須包含至少一個英文字母')
  .regex(/[0-9]/, '密碼須包含至少一個數字')

export const NicknameSchema = z
  .string()
  .trim()
  .min(1, '暱稱不可為空')
  .max(50, '暱稱不可超過 50 字')

export const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email 格式不正確').max(254),
  password: PasswordSchema,
  nickname: NicknameSchema,
})

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email 格式不正確'),
  password: z.string().min(1, '請輸入密碼'),
})

export const VerifyEmailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, '驗證連結無效'),
})

/** 嚴格白名單僅允許修改暱稱，禁止傳入 email 欄位（Q-010） */
export const UpdateProfileSchema = z.object({
  nickname: NicknameSchema,
}).strict()

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, '請輸入目前密碼'),
  newPassword: PasswordSchema,
})

export const DeleteAccountSchema = z.strictObject({
  currentPassword: z.string().min(1, '請輸入目前密碼以確認刪除帳號'),
})
```

```ts
// shared/types/account.ts
import type { SystemRole } from './auth'

export interface PublicUserProfileDto {
  id: string
  nickname: string
  averageRating: number | null
}

export interface UserProfileDto extends PublicUserProfileDto {
  email: string
  role: SystemRole
  isEmailVerified: boolean
  listingCount: number
  registeredAt: string // ISO-8601 UTC
}
```

### 4.3 模組錯誤碼與訊息對照表（對齊 `SDS-MOD-07` 全域註冊表）

| 錯誤碼（`ErrorCode`） | HTTP Status | 回傳訊息 | 觸發情境 |
| :--- | :---: | :--- | :--- |
| `VALIDATION_ERROR` | `400` | 依 Zod 欄位錯誤提示 | Email 格式不符、密碼不足 8 碼或未含英數、暱稱為空、帶入禁止欄位（如 `email`） |
| `UNAUTHORIZED` | `401` | `Email 或密碼不正確` | 登入時帳號不存在、已刪帳或密碼錯誤（統一訊息防枚舉）；改密碼／刪帳時目前密碼錯誤 |
| `ACCOUNT_SUSPENDED` | `403` | 共用帳號停用訊息（登入時為「此帳號已被停用，無法登入」） | 登入遇停用帳號，或重寄 RPC 發現帳號已停用／不存在／已刪除 |
| `NOT_FOUND` | `404` | `查無此使用者` | `GET /api/users/:id/public` 指定不存在之 UUID |
| `CONFLICT` | `409` | `此 Email 已被註冊` | 註冊時 Email 與既有未刪除帳號重複（不分大小寫） |
| `CONFLICT` | `409` | `驗證連結無效或已過期，請重新寄送驗證信` | Token 不存在、超過 24 小時效期或已被使用 |
| `CONFLICT` | `409` | `此帳號已完成 Email 驗證` / `請於 60 秒後再重新寄送驗證信` | 重複驗證或重寄冷卻尚未屆滿 |
| `CONFLICT` | `409` | `尚有未結束訂單或爭議，請處理完成後再申請刪除帳號` | 刪帳檢核發現存在進行中訂單或未裁決爭議（`FR-024`） |
| `CONFLICT` | `409` | `請先指定另一位有效管理員，再申請刪除帳號` | 刪帳 RPC 回報 `LAST_ACTIVE_ADMIN`。 |
| `EXTERNAL_SERVICE_UNAVAILABLE` | `503` | `寄信服務暫時無法使用，請稍後再試` | 換發成功後寄送失敗，冷卻從已提交的核發時間起算。 |

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

### 5.1 密碼安全與雜湊合規（`NFR-004`）
- 密碼驗證與儲存全權交由 Supabase Auth（GoTrue）以 `bcrypt`（預設 cost factor = 10）雜湊後保存於 `auth.users.encrypted_password`；應用層 `public` schema **絕不儲存**任何明文或自製雜湊密碼，伺服器 Log 與錯誤回應亦嚴禁印出密碼欄位。
- 註冊與修改密碼的**新密碼**至少 8 個 Unicode 字元（按碼點計算），最多 72 個 UTF-8 位元組，且至少含一個英文字母與一個數字。72 位元組為 GoTrue bcrypt 可接受的輸入上限，包含多位元組字元時依實際編碼長度判定。保留原始密碼，登入和目前密碼由 Auth 驗證。
- 修改密碼（`PUT /api/auth/password`）與申請刪帳（`POST /api/auth/account/delete`）皆強制要求重驗 `currentPassword`，防止裝置暫離或 Session 遭竊時被靜默接管或刪帳。

### 5.2 Email 驗證 Token 安全設計（`FR-003`）
- **不可預測性**：以 `crypto.randomBytes(32)` 產生 256-bit 隨機 Token。
- **資料庫雜湊儲存**：`public.email_verification_tokens` 僅保存 `SHA-256(rawToken)`，避免唯讀資料庫外洩時直接暴露有效連結。
- **單次消耗與時效限制**：24 小時效期，於 PostgreSQL 原子 RPC `consume_email_verification_token` 內一次性檢核並以取得帳號鎖後的時間標記 `used_at`，防止重放攻擊（Replay）與並發重複驗證。
- **防郵件掃描器預載與濫寄**：驗證以 `POST /api/auth/verify-email` 執行；重寄驗證信強制 60 秒冷卻並立即作廢前次未用 Token。

### 5.3 Email 註冊後不可修改雙層防繞過（`FR-004`, `Q-010`, PR #5 Review）
1. **應用層封鎖**：Nitro 不提供任何修改 Email 的 API 端點；`UpdateProfileSchema` 以 `.strict()` 嚴格白名單僅允許 `nickname`。
2. **資料庫層硬防護**：因 Supabase Auth（GoTrue）預設提供 `PUT /auth/v1/user` 更新 Email 端點且無內建關閉開關，本模組於 `auth.users` 建立 **`BEFORE UPDATE` Trigger**（見第 6.2 節），只要偵測 `OLD.email IS DISTINCT FROM NEW.email` 或 `NEW.email_change` 有異動／非空值即 `RAISE EXCEPTION` 中止交易（不影響註冊 `INSERT`、改密碼與刪帳 `DELETE`）。
3. **實測驗證與降級備案**：實作階段須以整合測試實際使用有效使用者 JWT 繞過 Nitro 直接呼叫 `PUT /auth/v1/user` 確認回錯被拒；若託管 Supabase 平台未來限制 `auth` schema Trigger 權限，則啟用「純 Server-Only HttpOnly BFF Session（前端不持有 Supabase JWT）」備案。

### 5.4 檔案欄位存取控制矩陣與雙 Client 分流（`FR-004`, `NFR-005`）

| 呼叫者角色 | `nickname`、`averageRating` | `email`、`registeredAt`、`listingCount`、`isEmailVerified`、`role` | 使用之 Supabase Client |
| :--- | :---: | :---: | :--- |
| **訪客／其他會員** | 可見（經 `/api/users/:id/public`） | **不可見** | `User Client`（經公開 View / 受控欄位查詢） |
| **會員本人** | 可見 | **可見**（經 `/api/auth/me`） | `User Client`（受 RLS `id = auth.uid()` 約束） |
| **平台管理員** | 可見 | **可見**（經 `/api/admin/users/*`） | `User Client`（`is_admin()` RLS）或受控 `Service Role Client` |

- **防帳號枚舉**：登入失敗一律回傳相同訊息「Email 或密碼不正確」（`401 UNAUTHORIZED`），不區分帳號不存在或密碼錯誤。
- **雙 Client 分流**：一般查詢（`GET /api/auth/me`、公開檔案）使用 `serverSupabaseClient` 受 RLS 保護；註冊寫入、驗證 Token 核發／消耗、改暱稱、停用／恢復與刪帳 RPC 使用 `serverSupabaseServiceRole`，並於呼叫前強制通過 `ServerGuards`。

### 5.5 非適用標準聲明
- 醫療器材網路安全與風險法規（IEC 81001-5-1、ISO 14971）依課程 HW5 規範標註為 **`N/A`**。

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

> **Migration 執行順序相依性說明**：
> 1. `public.users` 與 `public.email_verification_tokens` 建表 Migration 須先於 `shared-infra` 之 `0002_audit_logs.sql`（因 `audit_logs.operator_id` 外鍵參照 `public.users(id)`）及各業務模組資料表執行。
> 2. `public.users` 的本人／管理員 SELECT policy（`users_select_own_or_admin`）須於 `0001_baseline_security.sql` 建立 `public.is_admin()` 後立即套用。所有帳號生命週期 RPC（`consume_email_verification_token`、`rotate_email_verification_token`、`delete_user_account_data`、`set_user_active_status`、`grant_user_admin`）皆置於 `0010_account_lifecycle.sql`，於 Listing、Order、After-Sales 建表及共用稽核入口就緒後執行。完整順序見 [架構 §4.6](../../architecture/04_module_organization.md#46-migration-相依順序)。

### 6.1 核心資料表與 RLS（`supabase/migrations/0000_account_schema.sql`）

```sql
CREATE TABLE public.users (
  id                uuid PRIMARY KEY, -- 對應 auth.users(id)，刻意不設 ON DELETE CASCADE 以保護歷史交易外鍵
  email             text,             -- 刪帳去識別化時設為 NULL 清除個資並釋放唯一性
  nickname          text NOT NULL CHECK (char_length(btrim(nickname)) BETWEEN 1 AND 50),
  role              text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER', 'ADMIN')),
  is_email_verified boolean NOT NULL DEFAULT false,
  average_rating    numeric(2, 1) CHECK (average_rating IS NULL OR (average_rating >= 1.0 AND average_rating <= 5.0)),
  is_active         boolean NOT NULL DEFAULT true,
  registered_at     timestamptz NOT NULL DEFAULT NOW(),
  deleted_at        timestamptz,
  updated_at        timestamptz NOT NULL DEFAULT NOW()
);

-- 不分大小寫之 Email 唯一索引（忽略已刪帳 email IS NULL 之列）
CREATE UNIQUE INDEX uq_users_email_active
  ON public.users (lower(email))
  WHERE email IS NOT NULL;

CREATE TABLE public.email_verification_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE, -- SHA-256 hex (64 chars)
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_evt_user_created ON public.email_verification_tokens (user_id, created_at DESC);

-- RLS：public.users 僅限本人或管理員透過 User Client 讀取完整列；禁止前端直寫
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- 此 policy 於 0001_baseline_security.sql 建立 public.is_admin() 後套用
REVOKE ALL ON public.users, public.email_verification_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.users TO authenticated;

CREATE POLICY "users_select_own_or_admin"
  ON public.users
  FOR SELECT
  TO authenticated
  USING ((id = (SELECT auth.uid()) AND deleted_at IS NULL) OR (SELECT public.is_admin()));

-- 公開唯讀檢視由受控 owner 提供 FR-004 的欄位，保留已刪帳顯示列
CREATE VIEW public.public_user_profiles AS
SELECT id, nickname, average_rating
FROM public.users;

REVOKE ALL ON public.public_user_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_user_profiles TO anon, authenticated;

-- RLS：email_verification_tokens 完全禁止 anon / authenticated 直接存取（僅限 service_role）
ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;
```

本人分支排除已刪除帳號，停用帳號仍可讀取自己的帳號列，供 `requireAuth` 判斷 `403 ACCOUNT_SUSPENDED`。停用或刪除帳號的舊 JWT 無法藉本人身分讀取私有刊登、訂單、物流、爭議或評價。公開投影維持各模組原有契約。

### 6.2 `auth.users` Email 不可修改 Trigger（`supabase/migrations/0004_immutable_auth_email.sql`）

```sql
CREATE OR REPLACE FUNCTION public.prevent_auth_user_email_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (OLD.email IS DISTINCT FROM NEW.email AND OLD.email IS NOT NULL)
     OR (NEW.email_change IS NOT NULL AND NEW.email_change <> '') THEN
    RAISE EXCEPTION 'Email address cannot be modified after registration (Q-010)';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_users_immutable_email ON auth.users;

CREATE TRIGGER trg_auth_users_immutable_email
  BEFORE UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_auth_user_email_update();
```

### 6.3 原子 RPC 函式（`service_role` 專用，`REVOKE EXECUTE` 封鎖前端直呼）

`0012_account_registration.sql` 新增 `register_user_with_verification_token`。Repository 在 Auth 建立登入身分後，以單次 RPC 將 `public.users` 與首枚驗證 Token 摘要寫入同一筆交易。Email 唯一索引衝突回 `409`，其他寫入失敗回 `500`。兩種失敗都由 Account Service 嘗試撤銷本次新建的 Auth 身分。此為既有註冊交易契約的部署補充，接續已套用的 `0010`、`0011`。

#### (1) 單次驗證 Token 原子消耗（`public.consume_email_verification_token`）

```sql
CREATE OR REPLACE FUNCTION public.consume_email_verification_token(p_token_hash text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token_id uuid;
  v_user_id  uuid;
  v_checked_at timestamptz;
BEGIN
  SELECT user_id INTO v_user_id
  FROM public.email_verification_tokens
  WHERE token_hash = p_token_hash;

  -- 與重寄、刪帳共用帳號先於 Token 的鎖定順序
  PERFORM 1 FROM public.users
  WHERE id = v_user_id AND deleted_at IS NULL AND is_active
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN';
  END IF;

  v_checked_at := clock_timestamp();
  SELECT id INTO v_token_id
  FROM public.email_verification_tokens
  WHERE token_hash = p_token_hash
    AND user_id = v_user_id
    AND used_at IS NULL
    AND expires_at > v_checked_at
  FOR UPDATE;

  IF v_token_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN';
  END IF;

  UPDATE public.email_verification_tokens
  SET used_at = v_checked_at
  WHERE id = v_token_id;

  UPDATE public.users
  SET is_email_verified = true,
      updated_at = v_checked_at
  WHERE id = v_user_id
    AND deleted_at IS NULL;

  RETURN v_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_email_verification_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_email_verification_token(text) TO service_role;
```

#### (2) 重寄冷卻與 Token 原子換發（`public.rotate_email_verification_token`）

Repository 介面片段（`expiresAtIso` 為 UTC ISO-8601）：

```ts
interface VerificationMailTarget {
  toEmail: string
  nickname: string
  expiresAtIso: string
}

interface AccountRepository {
  rotateVerificationTokenRpc(userId: string, tokenHash: string): Promise<VerificationMailTarget>
}
```

RPC 回傳一列 `email`、`nickname`、`expires_at`。Repository 將 `ACCOUNT_SUSPENDED` 映射為 `403`，`EMAIL_ALREADY_VERIFIED` 與 `VERIFICATION_RESEND_COOLDOWN` 依 §4.3 映射為 `409 CONFLICT`。`used_at` 同時表示已消耗或已作廢的 Token，保留 `created_at` 計算最近一次核發。

```sql
CREATE OR REPLACE FUNCTION public.rotate_email_verification_token(
  p_user_id uuid,
  p_token_hash text
)
RETURNS TABLE (email text, nickname text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user public.users;
  v_issued_at timestamptz;
  v_expires_at timestamptz;
  v_latest_at timestamptz;
BEGIN
  SELECT u.* INTO v_user FROM public.users u
  WHERE u.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_user.is_active OR v_user.deleted_at IS NOT NULL OR v_user.email IS NULL THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;
  IF v_user.is_email_verified THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_VERIFIED';
  END IF;
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_TOKEN_HASH';
  END IF;

  SELECT max(t.created_at) INTO v_latest_at
  FROM public.email_verification_tokens t
  WHERE t.user_id = p_user_id;

  v_issued_at := clock_timestamp();
  IF v_latest_at IS NOT NULL AND v_issued_at < v_latest_at + interval '60 seconds' THEN
    RAISE EXCEPTION 'VERIFICATION_RESEND_COOLDOWN';
  END IF;
  v_expires_at := v_issued_at + interval '24 hours';

  UPDATE public.email_verification_tokens
  SET used_at = v_issued_at
  WHERE user_id = p_user_id AND used_at IS NULL;

  INSERT INTO public.email_verification_tokens (user_id, token_hash, created_at, expires_at)
  VALUES (p_user_id, p_token_hash, v_issued_at, v_expires_at);

  RETURN QUERY SELECT v_user.email, v_user.nickname, v_expires_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rotate_email_verification_token(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_email_verification_token(uuid, text) TO service_role;
```

#### (3) 防競態刪帳與去識別化（`public.delete_user_account_data`）

```sql
CREATE OR REPLACE FUNCTION public.delete_user_account_data(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_active_admin boolean;
  v_has_unfinished_orders boolean;
  v_has_pending_disputes  boolean;
BEGIN
  -- 1. 沿用 Admin §6.3 的有效管理員集合鎖，再鎖使用者列
  PERFORM pg_catalog.pg_advisory_xact_lock(2026, 1);
  SELECT role = 'ADMIN' AND is_active INTO v_is_active_admin
  FROM public.users
  WHERE id = p_user_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF v_is_active_admin AND NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id <> p_user_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'LAST_ACTIVE_ADMIN';
  END IF;

  -- 2. 依刊登 ID 固定順序鎖定並下架，保留 seller_id
  PERFORM id FROM public.listings
  WHERE seller_id = p_user_id AND status = 'ACTIVE'
  ORDER BY id
  FOR UPDATE;
  UPDATE public.listings
  SET status = 'INACTIVE',
      updated_at = NOW()
  WHERE seller_id = p_user_id
    AND status = 'ACTIVE';

  -- 3. 檢查是否存在未結束訂單或未結爭議（若有則 RAISE EXCEPTION，自動回滾步驟 2）
  SELECT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE (buyer_id = p_user_id OR seller_id = p_user_id)
      AND status IN ('PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED')
  ) INTO v_has_unfinished_orders;

  SELECT EXISTS (
    SELECT 1
    FROM public.disputes d
    JOIN public.orders o ON o.id = d.order_id
    WHERE (o.buyer_id = p_user_id OR o.seller_id = p_user_id)
      AND d.ruling = 'PENDING'
  ) INTO v_has_pending_disputes;

  IF v_has_unfinished_orders OR v_has_pending_disputes THEN
    RAISE EXCEPTION 'ACCOUNT_HAS_ACTIVE_TRANSACTIONS';
  END IF;

  -- 4. 清除驗證 Token 並將個人檔案去識別化（保留歷史訂單、評價與稽核日誌外鍵）
  DELETE FROM public.email_verification_tokens WHERE user_id = p_user_id;

  UPDATE public.users
  SET email = NULL,
      nickname = '已刪除使用者',
      is_active = false,
      is_email_verified = false,
      deleted_at = NOW(),
      updated_at = NOW()
  WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_user_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account_data(uuid) TO service_role;
```

### 6.4 後台管理交易（`0010_account_lifecycle.sql`）

| 公開 Service | 資料庫契約 |
| :--- | :--- |
| `listUsersForAdmin(actor, page)`、`getUserForAdmin(actor, id)` | 有效管理員經 Nitro Route Handler 依請求組裝之 `User Client`（`SupabaseClientProvider.getUserClient(event)`）與既有 RLS 取得 [Admin §4.2](../admin/SDS_admin.md#42-adminservice-公開方法與回應型別) 白名單欄位。歷史使用者的 `email` 為 `null`；`getUserForAdmin`（與 `login`、`updateNickname`）另透過 `ListingService.countListingsBySeller` 取得 `listingCount`。 |
| `setUserActiveStatus(operatorId, targetUserId, isActive): Promise<UserProfileDto>` | 呼叫 `set_user_active_status(p_actor_id uuid, p_target_user_id uuid, p_is_active boolean)`，回傳更新後的 `public.users` 列，由 Repository 映射公開 Service DTO。授權、同值重送與是否可停用依 Admin §3.1。停用、在售下架及 `USER_SUSPEND` 同交易，恢復只更新活躍旗標並記 `USER_RESTORE`。 |
| `grantAdmin(actor, id): Promise<void>` | 呼叫 `grant_user_admin(p_actor_id uuid, p_target_user_id uuid)`，回傳 `void`。目標須為有效會員，已具有效管理員角色時同值回成功。首次指定同交易記 `USER_ADMIN_GRANT`。 |

兩支管理寫入 RPC 依 [Admin §6.3](../admin/SDS_admin.md#63-跨模組寫入與稽核交易契約) 共用有效管理員集合交易鎖，依 UUID 排序鎖住操作者與目標，再依刊登 ID 鎖定待下架列。交易內透過 Shared Infra 的 `append_audit_log` 寫入，異常一併回滾。撤銷 `PUBLIC, anon, authenticated` 的執行權，僅授予 `service_role`。指定、停用、恢復與 §6.3 自助刪帳使用同一交易鎖及有效管理員定義。

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

| 需求編號 | 負責元件／介面／SQL | 驗證方式與測試編號 |
| :--- | :--- | :--- |
| **`FR-001`** | `POST /api/auth/register`, `RegisterSchema`, `AccountPolicy`, `AccountService.register`, `uq_users_email_active` | `UT-ACC-01`～`UT-ACC-04` |
| **`FR-002`** | `POST /api/auth/login`, `AccountService.login`, `SupabaseAuthAdminAdapter.signInWithPassword` | `UT-ACC-07`, `UT-ACC-08` |
| **`FR-003`** | `POST /api/auth/verify-email`, `POST /api/auth/verification/resend`, `consume_email_verification_token`、`rotate_email_verification_token` RPC, `EmailGateway` | `UT-ACC-05`, `UT-ACC-06`, `UT-ACC-08`, `INT-ACC-01` |
| **`FR-004`** | `GET /api/auth/me`, `GET /api/users/:id/public`, `PATCH /api/auth/profile`, `PUT /api/auth/password`, `trg_auth_users_immutable_email` | `UT-ACC-09`～`UT-ACC-11`＋直呼 `PUT /auth/v1/user` 整合測試 |
| **`FR-024`** | `POST /api/auth/account/delete`, `AccountService.requestAccountDeletion`, `delete_user_account_data` RPC, `AuthAdminAdapter.deleteAuthUser` | `UT-ACC-12`～`UT-ACC-15`、`INT-ACC-02` |
| **`FR-020`** | [Admin §6.3](../admin/SDS_admin.md#63-跨模組寫入與稽核交易契約) 的共用交易鎖 | `INT-ACC-02` |
| **`NFR-004`** | `SupabaseAuthAdminAdapter`（GoTrue bcrypt cost = 10） | `UT-ACC-02`, `UT-ACC-11`＋抽查 `auth.users.encrypted_password` |
| **`NFR-005`** | `users_select_own_or_admin` RLS, `public_user_profiles` View, `AccountPolicy.toPublicProfileDto` | `UT-ACC-09`＋越權查詢他人檔案 RLS 測試 |
| **`NFR-008`** | `RegisterSchema`, `public.users` 最小欄位集（不含身分證字號／生日）、刪帳清除 `email` | `UT-ACC-01`, `UT-ACC-14` |

---

## 8. 單元測試規劃（Unit Test Plan）

[DR-01／DR-05 設計與驗證紀錄](../../appendix/ai_design_review_account.md)

所有測試置於 `tests/unit/account/`，透過 Vitest（`pnpm test`）搭配 Fake `AccountRepository`、`AuthAdminAdapter`、`EmailGateway` 與 `DeadlineClock` 執行（資料庫併發及託管 Trigger 驗證另列）：

| 測試編號 | 目標元件 | 測試情境 | 預期結果 |
| :--- | :--- | :--- | :--- |
| **`UT-ACC-01`** | `AccountPolicy` | `normalizeEmail("  User@Example.COM ")` 與 `validateNickname("  王小明  ")` | 正規化為 `"user@example.com"` 與 `"王小明"`；純空白暱稱拋出 `VALIDATION_ERROR` |
| **`UT-ACC-02`** | `AccountPolicy` | `validatePasswordStrength` 測試 7／8 個 Unicode 字元、72／73 個 UTF-8 位元組的 ASCII 與多位元組密碼，以及缺英文字母或數字 | 合法 8 字元與 72 位元組邊界通過。7 字元、73 位元組及缺少英數者拒絕 |
| **`UT-ACC-03`** | `AccountService` | 註冊新帳號成功（含驗證 Email 重複回 409） | 建立 GoTrue 帳號、儲存 SHA-256 `tokenHash`、寄驗證信並回傳 `isEmailVerified: false`；重複 Email 拋出 `409 CONFLICT` |
| **`UT-ACC-04`** | `AccountService` | 註冊時 GoTrue 成功但 `AccountRepository.createUserWithToken` 失敗 | 自動觸發補償呼叫 `authAdapter.deleteAuthUser(authUserId)` 並拋出 `500 INTERNAL_ERROR` |
| **`UT-ACC-05`** | `AccountService` | 以有效 `rawToken` 呼叫 `verifyEmail`；以及以過期或已使用 Token 呼叫 | 有效 Token 轉 SHA-256 呼叫 RPC 成功；無效／過期／重複使用拋出 `409 CONFLICT` |
| **`UT-ACC-06`** | `AccountService` | 同帳號並行兩次重寄，Fake Repository 分別模擬提交成功與冷卻拒絕；另模擬已驗證、停用、寄信失敗 | 僅成功換發的請求寄信，且使用 RPC 回傳的效期；冷卻、已驗證回 `409`，停用回 `403`；寄信失敗回 `503`，不做 Token 補償 |
| **`UT-ACC-07`** | `AccountService` | 登入時密碼錯誤或帳號不存在 | 兩者皆統一拋出 `401 UNAUTHORIZED`（「Email 或密碼不正確」），不外洩帳號存在性 |
| **`UT-ACC-08`** | `AccountService` | 未驗證帳號登入 vs 已停用帳號（`isActive: false`）登入 | 未驗證帳號登入成功（`200 OK`, `isEmailVerified: false`）；已停用帳號立即 `signOut` 並拋出 `403 ACCOUNT_SUSPENDED` |
| **`UT-ACC-09`** | `AccountPolicy` | `toPublicProfileDto` 與 `toPrivateProfileDto` 欄位投影 | 公開 DTO 嚴格僅含 `{ id, nickname, averageRating }`，絕不含 `email`、`registeredAt` 或 `role` |
| **`UT-ACC-10`** | `UpdateProfileSchema` | 呼叫 `PATCH /api/auth/profile` 夾帶 `email` 欄位 | `.strict()` 驗證失敗，直接回 `400 VALIDATION_ERROR` |
| **`UT-ACC-11`** | `AccountService` | `changePassword` 傳入錯誤舊密碼 vs 正確舊密碼＋合法新密碼 | 錯誤舊密碼拋 `401 UNAUTHORIZED`；正確時呼叫 `authAdapter.updatePassword` |
| **`UT-ACC-12`** | `AccountService` | `requestAccountDeletion` 傳入錯誤 `currentPassword` | 拋 `401 UNAUTHORIZED`，不進入刪帳 RPC |
| **`UT-ACC-13`** | `AccountService` | 有未結束訂單或未結爭議時申請刪帳（RPC 拋 `ACCOUNT_HAS_ACTIVE_TRANSACTIONS`） | 拋 `409 CONFLICT`，不呼叫 `authAdapter.deleteAuthUser`，原刊登狀態不受影響 |
| **`UT-ACC-14`** | `AccountService` | 無未結交易且通過有效管理員檢核時，申請刪帳成功 | 呼叫 `deleteAccountDataRpc` 去識別化（署名「已刪除使用者」）、呼叫 `deleteAuthUser` 刪除憑證並清除 Session |
| **`UT-ACC-15`** | `AccountService` | Fake Repository 回報 `LAST_ACTIVE_ADMIN` | 回 `409 CONFLICT`，不呼叫 `deleteAuthUser` 或 `signOut`，不回刪帳成功。 |

以下 PostgreSQL 案例納入 #35 STS，使用 #36 的獨立本地／CI 環境。

| 測試編號 | 場景 | 預期 |
| :--- | :--- | :--- |
| `INT-ACC-01` | 以不同連線競爭同帳號重寄，以及重寄對舊 Token 驗證，控制取得帳號鎖的先後；測試冷卻滿 60 秒及等待帳號鎖後才跨過界線。 | 並行重寄只核發一筆；驗證先提交時重寄回 `409`，重寄先提交時舊 Token 驗證回 `409`。以鎖後時間判定冷卻並保存核發時間與 24h 效期。 |
| `INT-ACC-02` | 僅兩位有效管理員 A、B，使 A 同時自助刪帳及從後台停用 B；以不同連線覆蓋兩種取得集合鎖的順序。另測單一有效管理員，並放入已停用或已刪除的管理員。 | 若刪帳先提交，停用因操作者不再有效而拒絕；若停用先提交，刪帳回 `409`。提交後至少有一位有效管理員；拒絕刪帳時刊登、Token、帳號、Auth 憑證均保留。 |

> **整合測試必驗項目（對應 PR #5 Review）**：於託管 Supabase 環境以有效使用者 JWT 繞過 Nitro 直接發送 `PUT https://<project>.supabase.co/auth/v1/user`（`{ "email": "new@example.com" }`），確認遭 `trg_auth_users_immutable_email` 拒絕且 `auth.users.email` 維持不變。
