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

各業務模組實作時，請嚴格依照 [04_module_organization.md §4.6](../../docs/sds/architecture/04_module_organization.md#46-migration-相依順序) 的順序建立並合併 Migration，避免參照尚未建立的資料表或函式：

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

合併 `0004` 前，請先確認 `0001`、`0002`、`0003` 已依序合併。INT-ACC-03 的隔離測試只驗證 Account 與 GoTrue 的行為，正式環境仍需依上表完整遷移。

## 安全檢核原則

- 所有業務表一律 `ENABLE ROW LEVEL SECURITY`，且不對 `anon` / `authenticated` 開放直接寫入 Policy。
- 所有核心寫入與特權 RPC 皆須明確執行：
  ```sql
  REVOKE EXECUTE ON FUNCTION public.<rpc_name>(...) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.<rpc_name>(...) TO service_role;
  ```
- 嚴禁在 Migration 或 `seed.sql` 中寫入任何真實密碼、API Key 或真實個人資料。
