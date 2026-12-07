# HW5 Part A 整合紀錄

| 項目 | 紀錄 |
| :--- | :--- |
| 日期 | 2026-12-07（Asia/Taipei） |
| 任務 | [Issue #20](https://github.com/hsiang051/NTUST-SE-Project/issues/20) |
| 整合起點 | 遠端 `main` 的 `fe154c4b8a96a1ae552906f686a44ff1bdb20200`，分支 `docs/sds-part-a-baseline` |
| 依據 | [SRS v1.0](../../../SRS.md)、[UML 模型](../../uml/UML_DIAGRAMS.md)、[SDS v1.0](../README.md) 及下列原始協作紀錄 |
| AI 工具與用途 | OpenAI Codex。讀取 Issue、需求、架構與七份模組規格，比對跨模組契約，提出選項，依人工答覆整合文件與 Mermaid，執行文件驗證。 |

## 人工決議

決策來源為使用者在 Issue #20 的 Codex 對話。使用者先確認裁決欄位，後續明確選擇 `1A、3B`，並指示「版次有衝突就先擋下，確認是舊資料填錯再由團隊更正」。

| 決議 | Part A 契約 | 文件 |
| :--- | :--- | :--- |
| 1A　刪帳後的歷史資料 | 刪除登入憑證、清除站內帳號 Email，保留去識別化的 `public.users` 帳號列。既有刊登、訂單、爭議、評價與稽核保留關聯。歷史賣家及評價署名顯示「已刪除使用者」。 | [Account](../modules/account/SDS_account.md)、[Listing](../modules/listing/SDS_listing.md) |
| 2A　裁決欄位 | 管理端只送二元裁決 `ruling`，提交後回 204。裁決與其稽核同交易，稽核備註由系統依結果產生。 | [Admin](../modules/admin/SDS_admin.md)、[After-Sales](../modules/after-sales/SDS_after_sales.md) |
| 3B　共用書目版次 | 同 ISBN 的既有版次空白時，在建立刊登交易內補填。不同非空版次回 409。確認舊資料填錯後由團隊更正，既有訂單保留成立時的快照。 | [Listing](../modules/listing/SDS_listing.md) |

前序決議保留於原始紀錄。Browse 的在售唯讀投影、無在售時詳情 404、公開照片網址語意與停用下架依 Browse 的人工決議。強制下架後重上架、管理異動與稽核原子提交、角色指定及一般證據審閱的稽核範圍依 Admin 的人工決議。共用圖片查驗依 [PR #13 討論](https://github.com/hsiang051/NTUST-SE-Project/pull/13#issuecomment-7482577718)。

## 原始 Part A AI 協作紀錄

| 模組 | 原始來源 |
| :--- | :--- |
| Shared Infra | [Issue #6](https://github.com/hsiang051/NTUST-SE-Project/issues/6)、[PR #13 與查驗介面討論](https://github.com/hsiang051/NTUST-SE-Project/pull/13) |
| Account | [Issue #7](https://github.com/hsiang051/NTUST-SE-Project/issues/7)、[PR #14](https://github.com/hsiang051/NTUST-SE-Project/pull/14) |
| Order | [Issue #10](https://github.com/hsiang051/NTUST-SE-Project/issues/10)、[PR #15](https://github.com/hsiang051/NTUST-SE-Project/pull/15) |
| Listing | [AI Usage Log](../modules/listing/listing_ai_usage_log.md)、[PR #16](https://github.com/hsiang051/NTUST-SE-Project/pull/16) |
| Browse | [AI Usage Log](../modules/browse/browse_ai_usage_log.md)、[PR #17](https://github.com/hsiang051/NTUST-SE-Project/pull/17) |
| After-Sales | [Issue #11](https://github.com/hsiang051/NTUST-SE-Project/issues/11)、[PR #18](https://github.com/hsiang051/NTUST-SE-Project/pull/18) |
| Admin | [AI Usage Log](../modules/admin/admin_ai_usage_log.md)、[PR #19](https://github.com/hsiang051/NTUST-SE-Project/pull/19) |

## 已整合的跨模組契約

- Listing 負責書目、刊登、照片及公開在售投影。Account 負責帳號、公開檔案及停用、刪帳交易。需要同時鎖定多個帳號時使用 UUID 順序，再取得業務資料列鎖。
- Order 管理正常履約與狀態轉移規則。After-Sales 與排程依相同訂單與刊登狀態執行原子轉移。操作是否逾期採伺服器接收時間，階段開始交易使用 Admin 當時已提交的期限設定。
- Shared Infra 維護稽核表、交易內追加及後台受限查詢。Order 在顯式收件資訊查閱回應前完成稽核。公開評價透過唯讀投影提供，訂單關聯欄位留在參與者查詢。
- 共同介面的 REST 路徑、共用錯誤結構、圖片路徑與簽章、Migration 相依順序依各主責文件對齊。

## 文件驗證

- 28 項功能需求中，25 項 MVP 功能、13 項業務規則與 10 項非功能需求均對應七份模組的設計及驗證方式。3 項排除功能保留於總覽。Part A 必填章節已填寫。
- 205 處相對連結通過路徑及適用的標題／行號檢查。
- 26 份 Mermaid 原始檔與 Markdown 內嵌內容逐位元組一致。全部使用本機 Mermaid 渲染器與無頭 Chrome 離線產出非空 SVG。
- `git diff --check` 通過。驗證範圍為文件與圖檔。

## 後續驗證與 Part B

- 實作時驗證 PostgreSQL Migration 順序、PostgREST 投影與關聯、欄位授權、JWT 角色與 Auth Email Trigger。以併發情境驗證刪帳與下單競爭、書目版次補填、稽核失敗回滾，以及排程能否在 60 秒內完成結轉。
- 實作時驗證 Supabase Auth 刪除失敗後的維運重試、Storage 短效簽章與照片公開性，以及展示用手機和電腦流程。未附掛上傳物件的清理時機依實作驗證處理。
- 最後一位有效管理員的自助刪帳保護依前序人工決議排在 Part B。Part B 的設計品質審查、人工 Accept／Reject 與測試證據使用 [AI Design Review Log](./ai_design_review_log.md)。本次驗證為文件與圖檔。
