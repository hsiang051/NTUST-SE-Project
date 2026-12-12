# Supabase 本地環境與資料庫資產

本目錄保存 NTUST-SE-Project 的本地 Supabase 設定、SQL Migrations 與開發用 Seed 範本。請透過專案根目錄的 `pnpm db:*` 指令操作（已鎖定 `supabase` CLI 於 `devDependencies`）。

## 目錄內容

- [`config.jsonc`](./config.jsonc)：本地 Supabase 組態（PostgreSQL 17、`auth.email.enable_confirmations = false`、Mailpit SMTP `54325`、Storage 5MiB 上限與 `listing-photos`／`dispute-evidence` Buckets）。
- [`migrations/`](./migrations/README.md)：SQL Migrations 管理規範與 SDS §4.6 相依順序說明。
- [`seed.sql`](./seed.sql)：`pnpm db:reset` 後執行的本地測試資料範本（嚴禁提交真實密碼、金鑰或個資）。

## 常用指令

```bash
pnpm db:start                 # 啟動本地 Supabase（需先啟動 Docker）
pnpm db:status                # 檢視本地 API URL、Studio、Mailpit 與金鑰
pnpm db:migration:new <name>  # 建立新 Migration
pnpm db:reset                 # 重設資料庫並套用全部 Migrations + seed.sql
pnpm db:types                 # 依本地 Schema 產生 shared/types/database.types.ts
pnpm db:stop                  # 停止本地容器
```
