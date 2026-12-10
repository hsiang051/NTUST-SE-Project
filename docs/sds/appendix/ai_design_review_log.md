# Appendix A｜AI Design Review Log

返回 [SDS 總覽](../README.md)。

原始審查由 OpenAI Codex 於 2026-12-08（Asia/Taipei）針對 `sds-v1.0`、`634e10f84bf77caca699343134af6eabf0c5ade9` 執行。團隊的採納決策以 GitHub Issue 人工留言為準。下表記載處置與設計位置，基線下的原始提示與完整回覆附於文末。

## 團隊人工決策

| 建議 | 人工決策 | 合併與結案狀態 | 理由與設計證據 |
| :--- | :--- | :--- | :--- |
| DR-01 自助刪帳 | [Accept · #22](https://github.com/hsiang051/NTUST-SE-Project/issues/22#issuecomment-7490316035) | PR #38 已合併（Issue 已結案） | 沿用集合鎖維持至少一位有效管理員。[Account SDS §6.3、§8](../modules/account/SDS_account.md) |
| DR-02 履約回傳 | [Accept · #23](https://github.com/hsiang051/NTUST-SE-Project/issues/23#issuecomment-7557726308) | PR #39 已合併（Issue 已結案） | 物流異動與回傳契約須一致，取貨缺物流列須回滾。[Order SDS §6.2、§8](../modules/order/SDS_order.md) |
| DR-03 Zod 版本 | [Accept · #24](https://github.com/hsiang051/NTUST-SE-Project/issues/24#issuecomment-7557813277) | PR #40 已合併（Issue 已結案） | 共用驗證採 Zod 4，保留原 HTTP 錯誤契約。[SOUP §5.1](../architecture/05_soup_and_critical_reqs.md) |
| DR-04 圖片分類 | [Reject · #25](https://github.com/hsiang051/NTUST-SE-Project/issues/25#issuecomment-7557868979) | 文案於 PR #40 同步釐清（Issue 已結案） | 保留單一證據圖欄位，管理員判斷證據是否充分。修正 SDS 的照片張數文案與驗證契約。[After-Sales SDS §3.1、§4.2](../modules/after-sales/SDS_after_sales.md) |
| DR-05 重寄交易 | [Accept · #26](https://github.com/hsiang051/NTUST-SE-Project/issues/26#issuecomment-7557944784) | PR #38 已合併（Issue 已結案） | 同一交易檢查狀態與冷卻、核發新 Token，避免重寄與驗證競態。[Account SDS §6.3、§8](../modules/account/SDS_account.md) |
| DR-06 逾期排程隔離 | [Reject · #27](https://github.com/hsiang051/NTUST-SE-Project/issues/27#issuecomment-7490413161) | 不納入 MVP，實作驗證 60 秒界線（Issue 已結案） | MVP 採批次原子交易，以回滾及早發現資料異常，實作再驗 60 秒界線。 |
| DR-07 證據版號 | [Reject · #28](https://github.com/hsiang051/NTUST-SE-Project/issues/28#issuecomment-7490427699) | 不納入 MVP（Issue 已結案） | MVP 保留目前裁決介面，證據版號與 If-Match 未採納。 |
| DR-08 證據簽章 | [Accept · #29](https://github.com/hsiang051/NTUST-SE-Project/issues/29#issuecomment-7558003389) | PR #40 已合併（Issue 已結案） | After-Sales 集中授權與簽章呼叫順序，Shared Infra 提供 Storage 操作。[After-Sales SDS §3.1、§5.2](../modules/after-sales/SDS_after_sales.md) |
| DR-09 個資查閱 | [Accept · #30](https://github.com/hsiang051/NTUST-SE-Project/issues/30#issuecomment-7558085950) | PR #39 已合併（Issue 已結案） | 分開遮罩詳情與查閱情境，顯式查閱等候稽核成功。[Admin SDS §3.3、§4.4](../modules/admin/SDS_admin.md) |
| DR-10 ISBN 正規化 | [Accept · #31](https://github.com/hsiang051/NTUST-SE-Project/issues/31#issuecomment-7490362351) | PR #33 已合併（Issue 已結案） | 單一純函式處理完整 ISBN，保留 Browse 片段搜尋。[既有 PR #33 與測試證據](https://github.com/hsiang051/NTUST-SE-Project/pull/33) |
| DR-11 平均評價 | [Accept · #32](https://github.com/hsiang051/NTUST-SE-Project/issues/32#issuecomment-7558207785) | PR #40 已合併（Issue 已結案） | PostgreSQL 持久化平均評價，公開讀取沿用存值；測試對準實際 RPC 與 Repository 映射。[After-Sales SDS §3.2、§8–9](../modules/after-sales/SDS_after_sales.md) |

## After-Sales 與共用契約修訂紀錄

修訂日期為 2026-12-10（Asia/Taipei）。OpenAI Codex 根據本輪目標與人工決策修改 SDS、UML、Mermaid、型別及測試規劃，執行驗證並準備 PR。本輪修訂已於 PR #40 完成審查並合併（Account、Order／Admin 與 DR-10 分別於 PR #38、PR #39、PR #33 合併）。Account 與 Order／Admin 的個別驗證隨各自 PR 保存。

- Mermaid 11.17.2 解析 26 個原始圖和 27 個內嵌圖，5 個更新圖與內嵌圖一致。本地 Markdown 連結及 GitHub 人工決策連結核對通過。
- 由 SDS 取出 After-Sales 與 Shared Infra 型別，TypeScript 5.9.3 嚴格型別檢查通過。直接執行摘出的 Zod 4.6.7 Schema 共 27 個斷言通過，涵蓋買家 0～11 張、重複及 trim 後重複路徑、賣家附件預設與數量、非法爭議原因與裁決、缺少星等的欄位與訊息。
- PGlite 0.3.16（PostgreSQL 17.5）執行 SDS 的評價 RPC 片段。四筆評價 `[4, 5, 5, 5]` 寫入後，最後一次 RPC 與公開檔案投影均為 `4.8`；無評價者維持 SQL `NULL`。同時核對 RPC 執行權。
- `main` 沒有可執行的測試套件。另於 #33 的 `aa7d8cc` 快照以 Node 22.14.0 執行既有 ISBN 驗證，`npm run typecheck` 通過，`npm test -- --reporter=verbose` 為 33/33 通過。
- 三組設計分支可獨立審查。#33 與本組在 [模組組織規範 §4.2](../architecture/04_module_organization.md) 的相鄰職責表列有文字衝突，整合時須保留 #33 的 `shared/utils` Repository 依賴以及本組移除 Policy 平均值計算的變更。兩項業務契約可並存。

正式驗證追蹤於 [#35 STS](https://github.com/hsiang051/NTUST-SE-Project/issues/35) 和 [#36 正式專案環境](https://github.com/hsiang051/NTUST-SE-Project/issues/36)，包括正式 lockfile、HTTP 欄位錯誤映射、拒絕時簽章器零呼叫、實際 Storage 授權、正式 migration 下的評價 RPC 與跨模組公開讀取。

### Antigravity 接手與最終驗證紀錄

2026-12-10（Asia/Taipei）由 Google Antigravity 接手交接紀錄並完成工作樹整併前核對：

- 核對 GitHub 遠端 `main`（`634e10f84bf77caca699343134af6eabf0c5ade9`）、既有 [PR #33](https://github.com/hsiang051/NTUST-SE-Project/pull/33) 與 #24／#25／#29／#32 最新人工決策，無新增變更或衝突決策；#25 維持拒絕決策僅作參照。
- 將最終候選稿移入獨立工作樹 `codex/sds-dr-after-sales` 後，重跑 `document-check.mjs`（Mermaid 11.17.2 解析 26 個原始圖與 27 個內嵌圖、After-Sales 5 個異動圖同步、219 個本地 Markdown 連結／錨點與 GitHub 連結檢查）、`sql-check.mjs`（PGlite 0.3.16 / PostgreSQL 17.5）、`tsc --strict`（TypeScript 5.9.3）、`schema-check.cjs`（Zod 4.6.7 共 27 項斷言）及 PR #33 `aa7d8cc` 快照的 `npm run typecheck` 與 Vitest 33/33，全部通過。
- 完成含 Account、Order／Admin、After-Sales 與 PR #33 的最終四分支合併演練及工作樹 `git diff --check`，再次確認僅 [模組組織規範 §4.2](../architecture/04_module_organization.md) 與 PR #33 存在相鄰表列文字衝突，且可依既定方案同時保留兩側契約。

## 原始提示與完整審查輸出

下列紀錄按原樣收錄，末段敘述為原始審查當時狀態。

```text
審查基線 Commit SHA
634e10f84bf77caca699343134af6eabf0c5ade9

===== 完整原始 Prompt =====

以 `sds-v1.0` Git Tag 作為固定設計基線，進行獨立的 AI-assisted Design Review。

## 審查範圍

完整閱讀 SRS、UML、SDS 系統架構、七大模組細部設計、類別圖及現有程式碼（若有）。



針對以下軟體設計原則進行審查：

- Coupling（耦合度）
- Cohesion（內聚力）
- Information Hiding（資訊隱藏）
- SOLID

## 審查要求

提出至少 8 項具體且有實質影響的設計改善建議，每項包含：

1. Element：涉及的模組、類別、介面或方法。
2. Principle：違反或可能違反的設計原則。
3. Problem：問題及其對正確性、可維護性或可測試性的具體影響。
4. Proposed Change：具體且可執行的改善方案。
5. Unit Test：能夠偵測此問題或防止回歸的 Vitest 單元測試案例。
6. Evidence：對應的文件路徑、章節或程式碼位置。
7. Trade-off：採用此建議的成本、限制及可能的副作用。

遵循 KISS、YAGNI，充分考量本專案的規模、需求及既有人工設計決策。不為了套用設計原則而引入不必要的抽象層。



區分實際設計缺陷、潛在風險及可選的設計改善，不將所有建議視為必須修正的問題。

## GitHub 工作流程

- 先完整輸出審查結果，供團隊確認。
- 經我確認後，將每項建議建立為獨立 GitHub Issue，標題使用 `[Design Review]` 前綴。
- 使用 `ai-review` Label，並建立 `decision:accepted`、`decision:rejected` Labels 供後續人工決策使用。
- 所有建議初始狀態均為 Open，不自行指派、接受、拒絕或關閉 Issue。
- 保留完整原始 Prompt、未刪減的 AI 審查輸出及審查基線 Commit SHA，以供後續審查紀錄彙整。

## 限制

本次僅擔任設計審查者（Reviewer），不是設計者或實作者。



不得直接修改 SRS、SDS、UML 或程式碼，不得自行落實改善建議，也不得代替團隊做出 Accept／Reject 決策。



所有設計改善均須經人工確認後，才進入後續修改與驗證階段。

===== 完整 AI 審查輸出 =====

# AI-assisted Design Review｜`sds-v1.0`

## 審查基線與範圍

**固定基線**為 `sds-v1.0` → `634e10f84bf77caca699343134af6eabf0c5ade9`。審查日期為 2026-12-08（Asia/Taipei），審查工具為 OpenAI Codex。專案證據連結均指向該 Commit。[基線 Commit](https://github.com/hsiang051/NTUST-SE-Project/commit/634e10f84bf77caca699343134af6eabf0c5ade9)

已閱讀 SRS v1.0、UML v1.2、SDS 架構與七大模組細部設計、系統與模組類別圖、狀態圖及循序圖，並核對 Part A 人工決議。基線共 48 個追蹤檔案，包含 22 份 Markdown 與 26 份 Mermaid，沒有應用程式碼、Migration 檔或 Vitest 專案。下列 TypeScript 與 SQL 證據來自 SDS 內嵌片段，Vitest 欄是待實作的案例規格。

**共 11 項建議，4 項實際設計缺陷、5 項潛在風險、2 項可選改善。** 我會優先請團隊看 DR-01 與 DR-02，兩項分別可能阻斷管理後台與核心履約流程。審查沿用模組化單體、主責 RPC 原子提交、既有公開投影，以及已核定的歷史帳號保留、二元裁決和 ISBN 版次政策。分類是審查判斷，各項決策均待團隊確認。[架構 DD-02～DD-05](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/architecture/03_design_decisions.md#L37) · [Part A 人工決議](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/appendix/part_a_integration_log.md#L11)

## 實際設計缺陷

### DR-01｜自助刪帳須保留最後一位有效管理員

- **Element** — Account `requestAccountDeletion`、`delete_user_account_data`，以及 Admin 的停用、恢復與管理員指定交易。
- **Principle** — Cohesion、SOLID／SRP。有效管理員集合的存續規則分散在兩條帳號生命週期路徑。
- **Problem** — 後台停用會檢查有效管理員人數，自助刪帳只檢查未結交易與爭議。最後一位有效管理員符合一般刪帳條件時，可依現行設計清除自己的有效身分，後台裁決、角色指定及期限調整隨即失去操作人。Part A 已明記留待 Part B。
- **Proposed Change** — 讓刪帳 RPC 先取得 Admin §6.3 既有的管理員集合交易鎖，再鎖使用者列。若刪除目標為有效管理員，於同一交易重算剩餘人數。剩餘為零時回 `409`，在下架、去識別化或刪除 Auth 憑證前停止。
- **Unit Test（Vitest）** — Fake Account Repository 回報最後一位管理員限制，斷言 Service 回 `409`，且 `deleteAuthUser` 與成功回應均未觸發。另以 PostgreSQL 驗證只剩兩位時，一位自助刪帳與另一位停用同時發生，提交後仍至少有一位有效管理員。
- **Trade-off** — 共用鎖會序列化少量帳號管理操作。最後一位管理員須先指定另一位有效管理員，才可完成自助刪帳。
- **Evidence** — [Account §6.3–6.4](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/account/SDS_account.md#L635) · [Admin §6.3](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/admin/SDS_admin.md#L448) · [Part A 後續驗證](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/appendix/part_a_integration_log.md#L49)

### DR-02｜出貨與取貨的 RPC 回傳須帶齊物流明細

- **Element** — Order `ship_order_atomic`、`mark_order_picked_up_atomic`、`SupabaseOrderRepository`、`OrderDetailDto.shipment`。
- **Principle** — Information Hiding、Coupling。Repository 的回傳契約應封裝訂單與物流的跨表組裝。
- **Problem** — 兩個 HTTP 操作均承諾回 `OrderDetailDto`。SDS 的兩支 RPC 各自寫入 `shipments`，卻只回傳 `public.orders`。該列無法提供物流方式、單號、物流狀態與取貨時間。照目前簽章串接，成功回應可能缺少物流明細，或由不同呼叫端各自補查。
- **Proposed Change** — 兩支 RPC 都在同一交易回傳明列欄位的訂單與物流結果，用 `RETURNING` 取得本次異動的物流列。取貨若未更新到物流列，整筆交易回滾。由 Order Repository 與既有投影邏輯組裝回應，按照呼叫者和目標狀態套用收件資訊規則。
- **Unit Test（Vitest）** — 實例化真實 Repository，注入 Fake RPC Client。出貨結果含 `SHIPPED`、物流方式及單號，取貨結果含 `DELIVERED` 及固定 `pickedUpAt`。斷言兩種 DTO 的 `shipment` 完整，且缺物流資料時無法映射成 200 成功結果。
- **Trade-off** — 需要同步調整兩支 RPC 回傳型別與 Repository 映射。每次回應多傳一筆流程已需要的物流資料。
- **Evidence** — [Order §4.1 API 回應](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/order/SDS_order.md#L487) · [Order §4.3 DTO](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/order/SDS_order.md#L610) · [Order §6.2 出貨與取貨 RPC](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/order/SDS_order.md#L1036)

### DR-03｜統一 Zod 主版本與爭議 Schema 的組合順序

- **Element** — After-Sales `EvidencePathsSchema`、`CreateDisputeSchema`、`SellerDisputeResponseSchema`、`CreateReviewSchema`，以及架構 SOUP 清冊。
- **Principle** — Coupling、Cohesion。外部函式庫版本相容性應在共用驗證邊界內解決。
- **Problem** — 清冊允許 Zod 3 或 4。證據路徑陣列先呼叫 `.refine()` 再接 `.min()` 或 `.max()`，在 Zod 3 會因回傳 `ZodEffects` 而失敗。改用 Zod 4 後，片段仍使用該版已移除的 `errorMap`、`required_error` 選項。因此設計片段依任一列出的主版本直接實作，都有明確的不相容處。
- **Proposed Change** — 初始化時選定一個主版本並用 lockfile 固定解析版本。先建立一般陣列 Schema，依買方／賣方各自套用長度限制，再做去重檢核。依選定版本調整錯誤選項，維持既有 HTTP 錯誤契約。
- **Unit Test（Vitest）** — 直接匯入實際 Schema，參數化驗證買方 1–10 張通過、0 或 11 張及重複路徑拒絕，賣方省略附件得到 `[]`。另驗證漏填星等映射為約定的欄位錯誤。
- **Trade-off** — 團隊需統一開發與 CI 的 Zod 版本。未來升級主版本時需重跑共用表單與錯誤映射測試。
- **Evidence** — [SOUP §5.1 Zod](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/architecture/05_soup_and_critical_reqs.md#L20) · [After-Sales §4.2](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L428) · [Zod 4 refinements](https://zod.dev/v4#refinements-live-inside-schemas) · [Zod 4 錯誤訊息遷移](https://zod.dev/v4/changelog#error-customization)

### DR-04｜爭議契約須能表達至少一張書況照片

- **Element** — After-Sales `CreateDisputeSchema`、`DisputeService.raiseDispute`、`create_dispute_atomic` 的買方證據輸入。
- **Principle** — Cohesion、Information Hiding。爭議的證據規則應由主責模組表達，檔案驗證只處理技術屬性。
- **Problem** — SRS 要求買方附照片，SDS §3.1 更明示至少一張書況照片，外部對話截圖則可附加。目前只收一組 `evidencePhotoPaths`，SQL 只檢查陣列筆數。僅提交一張對話截圖就能滿足資料契約，管理員可能收到缺少書況照片的案件。
- **Proposed Change** — 買方建立爭議時分開收 `conditionPhotoPaths` 與選填的 `conversationScreenshotPaths`，在 After-Sales 檢查前者至少一張、總數上限及跨組去重。共用上傳仍負責格式、歸屬與存在性，案件保留附件類別供人工判讀。
- **Unit Test（Vitest）** — 同一筆有效待確認收貨訂單，只有截圖時斷言 `VALIDATION_ERROR` 且未呼叫建立 RPC。加入一張已查驗的書況照片後可送出，並斷言 Repository 收到兩組正確分類的路徑。
- **Trade-off** — 表單、DTO 和持久化契約需增加分類。分類由提交者聲明，內容真實性仍由管理員判斷。
- **Evidence** — [SRS §3.1 FR-017～FR-018](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/SRS.md#L82) · [After-Sales §3.1 舉證流程](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L299) · [After-Sales §4.2 單一陣列](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L428) · [After-Sales §6.1 資料表](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L627)

## 潛在風險

### DR-05｜將驗證信重寄冷卻與 Token 換發合併為同一交易

- **Element** — Account `resendVerification`、`findLatestTokenCreatedAt`、`replaceVerificationToken`、`consume_email_verification_token`。
- **Principle** — Coupling、Cohesion。冷卻、帳號狀態及 Token 換發是同一命令的前置條件與結果。
- **Problem** — 重寄流程分開查最近一次核發時間及換發 Token。若兩個請求都讀到同一筆已過冷卻的資料，可能各自寄出一封信，且先收到的連結已被下一次換發作廢。正在完成驗證的帳號也可能同時通過重寄的舊狀態檢查。
- **Proposed Change** — 以單一 Account RPC 先鎖帳號，再重查有效狀態、驗證旗標與最近核發時間。允許換發時，在同一交易作廢舊 Token 並寫入新雜湊。提交後由 Service 寄信，沿用帳號先於 Token 的鎖序。
- **Unit Test（Vitest）** — Fake 換發 RPC 對兩個並行 Service 呼叫分別回成功及冷卻 `409`。斷言成功者只寄一次，拒絕者未寄信。另用 PostgreSQL 重疊兩次重寄交易，驗證只有一筆新 Token 生效。
- **Trade-off** — 同一帳號的重寄會序列化。寄信故障依現有冷卻與重試流程處理，核發交易不涵蓋外部郵件傳送。
- **Evidence** — [Account §3.1 重寄流程](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/account/SDS_account.md#L268) · [Account §6.3 Token 鎖序](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/account/SDS_account.md#L580) · [Account 類別圖](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/account/account_class_diagram.mmd#L42)

### DR-06｜限制逾期排程中單筆異常的影響範圍

- **Element** — Shared Infra `process_expired_orders()`，以及 Order 的逾期取消、逾期完成與刊登聯動。
- **Principle** — Coupling、Cohesion。每筆訂單及其刊登需要原子一致，互不相關的訂單應能獨立結轉。
- **Problem** — 排程在同一交易更新整批到期訂單。若其中一筆遇到刊登狀態不符，筆數不一致會拋例外並回滾，也可能撤銷同輪先完成的另一類結轉。若異常持續，其他正常訂單可能一再逾越 60 秒要求。風險出現在資料異常或未來有其他寫入路徑時。
- **Proposed Change** — 保留一支排程入口。讓每筆訂單在同一個內層交易區塊更新訂單與刊登，只隔離明確可辨認的單筆資料異常，記錄訂單 ID 及錯誤類別後繼續。設定列缺失等全域錯誤由整次排程回報。以 MVP 資料量驗證 60 秒界線。
- **Unit Test（Vitest）** — 用隔離的 PostgreSQL fixture 測單一 SQL 函式，不啟動 `pg_cron`。放入一筆刊登狀態異常的待出貨訂單、一筆正常待出貨與一筆正常待確認訂單。執行一輪後，斷言僅異常訂單保留原狀，兩筆正常訂單及刊登正確結轉。另以實際排程驗證時限。
- **Trade-off** — 單筆例外區塊與錯誤紀錄增加 SQL 複雜度及少量執行成本。團隊需要能查到並處理被略過的訂單。
- **Evidence** — [Shared Infra §6.3 批次結轉](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/shared-infra/SDS_shared_infra.md#L752) · [SRS §4 BR-003、BR-005 與 60 秒界線](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/SRS.md#L100) · [PostgreSQL 15 交易與例外區塊](https://www.postgresql.org/docs/15/plpgsql-transactions.html)

### DR-07｜裁決須能確認管理員審閱的證據版本

- **Element** — After-Sales `respond_dispute_atomic`、`adjudicate_dispute_atomic`，以及 Admin 爭議詳情與裁決端點。
- **Principle** — Coupling、Information Hiding。裁決所依據的證據版本，應由案件契約明確表達。
- **Problem** — 待裁決期間，賣方回應目前可覆寫文字及證據陣列。管理員讀取詳情後到送出裁決之前，內容可能已更新。裁決 RPC 可保證僅裁決一次，但它只核對案件狀態，無法確認管理員看過裁決時的證據。
- **Proposed Change** — 爭議詳情提供單一證據修訂版號，賣方回應提交時在同一交易遞增。裁決請求用 `If-Match` 傳回該版號，RPC 在鎖定爭議列後比對，版本不同則回 `412 Precondition Failed`，要求重新審閱。裁決 body 仍僅含團隊核定的 `ruling`。
- **Unit Test（Vitest）** — 管理員送出版本 1，Fake 裁決 RPC 回報當前已是版本 2。斷言 Service 傳入版本 1、回 `412` 並請前端重載，成功回應尚未發出。版本相符時正常委派一次。以 DB 測試補驗舊版請求未寫入裁決或稽核。
- **Trade-off** — 需更新詳情、裁決端點與前端重載流程。若團隊選擇待裁決期間只准提交一次賣方回應，應先確認該限制能否取代版本檢核。
- **Evidence** — [After-Sales §6.2 回應覆寫](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L783) · [After-Sales §6.2 裁決前置檢查](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L860) · [Admin §3.4 審閱與裁決](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/admin/SDS_admin.md#L141) · [Part A 裁決欄位決議](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/appendix/part_a_integration_log.md#L18)

### DR-08｜由售後模組封裝證據授權與簽發的先後順序

- **Element** — After-Sales `DisputeService.authorizeEvidenceAccess`、Shared Infra `ImageUploadService.getEvidenceSignedUrl`、`GET /api/uploads/signed-url`。
- **Principle** — Coupling、Cohesion、SOLID／DIP。案件授權由業務模組主責，Storage 簽章由基礎設施提供。
- **Problem** — Shared Infra §4.1 指定路由先委派 After-Sales 驗權，§4.2 同時公開接收 actor 與案件 ID 的基礎設施簽章方法。若簽章方法自行驗權，Shared Infra 會反向依賴已依賴它的 After-Sales。若由呼叫端自行記住兩步順序，參與者與後台入口的規則容易分歧。
- **Proposed Change** — 保留現有 HTTP 路徑，由路由直接委派 After-Sales 的單一公開用例。用例驗證有效角色、案件關聯及路徑後，呼叫注入的既有 Storage 簽章能力，固定私有桶及 300 秒效期。Shared Infra 專責圖片與 Storage 操作。
- **Unit Test（Vitest）** — Fake 爭議 Repository 分別提供本案及非本案附件。合法角色查本案附件時簽章器只被呼叫一次並帶入固定效期。角色或案件關聯不符時回 `403`，且簽章器呼叫次數為零。
- **Trade-off** — 需調整路由委派和服務注入。未來若有其他私有附件，可重用簽章能力，其存取規則仍由各自的業務用例決定。
- **Evidence** — [Shared Infra §4.1 路由分工](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/shared-infra/SDS_shared_infra.md#L389) · [Shared Infra §4.2 公開簽章方法](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/shared-infra/SDS_shared_infra.md#L487) · [After-Sales §5.2 案件白名單](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L602)

### DR-09｜將後台訂單詳情與顯式收件資訊查閱拆成兩個契約

- **Element** — Admin `viewRecipientPii`、Order `getOrderDetailForAdmin(actor, orderId, includeRecipientPii, auditNote?)`、`AuditLogService.record`。
- **Principle** — Information Hiding、SOLID／ISP。一般詳情呼叫端只應取得固定遮罩的資料，顯式查閱應要求查閱情境。
- **Problem** — 目前普通詳情與敏感查閱共用回傳含收件資訊可能性的 DTO，靠布林參數切換，稽核備註又可省略。現有路由已有稽核與遮罩規則，但當新的內部呼叫端誤用參數時，型別無法保證查閱情境完整，也可能把含個資的結果接到普通詳情流程。
- **Proposed Change** — Order 提供固定回 `MaskedOrderDetail` 的後台詳情方法，以及只回 `RecipientPiiDto` 的顯式查閱方法。後者只接受由 Admin 伺服器流程核對的訂單／爭議情境，由 Order 產生稽核備註並等待稽核成功才交付資料。沿用目前兩支 HTTP 路由。
- **Unit Test（Vitest）** — 普通詳情只呼叫安全欄位查詢，斷言敏感欄位查詢與稽核皆未觸發。顯式查閱時令 Fake Audit Service 失敗，斷言回 `500` 且回應無收件欄位。成功時只回 `RecipientPiiDto` 並寫入一筆帶情境的稽核。
- **Trade-off** — 多一個 Order 方法與兩份明確回傳契約。現有 Admin 委派與測試要同步調整，底層安全欄位查詢仍可共用。
- **Evidence** — [Admin §3.3 查閱情境](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/admin/SDS_admin.md#L134) · [Admin §4.4 跨模組介面](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/admin/SDS_admin.md#L324) · [Order §4.3 旗標簽章](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/order/SDS_order.md#L676) · [SRS §5 NFR-006、NFR-009](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/SRS.md#L148)

## 可選的設計改善

### DR-10｜共用完整 ISBN 的正規化，保留 Browse 的片段查詢

- **Element** — Listing `IsbnLookupSchema`／`BookInputSchema`、Browse `SupabaseBrowseRepository`、Shared Infra `ExternalBookClient`。
- **Principle** — Cohesion、Coupling、SOLID／SRP。ISBN 格式與校驗規則有單一來源，各用例自行決定何時套用。
- **Problem** — 建檔、外部查詢與瀏覽搜尋都描述完整 ISBN 的正規化或校驗。若等價 ISBN-10／13 的轉換各自實作，可能出現刊登能建立、以原 ISBN 卻找不到的情況。Browse 同時允許片段與非 ISBN 字面搜尋，直接套用嚴格建檔驗證會縮減搜尋需求。
- **Proposed Change** — 在 `shared/` 放一個純函式，處理完整 ISBN 的分隔符、校驗碼及 ISBN-10 → ISBN-13。Listing 採其輸出作儲存鍵，Browse 僅在成功辨識完整 ISBN 時加查等價鍵，原詞與片段條件照舊。外部 Adapter 依供應商契約處理查詢參數。
- **Unit Test（Vitest）** — 同一組 fixture 包含合法 ISBN-10 `0-8044-2957-X`、等價的 ISBN-13 `9780804429573`、錯誤校驗及部分數字。斷言有效完整值產生相同儲存鍵，Browse 仍保留部分數字與錯校驗輸入的字面搜尋。
- **Trade-off** — 需統一三處對完整 ISBN 的呼叫方式，並明定供應商所需格式。若實作已共用同一函式，補上跨用例的 fixture 即可。版次衝突與無 ISBN 建檔沿用人工決議。
- **Evidence** — [Listing §3.2 ISBN 與版次](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/listing/SDS_listing.md#L163) · [Browse §3.1 字面與 ISBN 比對](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/browse/SDS_browse.md#L114) · [Shared Infra §3.3 供應商查詢](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/shared-infra/SDS_shared_infra.md#L366)

### DR-11｜讓評價測試覆蓋實際寫入與公開的平均值

- **Element** — After-Sales `AfterSalesPolicy.calculateRoundedAverageRating`、`submit_review_atomic`、`ReviewService`。
- **Principle** — Cohesion、SOLID／SRP。平均評價的計算與保存應由同一條生產路徑掌握。
- **Problem** — 基線同時描述 TypeScript 四捨五入函式與 PostgreSQL 的 `ROUND(AVG(...), 1)`。實際寫入公開評價的流程走 SQL，而現有 `UT-AFS-14` 只測 TypeScript 公式。該測試可以通過，即使 SQL 計算或公開回傳的平均值後來出現偏差。
- **Proposed Change** — 保留 SQL 交易內重算及 Account／Browse 既有公開欄位。若 TypeScript 函式沒有實際呼叫端，省去重複公式。把 `[4, 5, 5, 5] → 4.8` 移到 SQL 回歸測試，並測公開讀取沿用持久化結果。
- **Unit Test（Vitest）** — Fake Repository 回 `averageRating: 4.8` 與一頁只有一筆 5 星的評價。斷言 `ReviewService.listReviewsForUser` 仍回 4.8，且無評價時保留 `null`。另以 PostgreSQL 驗證 4.75 由真實寫入 RPC 四捨五入成 4.8。
- **Trade-off** — 平均值公式的直接回歸依賴資料庫測試，執行成本高於純 TypeScript 測試。純單元測試仍可快速驗證公開讀取的映射。
- **Evidence** — [After-Sales §3.2 兩個計算點](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L376) · [After-Sales §6.2 實際寫入](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L980) · [After-Sales §8 UT-AFS-14](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/after-sales/SDS_after_sales.md#L1054) · [Browse §3.2 公開評價讀取](https://github.com/hsiang051/NTUST-SE-Project/blob/634e10f84bf77caca699343134af6eabf0c5ade9/docs/sds/modules/browse/SDS_browse.md#L124)

## 紀錄與確認

原始 Prompt、完整報告及基線 SHA 已保存在工作區獨立的純文字紀錄。本輪工作區唯一新增項目為審查紀錄。GitHub 等待你的確認。收到你的確認後，我會依 `DR-01` 至 `DR-11` 逐項建立標題以 `[Design Review]` 開頭的 Open Issue，套用 `ai-review`，並建立 `decision:accepted`、`decision:rejected` 供人工決策。Issue 維持未指派，兩個決策標籤由團隊後續使用。

```
