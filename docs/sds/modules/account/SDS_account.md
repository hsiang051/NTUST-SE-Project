# SDS-MOD-01：帳號與驗證模組（Account Module）

| 項目 | 內容 |
| :--- | :--- |
| 文件編號 | `SDS-MOD-01` |
| 文件版本 | `v1.0` |
| 所屬模組 | 帳號與驗證模組（`account`） |
| 制定日期 | 2026-12-07 |
| 文件狀態 | **初版完成（待審查）** |
| 負責組員 | `Achang0611` |
| 對應程式碼目錄 | `app/pages/auth/`, `app/pages/profile/`, `app/components/account/`, `server/api/auth/`, `server/api/users/`, `server/modules/account/`, `shared/schemas/account.schema.ts`, `tests/unit/account/` |
| 同資料夾圖檔清單 | [account_class_diagram.mmd](./account_class_diagram.mmd)、[account_verification_sequence.mmd](./account_verification_sequence.mmd)、[account_deletion_sequence.mmd](./account_deletion_sequence.mmd) |
| 參考文件 | [SDS 總覽](../../README.md) ｜ [系統架構總覽](../../architecture/02_architecture_overview.md)（v0.1.1） ｜ [設計決策](../../architecture/03_design_decisions.md)（`DD-04`） ｜ [程式模組組織](../../architecture/04_module_organization.md) ｜ [Shared Infra SDS](../shared-infra/SDS_shared_infra.md) ｜ [SRS.md](../../../../SRS.md)（v1.0） ｜ [UML_DIAGRAMS.md](../../../uml/UML_DIAGRAMS.md)（v1.2） |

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

- **本模組擁有之資料庫資產**：`public.users`、`public.email_verification_tokens`、`auth.users` `BEFORE UPDATE` Trigger（封鎖 Email 變更）、`public.consume_email_verification_token` RPC、`public.delete_user_account_data` RPC。
- **跨模組介面**：
  - 依賴 `shared-infra`：`EmailGateway`（寄送驗證信）、`DeadlineClock`（24h Token 效期與 60s 重寄冷卻）、`SupabaseClientProvider`（雙 Client 分流）、`ServerGuards`、`AppError`。
  - 對 `admin` 模組暴露公開方法：`AccountService.setUserActiveStatus(operatorId, targetUserId, isActive)`（供 `FR-020` 停用／恢復帳號使用，遵循 Law of Demeter）。

---

## 2. 元件設計說明（Component Design Description）

### 2.1 內部元件職責與依賴表

| 元件／介面名稱 | 檔案路徑 | 職責說明 | 依賴介面／SOUP |
| :--- | :--- | :--- | :--- |
| **`AccountService`** | `server/modules/account/account.service.ts` | 本模組唯一對外公開入口；編排註冊補償回滾、登入、驗證 Token 核發／重寄／消費、個人檔案讀寫、修改密碼、安全刪帳與帳號停用／恢復 | `AccountPolicy`, `AccountRepository`, `AuthAdminAdapter`, `EmailGateway`, `DeadlineClock` |
| **`AccountPolicy`** | `server/modules/account/account.policy.ts` | 零外部依賴純函式：Email 正規化、密碼強度驗證、暱稱修剪驗證、60 秒重寄冷卻判斷、刪帳資格判斷、公開／私人檔案 DTO 投影 | 僅 `shared/types`, `shared/constants` |
| **`AccountRepository` / `SupabaseAccountRepository`** | `server/modules/account/account.repository.ts` | 封裝 `public.users`、`public.email_verification_tokens` 查詢與兩支 `service_role` 原子 RPC（驗證 Token 消耗、刪帳去識別化）；一般讀取走 `User Client` + RLS | `SupabaseClientProvider` |
| **`AuthAdminAdapter` / `SupabaseAuthAdminAdapter`** | `server/modules/account/auth-admin.adapter.ts` | 以 DIP 封裝 Supabase Auth（GoTrue）操作：`createUser(email_confirm: true)`、`deleteUser`、`signInWithPassword`、`signOut`、`verifyCurrentPassword`、`updateUserById`（僅改密碼） | `SupabaseClientProvider` |

### 2.2 模組類別與介面結構圖

原始圖檔（Diagrams as Code）：[account_class_diagram.mmd](./account_class_diagram.mmd)

```mermaid
classDiagram
    direction TB

    class AccountService {
        -AccountPolicy policy
        -AccountRepository repo
        -AuthAdminAdapter authAdapter
        -EmailGateway emailGateway
        -DeadlineClock clock
        +register(input) UserProfileDto
        +login(event, input) LoginResultDto
        +logout(event) void
        +verifyEmail(rawToken) void
        +resendVerification(actor) void
        +getMyProfile(event, actor) UserProfileDto
        +getPublicProfile(event, userId) PublicUserProfileDto
        +updateNickname(actor, input) UserProfileDto
        +changePassword(actor, input) void
        +requestAccountDeletion(event, actor, input) void
        +setUserActiveStatus(operatorId, targetUserId, isActive) UserProfileDto
    }

    class AccountPolicy {
        +normalizeEmail(rawEmail) String
        +validatePasswordStrength(password) Boolean
        +validateNickname(rawNickname) String
        +canResendVerification(lastSentAt, now, cooldownSec) Boolean
        +canDeleteAccount(unfinishedOrderCount, pendingDisputeCount) Boolean
        +toPublicProfileDto(userRow) PublicUserProfileDto
        +toPrivateProfileDto(userRow, listingCount) UserProfileDto
    }

    class AccountRepository {
        <<interface>>
        +createUserWithToken(params) UserRow
        +findById(event, userId) UserRow
        +findPublicById(event, userId) PublicUserRow
        +countListingsBySeller(event, userId) Integer
        +findLatestTokenCreatedAt(userId) Date
        +replaceVerificationToken(userId, tokenHash, expiresAt) void
        +consumeVerificationTokenRpc(tokenHash) UUID
        +updateNickname(userId, nickname) UserRow
        +updateActiveStatus(userId, isActive) UserRow
        +deleteAccountDataRpc(userId) void
    }

    class SupabaseAccountRepository {
        -SupabaseClientProvider clientProvider
        +createUserWithToken(params) UserRow
        +findById(event, userId) UserRow
        +findPublicById(event, userId) PublicUserRow
        +countListingsBySeller(event, userId) Integer
        +findLatestTokenCreatedAt(userId) Date
        +replaceVerificationToken(userId, tokenHash, expiresAt) void
        +consumeVerificationTokenRpc(tokenHash) UUID
        +updateNickname(userId, nickname) UserRow
        +updateActiveStatus(userId, isActive) UserRow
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
        +Float averageRating
        +Integer listingCount
        +String registeredAt
    }

    class PublicUserProfileDto {
        +UUID id
        +String nickname
        +Float averageRating
    }

    AccountRepository <|.. SupabaseAccountRepository
    AuthAdminAdapter <|.. SupabaseAuthAdminAdapter

    AccountService --> AccountPolicy
    AccountService --> AccountRepository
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

<!-- TODO: Commit 2 補齊註冊驗證、登入改密與刪帳流程及循序圖 -->

`TBD`

---

## 4. 模組介面規格（Component Interfaces）

### 4.1 REST API Endpoints（`server/api/auth/` & `server/api/users/`）

| Method | Path | 權限守衛 | Input Zod Schema | Output / 狀態碼 | 對應需求 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`POST`** | `/api/auth/register` | Public | `RegisterSchema` | `201 Created`: `UserProfileDto`（`isEmailVerified: false`）；`400`, `409` | `FR-001`, `FR-003`, `NFR-004` |
| **`POST`** | `/api/auth/login` | Public | `LoginSchema` | `200 OK`: `UserProfileDto`（設定 Session Cookie）；`400`, `401`, `403` | `FR-002`, `FR-003` |
| **`POST`** | `/api/auth/logout` | `requireAuth` | — | `204 No Content`（清除 Session Cookie） | `FR-002` |
| **`POST`** | `/api/auth/verify-email` | Public（憑單次 Token） | `VerifyEmailSchema` | `200 OK`: `{ verified: true }`；`400`, `409` | `FR-003` |
| **`POST`** | `/api/auth/verification/resend` | `requireAuth` | — | `200 OK`: `{ sent: true }`；`409`（已驗證或 60s 冷卻中）、`503` | `FR-003` |
| **`GET`** | `/api/auth/me` | `requireAuth` | — | `200 OK`: `UserProfileDto`（含 `email`, `registeredAt`, `listingCount`） | `FR-004`, `NFR-005` |
| **`PATCH`** | `/api/auth/profile` | `requireAuth` | `UpdateProfileSchema`（僅允許 `nickname`） | `200 OK`: `UserProfileDto`；`400`, `401`, `403` | `FR-004` |
| **`PUT`** | `/api/auth/password` | `requireAuth` | `ChangePasswordSchema` | `200 OK`: `{ updated: true }`；`400`, `401`, `403` | `FR-004`, `NFR-004` |
| **`POST`** | `/api/auth/account/delete` | `requireAuth` | `DeleteAccountSchema`（含 `currentPassword`） | `200 OK`: `{ deleted: true }`；`400`, `401`, `409` | `FR-024`, `Q-017` |
| **`GET`** | `/api/users/:id/public` | Public | `UuidParamSchema` | `200 OK`: `PublicUserProfileDto`（僅 `id`, `nickname`, `averageRating`）；`404` | `FR-004` |

> **設計註記**：刪除帳號端點採 `POST /api/auth/account/delete` 而非 `DELETE /api/auth/account`，因刪帳需於 Request Body 攜帶 `currentPassword` 進行二次密碼驗證，採 `POST` 可避免部分 HTTP 代理或瀏覽器中介層剝除 `DELETE` 請求主體。

### 4.2 Zod Schema 契約與公開 TypeScript 介面

```ts
// shared/schemas/account.schema.ts
import { z } from 'zod'

export const PasswordSchema = z
  .string()
  .min(8, '密碼長度至少須為 8 個字元')
  .max(128, '密碼長度不可超過 128 個字元')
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

export const DeleteAccountSchema = z.object({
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
| `ACCOUNT_SUSPENDED` | `403` | `此帳號已被停用，無法登入` | 帳密正確但 `public.users.is_active === false` |
| `NOT_FOUND` | `404` | `查無此使用者` | `GET /api/users/:id/public` 指定不存在之 UUID |
| `CONFLICT` | `409` | `此 Email 已被註冊` | 註冊時 Email 與既有未刪除帳號重複（不分大小寫） |
| `CONFLICT` | `409` | `驗證連結無效或已過期，請重新寄送驗證信` | Token 不存在、超過 24 小時效期或已被使用 |
| `CONFLICT` | `409` | `此帳號已完成 Email 驗證` / `請於 60 秒後再重新寄送驗證信` | 重複驗證或重寄冷卻尚未屆滿 |
| `CONFLICT` | `409` | `尚有未結束訂單或爭議，請處理完成後再申請刪除帳號` | 刪帳檢核發現存在進行中訂單或未裁決爭議（`FR-024`） |

---

## 5. 安全與存取控制設計（Component & Interface Secure Design）

<!-- TODO: Commit 3 補齊密碼雜湊、Token 安全、auth.users Trigger 防改 Email、欄位權限隔離與雙 Client 分流 -->

`TBD`

---

## 6. 資料模型與持久化設計（Data Schema & Persistence）

<!-- TODO: Commit 3 補齊 users / email_verification_tokens DDL、auth.users Trigger 與 2 支原子 RPC -->

`TBD`

---

## 7. 需求追溯矩陣（Software Requirements Mapping）

<!-- TODO: Commit 3 補齊完整追溯矩陣 -->

`TBD`

---

## 8. 單元測試規劃（Unit Test Plan）

<!-- TODO: Commit 3 補齊 UT-ACC-01 ~ UT-ACC-14 測試案例 -->

`TBD`
