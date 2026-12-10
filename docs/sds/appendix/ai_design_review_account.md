# AI Design Review 設計修訂｜Account

修訂日期為 2026-12-10（Asia/Taipei），共同基準為 `634e10f84bf77caca699343134af6eabf0c5ade9`。團隊先於 GitHub 確認決策，OpenAI Codex 依人工決策核對 SRS、修改 SDS 與 Mermaid、執行檢查並準備 PR。本組修訂已於 PR #38 完成審查並合併至 `main`。

| 項目 | 人工決策與修訂 |
| :--- | :--- |
| DR-01 | 自助刪帳沿用停用、恢復及指定管理員的集合鎖。最後一位有效管理員在任何刪帳異動前回 409。[#22 人工決策](https://github.com/hsiang051/NTUST-SE-Project/issues/22#issuecomment-7490316035) |
| DR-05 | 以鎖後的實際時間，在同一 RPC 判斷冷卻並換發 Token。Service 等提交後寄信。[#26 人工決策](https://github.com/hsiang051/NTUST-SE-Project/issues/26#issuecomment-7557944784) |

[Account SDS](../modules/account/SDS_account.md) · [Admin 交易契約](../modules/admin/SDS_admin.md#63-跨模組寫入與稽核交易契約)

## 實際驗證

- 以 Mermaid 11.17.2 解析 26 個原始圖和 27 個內嵌圖，Account 的 3 個更新圖與內嵌圖一致。本地 Markdown 連結、錨點與 GitHub 人工決策連結核對通過。
- 取出 SDS 的 Repository 介面，以 TypeScript 5.9.3 嚴格型別檢查通過。
- 以 PGlite 0.3.16（PostgreSQL 17.5）在暫存資料庫載入 SDS SQL 片段。實際確認最後一位有效管理員刪帳遭拒且刊登、Token 和帳號資料保留，另驗證有另一位有效管理員時可通過管理員檢核。序列執行換發、冷卻拒絕、舊 Token 拒絕、新 Token 消耗及已驗證後重寄拒絕，確認新 Token 效期 24 小時與必要執行權限。
- 與其餘兩組修訂及 PR #33 做 Git 合併演練，Account 改動無直接衝突。基準 `main` 沒有可執行的測試套件。另於 #33 的 `aa7d8cc` 快照用 Node 22.14.0 執行既有 ISBN 驗證，`npm run typecheck` 通過，`npm test -- --reporter=verbose` 為 33/33 通過。

## 正式實作驗證

`UT-ACC-06`、`UT-ACC-15` 及 `INT-ACC-01`、`INT-ACC-02` 納入 #35。待 #36 提供正式測試環境後驗證雙連線鎖序與競態、郵件提交邊界、Auth 憑證清理及部署權限。

## Antigravity 接手與最終驗證紀錄

2026-12-10（Asia/Taipei）由 Google Antigravity 接手交接紀錄並完成工作樹整併前核對：

- 核對 GitHub 遠端 `main`（`634e10f84bf77caca699343134af6eabf0c5ade9`）、既有 [PR #33](https://github.com/hsiang051/NTUST-SE-Project/pull/33) 與 #22／#26 最新人工決策，無新增變更或衝突決策。
- 將最終候選稿移入獨立工作樹 `codex/sds-dr-account` 後，重跑 `document-check.mjs`（Mermaid 11.17.2 解析 26 個原始圖與 27 個內嵌圖、Account 3 個異動圖同步、216 個本地 Markdown 連結／錨點與 GitHub 連結檢查）、`sql-check.mjs`（PGlite 0.3.16 / PostgreSQL 17.5）、`tsc --strict`（TypeScript 5.9.3）及 PR #33 `aa7d8cc` 快照的 `npm run typecheck` 與 Vitest 33/33，全部通過。
- 完成含 Account、Order／Admin、After-Sales 與 PR #33 的最終四分支合併演練及工作樹 `git diff --check`，確認無空白異常且無直接衝突。
