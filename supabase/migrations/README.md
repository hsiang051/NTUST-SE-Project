# Supabase Migrations 管理規範

本目錄存放所有 PostgreSQL Schema、索引、RLS Policy、原子 RPC 與 `pg_cron` 排程之 SQL Migration 檔案。

## 常用指令

```bash
# 啟動本地 Supabase（需先啟動 Docker）
pnpm db:start

# 查看本地 API URL、Studio、Mailpit 與金鑰
pnpm db:status

# 新增一筆空白 Migration
pnpm db:migration:new <migration_name>

# 重設本地資料庫並依序套用全部 Migrations + seed.sql
pnpm db:reset

# 依目前本地資料庫 Schema 原子產生 TypeScript 型別（建立資料表後使用）
pnpm db:types
```

[Nuxt](../../nuxt.config.ts) 已使用 [資料庫型別](../../shared/types/database.types.ts)。變更 Schema 後，先在本地套用遷移，再執行 `pnpm db:types` 並一併提交產生的型別。

`0000` 啟用兩表的 RLS。此時 `authenticated` 可查詢 `users`，但尚無可見列。`0001` 建立 `is_admin()` 後再加入本人與管理員的讀取政策。公開檔案透過唯讀的 `public_user_profiles` 取得，僅含 `id`、`nickname` 與 `average_rating`。

## Migration 相依順序（對齊 SDS §4.6）

各模組可以平行撰寫、測試與審查 Migration，也可以集中於單一 PR 交付。套用時依 [04_module_organization.md §4.6](../../docs/sds/architecture/04_module_organization.md#46-migration-相依順序) 由小至大執行。平行測試使用獨立 Supabase，載入待測檔案及其正式前置 Migration。整合驗收從空白 Supabase 依序重放全組檔案。

1. `0000_account_schema.sql`（Account）
2. `0001_baseline_security.sql`（Shared Infra + Account RLS）
3. `0002_audit_logs.sql`（Shared Infra）
4. `0003_system_settings.sql`（Admin）
5. `0004_immutable_auth_email.sql`（Account）
6. `0005_listing.sql`（Listing）
7. `0006_orders_and_shipments.sql` → `0007_order_rpcs.sql`（Order）
8. `0008_disputes_and_reviews.sql` → `0009_after_sales_rpcs.sql`（After-Sales）
9. `0010_account_lifecycle.sql`（Account）
10. `0011_cron_expiry.sql`（Shared Infra）
11. `0012_account_registration.sql`（Account 註冊交易）

§4.6 保留原始檔名、順序及主責。`0004`、`0008`、`0009` 分別沿用 [Account PR #61](https://github.com/hsiang051/NTUST-SE-Project/pull/61) 與 [After-Sales PR #63](https://github.com/hsiang051/NTUST-SE-Project/pull/63)。功能分支整合最新 main 後，使用共同基線與產生的型別完成應用層驗收。

### 資料庫初始設定

- Supabase 平台負責啟用 `pg_cron` 擴充套件。部署前確認目標專案已啟用 Supabase Cron。Supabase CLI 會以平台管理角色初始化擴充套件，隔離 PostgreSQL 測試容器採相同前置步驟。`0011` 安裝並啟用每 30 秒的訂單排程。
- `0003` 建立唯一的期限設定列，初始出貨、確認與評價期限分別為 72、72、336 小時。
- 首位管理員由有權限的部署人員透過 Supabase Auth 建立身分，完成對應的應用程式帳號建檔，再以同一 UUID 在部署操作中指定 `public.users.role = 'ADMIN'`。確認該列有效且未刪除後，後續授權由現任有效管理員經 `grant_user_admin` 執行。

## 安全檢核原則

- 所有業務表一律 `ENABLE ROW LEVEL SECURITY`，且不對 `anon` / `authenticated` 開放直接寫入 Policy。
- 所有核心寫入與特權 RPC 皆須明確執行：
  ```sql
  REVOKE EXECUTE ON FUNCTION public.<rpc_name>(...) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.<rpc_name>(...) TO service_role;
  ```
- 嚴禁在 Migration 或 `seed.sql` 中寫入任何真實密碼、API Key 或真實個人資料。
