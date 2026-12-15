# 二手書交易平台軟體測試規格書（STS）

| 文件資訊 | 內容 |
| --- | --- |
| 專案與發布範圍 | NTUST-SE-Project · 二手書交易平台 MVP |
| 版本與日期 | v0.2 · 2026-12-12 |
| 依據 | [SRS v1.0](../SRS.md) 與 [SDS v1.1](../sds/README.md)，已同步 `main` 基準 `5d0322e`（含 #36 測試環境與 ADR-0001） |
| 狀態 | 規格審查追蹤於 [Issue #35](https://github.com/hsiang051/NTUST-SE-Project/issues/35)。本輪執行結果見 [#53 驗收證據](#issue-53-module-acceptance)。 |

**目錄**　[簡介](#intro) · [案例摘要](#summary) · [需求追溯](#trace) · [執行與判定](#execution) · [比較方法](#comparison) · [附錄 A 全案矩陣](#matrix) · [修訂](#changes) · [詞彙](#terms) · [參考文件](#references) · [簽核](#approvals)

<a id="intro"></a>

## 1. 簡介

本文件供組員審查預期行為、撰寫自動化測試與安排展示驗收。先從第 2 節選擇模組，或從附錄 A 的需求編號直接開啟案例。每個案例的操作、預期結果及 SRS 編號列在同一列，方便逐步核對。

### 1.1 系統概觀

平台讓個人賣家上架二手書，買家搜尋後下單，雙方以模擬物流履約。取貨後，買家可確認收貨或提出書況爭議。完成的訂單開放雙向評價。管理員負責帳號、刊登、訂單查閱、爭議裁決及期限設定。架構、信任邊界與情境圖沿用 [SDS 系統架構總覽](../sds/architecture/02_architecture_overview.md)。

依提供的 CMS Test Case Specification 範本分冊編排。總覽共用環境、判定及附錄，各分冊保留摘要、模組矩陣和逐案步驟。版本、相依性及限制在分冊前言統一說明，例外寫入個案前置條件。需求或設計變更時，連同受影響的步驟、矩陣、測試與修訂理由一併審查。

<a id="summary"></a>

## 2. 測試案例摘要

表 1　模組與案例數。各分冊第 2 節列出每個 ID、名稱、優先序及預定測試檔。

| 模組 | UT | INT | UI | E2E | 合計 | 詳細規格 |
| --- | --- | --- | --- | --- | --- | --- |
| 帳號與驗證 | 15 | 6 | 0 | 0 | 21 | [STS_account.md](./modules/account/STS_account.md) |
| 書籍與刊登管理 | 10 | 4 | 0 | 0 | 14 | [STS_listing.md](./modules/listing/STS_listing.md) |
| 瀏覽與搜尋 | 10 | 4 | 1 | 0 | 15 | [STS_browse.md](./modules/browse/STS_browse.md) |
| 交易與物流履約 | 20 | 5 | 0 | 0 | 25 | [STS_order.md](./modules/order/STS_order.md) |
| 售後爭議與評價 | 16 | 4 | 0 | 0 | 20 | [STS_after_sales.md](./modules/after-sales/STS_after_sales.md) |
| 後台管理 | 11 | 6 | 0 | 0 | 17 | [STS_admin.md](./modules/admin/STS_admin.md) |
| 跨模組共用基礎設施 | 16 | 6 | 0 | 2 | 24 | [STS_shared_infra.md](./modules/shared-infra/STS_shared_infra.md) |
| **全案** | 98 | 35 | 1 | 2 | 136 | — |

沿用 SDS 已編號的 113 個案例。新增的 21 個整合案例與 2 個端對端案例承接 [SDS §5.3](../sds/README.md) 的正式驗證項目。每個 ID 只計一次，參數組合及人工、AI 兩種實作不重複計數。

- **P0** 優先驗證交易、權限、資料完整性與關鍵失敗路徑。**P1** 接續驗證輸入、顯示與其他功能。兩者均須驗證，優先序只決定建議執行順序。
- **展示主線**　先走 [E2E-INF-01 上架到互評](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01)，再走 [E2E-INF-02 爭議裁決](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) 與 [UI-BRW-01 搜尋及篩選](./modules/browse/STS_browse.md#ui-brw-01)。三案各自建置資料。

<a id="trace"></a>

## 3. 測試案例與需求追溯

[附錄 A](#matrix) 收錄 **25 項功能需求、13 項業務規則、10 項非功能需求**。各分冊第 3 節列出該模組涵蓋的子集，各分冊第 4 節的步驟提供反向追溯。這是規格對應數，測試執行率、程式碼覆蓋率與變異測試成績須另以實際結果判定。

依 SRS §3.2 與 Q-003，FR-025 站內訊息、FR-026 收藏、FR-027 指定書籍上架通知保留原編號，排除於本次驗收。其他範圍沿用 SRS §2.2、§7.1，包括無實際付款及物流串接、無獨立檢舉與定期刪除機制。信箱唯讀、刪帳後歷史保留及禁止流程外操作仍須測試。

<a id="execution"></a>

## 4. 測試案例詳情與執行規則

### 4.1 自動化對應

正式案例編號沿用 SDS 的「層級－模組－流水號」，使用 `UT-*`、`INT-*`、`UI-*`、`E2E-*`。依[測試規範](../../tests/README.md)，正式測試檔的檔頭註解須逐案列出 `[SRS-ID][Case-ID]`，每個 `describe` 與 `it` 標題也須以相同格式開頭。若驗證多項需求，依序列出各需求，再接案例 ID。參數化測試另標明身分、狀態或輸入值。

例如 `UT-ORD-01` 的出貨步驟可標記為 `[FR-013][UT-ORD-01]`。初始化範例的 `INIT-UT-*` 與 `INIT-INT-*` 保留原編號，不列入 136 個正式案例。

表 2　驗證層級、環境及觀察方式

| 層級 | 自動化計畫 | 應核對的證據 |
| --- | --- | --- |
| UT 單元 | `tests/unit/<module>/` 直接測函式與 Schema，Service 注入可控制的 Repository、外部服務、時鐘替身 | 回傳值、例外代碼、參數、呼叫順序與次數。HTTP 狀態在此指錯誤映射契約 |
| INT 整合 | `tests/integration/<module>/` 使用 Vitest、`@nuxt/test-utils`、Nitro 路由與隔離服務 | HTTP 狀態、標頭、回應欄位、交易後查詢、權限及事件紀錄 |
| UI 介面 | 同整合目錄，在 Nuxt 環境掛載元件、輸入條件並觸發操作 | 自動核對欄位、內容與分頁事件，另在展示手機與電腦檢查版面 |
| E2E 端對端 | 同整合目錄，以 `@nuxt/test-utils` 串聯完整路由與頁面狀態。買家、賣家及管理員各用獨立 Session 與 Cookie，切換身分後重新讀取資料 | 自動核對各角色畫面狀態及資料庫終態。依 NFR-001、Q-020 另於展示手機與電腦走完全程 |

[Vitest 設定](../../vitest.config.ts) 將整合目錄的測試納入 `integration` 專案，使用 `nuxt` 環境及 `happy-dom`。E2E-INF-01、E2E-INF-02 沿用此環境，不新增瀏覽器測試套件。實機驗收另記操作與遮擋情形，DOM 斷言無法代替這項檢查。

[標準 CI](../../.github/workflows/ci.yml) 的 15 分鐘上限涵蓋整個驗證工作。依鎖檔安裝後依序執行 lint、typecheck、`pnpm test --coverage`（含 JUnit 報告）及 build。正式產物啟動檢查另於建置後執行。測試內不遞迴執行測試命令。

每案至少規劃一份自動化測試。依來源使用 `<target>.human.spec.ts` 或 `<target>.ai.spec.ts`，AI 起草後由人類改寫仍列入 AI。§4.4 的五案各備兩組。檔名表示預定位置，執行結果以測試報告為準。

### 4.2 前置條件、資料與相依性

1. **準備環境**。需要資料庫的案例須先在隔離的本地或 CI Supabase 套用 [SDS §4.6](../sds/architecture/04_module_organization.md) 規劃的 `0000` 至 `0011` 遷移。基準 `5d0322e` 的標準 CI 尚未啟動 Supabase，實作這些案例時須先備妥服務與測試資料。缺少環境依 §4.3 記為阻塞。依 [ADR-0001](../decisions/0001-pragmatic-hexagonal-vsa.md) 在時間、外部服務等邊界注入替身，真實交易、權限及排程仍須在實際服務驗證。
   - [INT-ACC-03](./modules/account/STS_account.md#int-acc-03) 常態驗證使用本地或 CI 的 GoTrue 與 PostgreSQL，無須託管憑證。部署時再於隔離的託管環境核對相同契約。
   - [INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03) 以正式簽章核對 300 秒效期，另以有效簽發且已過期的測試網址驗證真實 Storage 拒絕存取。
2. **建立資料**。預設會員已啟用且已驗證，買家、賣家、第三人和管理員用不同合成 UUID。按案例覆寫單一條件，其餘資料保持合法。測分支前重置資料與呼叫計數，明列連續操作的步驟保留前一步結果。各案不依賴其他案例執行順序。
3. **校時及競爭控制**。D 表示該階段已保存的截止時間。預設出貨、確認各 72 小時，評價 336 小時。以伺服器收到操作的時刻判定，等於 D 即逾期。介面以 Asia/Taipei 顯示。併發案例用不同連線及同步點控制鎖序，提交後從獨立連線查驗。排程時間以資料庫時鐘量測，逐筆檢查 60 秒上限。
4. **保護資料**。僅用合成資料、無個資的照片和模擬對話，測試憑證於執行環境提供。記錄案例 ID、版本、狀態碼、非敏感差異及耗時。禁止輸出密碼、權杖、私鑰、完整簽章網址、收件資料或真實個資。結束時釋放鎖、還原故障注入與時鐘、清理隔離測試資料。未附掛圖片依 SDS 保留供重試，不自訂正式清理期限。

### 4.3 通過、失敗及重測

- **通過**　每個步驟及所有列出的組合符合預期，拒絕時無未授權輸出或額外異動。流程如有指定補償或保留狀態，按該步驟核對。UI 與 E2E 另須實機確認主要操作沒有明顯錯位或遮擋，依 Q-020 不新增固定尺寸或效能門檻。
- **失敗**　任一斷言不符、未預期中斷、逾期結轉、部分提交或越權即判失敗。停止依賴該結果的步驟，保留去識別化差異，修正後重建相同資料並驗證相關案例。
- **阻塞或未執行**　缺環境、無法取得真實服務證據、測資錯誤、無法確定併發順序或時間精度不足，均須記明原因並重測。模擬結果、空測試集及僅建置成功均不能記為全案通過。

<a id="comparison"></a>

### 4.4 人工與 AI 測試比較基線

比較核心為 **Order 純領域規則**。兩組都實作下列五案，並量測相同的兩個完整來源檔。期限與個資規則共用 `order.policy.ts`，若只讓一組撰寫遮罩或查閱權案例，會影響該檔的比較結果。

| 來源檔（`server/modules/order/`） | 測試檔（`tests/unit/order/`） | 雙方共同案例 |
| --- | --- | --- |
| `order.state-machine.ts` | `order.state-machine.{human,ai}.spec.ts` | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01) 合法轉移、[UT-ORD-02](./modules/order/STS_order.md#ut-ord-02) 拒絕非法轉移 |
| `order.policy.ts` | `order.policy.{human,ai}.spec.ts` | [UT-ORD-03](./modules/order/STS_order.md#ut-ord-03) 期限、[UT-ORD-04](./modules/order/STS_order.md#ut-ord-04) 賣家收件遮罩、[UT-ORD-05](./modules/order/STS_order.md#ut-ord-05) 買家與第三人查閱權 |

1. 固定程式提交、鎖檔、工具版本、執行環境、測資、排除條件及逾時設定。確認四份測試檔存在，兩組各涵蓋五案且全部通過。腳本含 `--passWithNoTests` 時仍須核對實際案例數。
2. 依[測試指令](../../tests/README.md) 分組執行。腳本透過 `TEST_AUTHOR` 選取 human 或 ai 檔案。Coverage 再限定該組兩份測試檔，從各組報告取上述兩個來源檔的陳述式、分支、函式、行覆蓋率。核對各項分母相同，排除全專案總計。
3. Stryker 的 `--mutate` 只限定變異來源檔。檢查兩組實際命中的測試與變異集合，若有其他案例影響目標檔案，先釐清歸因再比較。記錄原生 Mutation Score、偵測、存活、未覆蓋、逾時及無效數，說明分母與排除原因，核對存活變異及漏測分支。
4. 在相應 PR 附執行指令、提交識別、測試檔與 CI 結果連結，保留原始 AI 對話。依 [AGENTS.md](../../AGENTS.md) 由人類確認測試與預期失敗結果，先提交測試基線再實作。核准後不得自行調整、跳過測試或更改設定規避驗證。

<a id="matrix"></a>

## 附錄 A　全案需求追溯矩陣

表 3　依 SRS 編號查找所有對應測試。跨模組需求可由多個案例共同驗證。

| SRS ID | 需求摘要 | 對應案例 |
| --- | --- | --- |
| FR-001 | 帳號註冊 | [UT-ACC-01](./modules/account/STS_account.md#ut-acc-01)、[UT-ACC-02](./modules/account/STS_account.md#ut-acc-02)、[UT-ACC-03](./modules/account/STS_account.md#ut-acc-03)、[UT-ACC-04](./modules/account/STS_account.md#ut-acc-04)、[INT-ACC-03](./modules/account/STS_account.md#int-acc-03)、[INT-ACC-04](./modules/account/STS_account.md#int-acc-04) |
| FR-002 | 登入 | [UT-ACC-07](./modules/account/STS_account.md#ut-acc-07)、[UT-ACC-08](./modules/account/STS_account.md#ut-acc-08)、[INT-ACC-03](./modules/account/STS_account.md#int-acc-03)、[INT-ACC-04](./modules/account/STS_account.md#int-acc-04) |
| FR-003 | 註冊信箱驗證 | [UT-ACC-03](./modules/account/STS_account.md#ut-acc-03)、[UT-ACC-04](./modules/account/STS_account.md#ut-acc-04)、[UT-ACC-05](./modules/account/STS_account.md#ut-acc-05)、[UT-ACC-06](./modules/account/STS_account.md#ut-acc-06)、[UT-ACC-08](./modules/account/STS_account.md#ut-acc-08)、[INT-ACC-01](./modules/account/STS_account.md#int-acc-01)、[INT-ACC-04](./modules/account/STS_account.md#int-acc-04)、[UT-LST-02](./modules/listing/STS_listing.md#ut-lst-02)、[UT-INF-12](./modules/shared-infra/STS_shared_infra.md#ut-inf-12)、[INT-INF-05](./modules/shared-infra/STS_shared_infra.md#int-inf-05) |
| FR-004 | 檔案與信箱唯讀 | [UT-ACC-09](./modules/account/STS_account.md#ut-acc-09)、[UT-ACC-10](./modules/account/STS_account.md#ut-acc-10)、[UT-ACC-11](./modules/account/STS_account.md#ut-acc-11)、[INT-ACC-03](./modules/account/STS_account.md#int-acc-03)、[INT-ACC-05](./modules/account/STS_account.md#int-acc-05)、[UT-BRW-07](./modules/browse/STS_browse.md#ut-brw-07)、[UT-BRW-08](./modules/browse/STS_browse.md#ut-brw-08)、[INT-BRW-02](./modules/browse/STS_browse.md#int-brw-02)、[UT-ORD-07](./modules/order/STS_order.md#ut-ord-07)、[INT-AFS-01](./modules/after-sales/STS_after_sales.md#int-afs-01) |
| FR-005 | 刊登生命週期 | [INT-ACC-04](./modules/account/STS_account.md#int-acc-04)、[UT-LST-01](./modules/listing/STS_listing.md#ut-lst-01)、[UT-LST-02](./modules/listing/STS_listing.md#ut-lst-02)、[UT-LST-05](./modules/listing/STS_listing.md#ut-lst-05)、[UT-LST-06](./modules/listing/STS_listing.md#ut-lst-06)、[UT-LST-08](./modules/listing/STS_listing.md#ut-lst-08)、[UT-LST-09](./modules/listing/STS_listing.md#ut-lst-09)、[INT-LST-01](./modules/listing/STS_listing.md#int-lst-01)、[INT-LST-02](./modules/listing/STS_listing.md#int-lst-02)、[INT-LST-03](./modules/listing/STS_listing.md#int-lst-03)、[INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[INT-BRW-04](./modules/browse/STS_browse.md#int-brw-04)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-006 | ISBN 帶入書目 | [UT-LST-03](./modules/listing/STS_listing.md#ut-lst-03)、[UT-LST-04](./modules/listing/STS_listing.md#ut-lst-04)、[INT-BRW-01](./modules/browse/STS_browse.md#int-brw-01)、[UT-INF-10](./modules/shared-infra/STS_shared_infra.md#ut-inf-10)、[INT-INF-06](./modules/shared-infra/STS_shared_infra.md#int-inf-06) |
| FR-007 | 手填書目 | [UT-LST-03](./modules/listing/STS_listing.md#ut-lst-03)、[UT-LST-05](./modules/listing/STS_listing.md#ut-lst-05)、[UT-LST-10](./modules/listing/STS_listing.md#ut-lst-10)、[INT-LST-01](./modules/listing/STS_listing.md#int-lst-01)、[INT-INF-06](./modules/shared-infra/STS_shared_infra.md#int-inf-06) |
| FR-008 | 實拍照片與聲明 | [UT-LST-06](./modules/listing/STS_listing.md#ut-lst-06)、[UT-LST-07](./modules/listing/STS_listing.md#ut-lst-07)、[UT-LST-09](./modules/listing/STS_listing.md#ut-lst-09)、[INT-LST-02](./modules/listing/STS_listing.md#int-lst-02)、[INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-INF-06](./modules/shared-infra/STS_shared_infra.md#ut-inf-06)、[UT-INF-15](./modules/shared-infra/STS_shared_infra.md#ut-inf-15)、[UT-INF-16](./modules/shared-infra/STS_shared_infra.md#ut-inf-16)、[INT-INF-03](./modules/shared-infra/STS_shared_infra.md#int-inf-03)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-009 | 包含搜尋 | [UT-BRW-01](./modules/browse/STS_browse.md#ut-brw-01)、[UT-BRW-03](./modules/browse/STS_browse.md#ut-brw-03)、[UT-BRW-05](./modules/browse/STS_browse.md#ut-brw-05)、[UT-BRW-06](./modules/browse/STS_browse.md#ut-brw-06)、[INT-BRW-01](./modules/browse/STS_browse.md#int-brw-01)、[INT-BRW-03](./modules/browse/STS_browse.md#int-brw-03)、[UI-BRW-01](./modules/browse/STS_browse.md#ui-brw-01)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-010 | 分類與價格交集 | [UT-BRW-01](./modules/browse/STS_browse.md#ut-brw-01)、[UT-BRW-02](./modules/browse/STS_browse.md#ut-brw-02)、[UT-BRW-04](./modules/browse/STS_browse.md#ut-brw-04)、[INT-BRW-01](./modules/browse/STS_browse.md#int-brw-01)、[UI-BRW-01](./modules/browse/STS_browse.md#ui-brw-01) |
| FR-011 | 書籍頁及在售刊登 | [UT-BRW-05](./modules/browse/STS_browse.md#ut-brw-05)、[UT-BRW-06](./modules/browse/STS_browse.md#ut-brw-06)、[UT-BRW-07](./modules/browse/STS_browse.md#ut-brw-07)、[UT-BRW-08](./modules/browse/STS_browse.md#ut-brw-08)、[UT-BRW-09](./modules/browse/STS_browse.md#ut-brw-09)、[UT-BRW-10](./modules/browse/STS_browse.md#ut-brw-10)、[INT-BRW-01](./modules/browse/STS_browse.md#int-brw-01)、[INT-BRW-02](./modules/browse/STS_browse.md#int-brw-02)、[INT-BRW-03](./modules/browse/STS_browse.md#int-brw-03)、[INT-BRW-04](./modules/browse/STS_browse.md#int-brw-04)、[UI-BRW-01](./modules/browse/STS_browse.md#ui-brw-01)、[INT-AFS-01](./modules/after-sales/STS_after_sales.md#int-afs-01)、[INT-ADM-03](./modules/admin/STS_admin.md#int-adm-03)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-012 | 下單及成交快照 | [INT-ACC-04](./modules/account/STS_account.md#int-acc-04)、[INT-LST-03](./modules/listing/STS_listing.md#int-lst-03)、[INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-ORD-06](./modules/order/STS_order.md#ut-ord-06)、[UT-ORD-07](./modules/order/STS_order.md#ut-ord-07)、[UT-ORD-08](./modules/order/STS_order.md#ut-ord-08)、[UT-ORD-15](./modules/order/STS_order.md#ut-ord-15)、[INT-ORD-02](./modules/order/STS_order.md#int-ord-02)、[INT-ORD-03](./modules/order/STS_order.md#int-ord-03)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-013 | 賣家出貨 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-09](./modules/order/STS_order.md#ut-ord-09)、[UT-ORD-10](./modules/order/STS_order.md#ut-ord-10)、[UT-ORD-19](./modules/order/STS_order.md#ut-ord-19)、[INT-ORD-01](./modules/order/STS_order.md#int-ord-01)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-014 | 買家取貨 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-11](./modules/order/STS_order.md#ut-ord-11)、[UT-ORD-19](./modules/order/STS_order.md#ut-ord-19)、[INT-ORD-01](./modules/order/STS_order.md#int-ord-01)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-015 | 確認收貨 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-12](./modules/order/STS_order.md#ut-ord-12)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[INT-AFS-04](./modules/after-sales/STS_after_sales.md#int-afs-04)、[INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06)、[INT-INF-01](./modules/shared-infra/STS_shared_infra.md#int-inf-01)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-016 | 取消訂單 | [INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-13](./modules/order/STS_order.md#ut-ord-13)、[UT-ORD-14](./modules/order/STS_order.md#ut-ord-14)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[INT-ORD-05](./modules/order/STS_order.md#int-ord-05)、[INT-INF-01](./modules/shared-infra/STS_shared_infra.md#int-inf-01) |
| FR-017 | 提出爭議 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-AFS-01](./modules/after-sales/STS_after_sales.md#ut-afs-01)、[UT-AFS-02](./modules/after-sales/STS_after_sales.md#ut-afs-02)、[UT-AFS-03](./modules/after-sales/STS_after_sales.md#ut-afs-03)、[UT-AFS-04](./modules/after-sales/STS_after_sales.md#ut-afs-04)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[INT-AFS-04](./modules/after-sales/STS_after_sales.md#int-afs-04)、[UT-INF-06](./modules/shared-infra/STS_shared_infra.md#ut-inf-06)、[UT-INF-16](./modules/shared-infra/STS_shared_infra.md#ut-inf-16)、[INT-INF-03](./modules/shared-infra/STS_shared_infra.md#int-inf-03)、[E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) |
| FR-018 | 賣家回應與管理員裁決 | [INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-AFS-03](./modules/after-sales/STS_after_sales.md#ut-afs-03)、[UT-AFS-05](./modules/after-sales/STS_after_sales.md#ut-afs-05)、[UT-AFS-06](./modules/after-sales/STS_after_sales.md#ut-afs-06)、[UT-AFS-07](./modules/after-sales/STS_after_sales.md#ut-afs-07)、[UT-AFS-08](./modules/after-sales/STS_after_sales.md#ut-afs-08)、[UT-AFS-09](./modules/after-sales/STS_after_sales.md#ut-afs-09)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[UT-ADM-08](./modules/admin/STS_admin.md#ut-adm-08)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06)、[UT-INF-06](./modules/shared-infra/STS_shared_infra.md#ut-inf-06)、[E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) |
| FR-019 | 公開雙向評價 | [UT-AFS-10](./modules/after-sales/STS_after_sales.md#ut-afs-10)、[UT-AFS-11](./modules/after-sales/STS_after_sales.md#ut-afs-11)、[UT-AFS-12](./modules/after-sales/STS_after_sales.md#ut-afs-12)、[UT-AFS-13](./modules/after-sales/STS_after_sales.md#ut-afs-13)、[UT-AFS-14](./modules/after-sales/STS_after_sales.md#ut-afs-14)、[UT-AFS-15](./modules/after-sales/STS_after_sales.md#ut-afs-15)、[INT-AFS-01](./modules/after-sales/STS_after_sales.md#int-afs-01)、[INT-AFS-02](./modules/after-sales/STS_after_sales.md#int-afs-02)、[INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) |
| FR-020 | 使用者管理 | [INT-ACC-02](./modules/account/STS_account.md#int-acc-02)、[INT-BRW-04](./modules/browse/STS_browse.md#int-brw-04)、[UT-ADM-02](./modules/admin/STS_admin.md#ut-adm-02)、[UT-ADM-03](./modules/admin/STS_admin.md#ut-adm-03)、[UT-ADM-04](./modules/admin/STS_admin.md#ut-adm-04)、[INT-ADM-02](./modules/admin/STS_admin.md#int-adm-02)、[INT-ADM-03](./modules/admin/STS_admin.md#int-adm-03) |
| FR-021 | 刊登管理 | [UT-ADM-02](./modules/admin/STS_admin.md#ut-adm-02)、[UT-ADM-05](./modules/admin/STS_admin.md#ut-adm-05)、[INT-ADM-03](./modules/admin/STS_admin.md#int-adm-03) |
| FR-022 | 訂單查閱 | [UT-ORD-20](./modules/order/STS_order.md#ut-ord-20)、[UT-ADM-02](./modules/admin/STS_admin.md#ut-adm-02)、[UT-ADM-06](./modules/admin/STS_admin.md#ut-adm-06)、[UT-ADM-07](./modules/admin/STS_admin.md#ut-adm-07)、[INT-ADM-04](./modules/admin/STS_admin.md#int-adm-04) |
| FR-023 | 爭議後台 | [UT-ADM-02](./modules/admin/STS_admin.md#ut-adm-02)、[UT-ADM-08](./modules/admin/STS_admin.md#ut-adm-08)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) |
| FR-024 | 主動刪帳 | [UT-ACC-12](./modules/account/STS_account.md#ut-acc-12)、[UT-ACC-13](./modules/account/STS_account.md#ut-acc-13)、[UT-ACC-14](./modules/account/STS_account.md#ut-acc-14)、[UT-ACC-15](./modules/account/STS_account.md#ut-acc-15)、[INT-ACC-02](./modules/account/STS_account.md#int-acc-02)、[INT-ACC-05](./modules/account/STS_account.md#int-acc-05)、[INT-ACC-06](./modules/account/STS_account.md#int-acc-06)、[UT-ORD-18](./modules/order/STS_order.md#ut-ord-18)、[UT-AFS-15](./modules/after-sales/STS_after_sales.md#ut-afs-15)、[UT-AFS-16](./modules/after-sales/STS_after_sales.md#ut-afs-16) |
| FR-028 | 調整三種期限 | [UT-ADM-09](./modules/admin/STS_admin.md#ut-adm-09)、[UT-ADM-10](./modules/admin/STS_admin.md#ut-adm-10)、[INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06) |
| BR-001 | 一筆刊登一本書 | [UT-LST-05](./modules/listing/STS_listing.md#ut-lst-05)、[UT-LST-08](./modules/listing/STS_listing.md#ut-lst-08)、[INT-LST-01](./modules/listing/STS_listing.md#int-lst-01) |
| BR-002 | 下單立即鎖定 | [UT-LST-08](./modules/listing/STS_listing.md#ut-lst-08)、[INT-LST-03](./modules/listing/STS_listing.md#int-lst-03)、[INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-ORD-08](./modules/order/STS_order.md#ut-ord-08)、[INT-ORD-02](./modules/order/STS_order.md#int-ord-02)、[INT-ADM-03](./modules/admin/STS_admin.md#int-adm-03) |
| BR-003 | 出貨期限與自動取消 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-03](./modules/order/STS_order.md#ut-ord-03)、[UT-ORD-10](./modules/order/STS_order.md#ut-ord-10)、[UT-ORD-15](./modules/order/STS_order.md#ut-ord-15)、[INT-ORD-05](./modules/order/STS_order.md#int-ord-05)、[UT-INF-07](./modules/shared-infra/STS_shared_infra.md#ut-inf-07)、[UT-INF-08](./modules/shared-infra/STS_shared_infra.md#ut-inf-08)、[INT-INF-01](./modules/shared-infra/STS_shared_infra.md#int-inf-01)、[INT-INF-02](./modules/shared-infra/STS_shared_infra.md#int-inf-02) |
| BR-004 | 取貨開始確認期 | [UT-ORD-03](./modules/order/STS_order.md#ut-ord-03)、[UT-ORD-11](./modules/order/STS_order.md#ut-ord-11)、[UT-ORD-12](./modules/order/STS_order.md#ut-ord-12)、[INT-ORD-01](./modules/order/STS_order.md#int-ord-01)、[INT-ORD-05](./modules/order/STS_order.md#int-ord-05)、[UT-AFS-02](./modules/after-sales/STS_after_sales.md#ut-afs-02)、[UT-INF-07](./modules/shared-infra/STS_shared_infra.md#ut-inf-07)、[UT-INF-08](./modules/shared-infra/STS_shared_infra.md#ut-inf-08) |
| BR-005 | 到期自動完成 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-03](./modules/order/STS_order.md#ut-ord-03)、[UT-ORD-12](./modules/order/STS_order.md#ut-ord-12)、[INT-ORD-05](./modules/order/STS_order.md#int-ord-05)、[UT-AFS-02](./modules/after-sales/STS_after_sales.md#ut-afs-02)、[INT-AFS-04](./modules/after-sales/STS_after_sales.md#int-afs-04)、[UT-INF-07](./modules/shared-infra/STS_shared_infra.md#ut-inf-07)、[UT-INF-08](./modules/shared-infra/STS_shared_infra.md#ut-inf-08)、[INT-INF-01](./modules/shared-infra/STS_shared_infra.md#int-inf-01)、[INT-INF-02](./modules/shared-infra/STS_shared_infra.md#int-inf-02) |
| BR-006 | 爭議前置狀態 | [UT-AFS-01](./modules/after-sales/STS_after_sales.md#ut-afs-01)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[INT-AFS-04](./modules/after-sales/STS_after_sales.md#int-afs-04) |
| BR-007 | 書況不符與證據 | [UT-AFS-03](./modules/after-sales/STS_after_sales.md#ut-afs-03)、[UT-AFS-05](./modules/after-sales/STS_after_sales.md#ut-afs-05)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05) |
| BR-008 | 兩種裁決結果 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-AFS-07](./modules/after-sales/STS_after_sales.md#ut-afs-07)、[UT-AFS-08](./modules/after-sales/STS_after_sales.md#ut-afs-08)、[UT-AFS-09](./modules/after-sales/STS_after_sales.md#ut-afs-09)、[UT-ADM-08](./modules/admin/STS_admin.md#ut-adm-08)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) |
| BR-009 | 評價資格與期限 | [UT-AFS-10](./modules/after-sales/STS_after_sales.md#ut-afs-10)、[UT-AFS-11](./modules/after-sales/STS_after_sales.md#ut-afs-11)、[UT-AFS-12](./modules/after-sales/STS_after_sales.md#ut-afs-12)、[INT-AFS-01](./modules/after-sales/STS_after_sales.md#int-afs-01)、[INT-AFS-02](./modules/after-sales/STS_after_sales.md#int-afs-02)、[UT-INF-07](./modules/shared-infra/STS_shared_infra.md#ut-inf-07)、[UT-INF-08](./modules/shared-infra/STS_shared_infra.md#ut-inf-08) |
| BR-010 | 書目去重 | [UT-LST-03](./modules/listing/STS_listing.md#ut-lst-03)、[UT-LST-10](./modules/listing/STS_listing.md#ut-lst-10)、[INT-LST-01](./modules/listing/STS_listing.md#int-lst-01) |
| BR-011 | 賣家收件權限 | [UT-ORD-04](./modules/order/STS_order.md#ut-ord-04)、[UT-ORD-12](./modules/order/STS_order.md#ut-ord-12)、[UT-ORD-13](./modules/order/STS_order.md#ut-ord-13)、[UT-ORD-16](./modules/order/STS_order.md#ut-ord-16)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03) |
| BR-012 | 階段期限快照 | [UT-ORD-15](./modules/order/STS_order.md#ut-ord-15)、[UT-AFS-09](./modules/after-sales/STS_after_sales.md#ut-afs-09)、[UT-ADM-09](./modules/admin/STS_admin.md#ut-adm-09)、[UT-ADM-10](./modules/admin/STS_admin.md#ut-adm-10)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06)、[UT-INF-09](./modules/shared-infra/STS_shared_infra.md#ut-inf-09)、[INT-INF-01](./modules/shared-infra/STS_shared_infra.md#int-inf-01) |
| BR-013 | 取消下架與重上架 | [UT-LST-01](./modules/listing/STS_listing.md#ut-lst-01)、[UT-LST-09](./modules/listing/STS_listing.md#ut-lst-09)、[INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-ORD-13](./modules/order/STS_order.md#ut-ord-13)、[UT-ORD-14](./modules/order/STS_order.md#ut-ord-14)、[INT-ORD-03](./modules/order/STS_order.md#int-ord-03)、[UT-AFS-08](./modules/after-sales/STS_after_sales.md#ut-afs-08)、[INT-INF-01](./modules/shared-infra/STS_shared_infra.md#int-inf-01)、[INT-INF-02](./modules/shared-infra/STS_shared_infra.md#int-inf-02)、[E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) |
| NFR-001 | 響應式介面 | [UI-BRW-01](./modules/browse/STS_browse.md#ui-brw-01)、[UT-INF-09](./modules/shared-infra/STS_shared_infra.md#ut-inf-09)、[E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01)、[E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) |
| NFR-002 | 合法訂單轉移 | [UT-ORD-01](./modules/order/STS_order.md#ut-ord-01)、[UT-ORD-02](./modules/order/STS_order.md#ut-ord-02)、[UT-ORD-14](./modules/order/STS_order.md#ut-ord-14)、[INT-ORD-01](./modules/order/STS_order.md#int-ord-01)、[INT-ORD-02](./modules/order/STS_order.md#int-ord-02)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[INT-ORD-05](./modules/order/STS_order.md#int-ord-05)、[UT-AFS-01](./modules/after-sales/STS_after_sales.md#ut-afs-01)、[UT-AFS-08](./modules/after-sales/STS_after_sales.md#ut-afs-08)、[UT-AFS-09](./modules/after-sales/STS_after_sales.md#ut-afs-09)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[INT-AFS-04](./modules/after-sales/STS_after_sales.md#int-afs-04)、[UT-ADM-06](./modules/admin/STS_admin.md#ut-adm-06)、[UT-ADM-08](./modules/admin/STS_admin.md#ut-adm-08)、[INT-ADM-04](./modules/admin/STS_admin.md#int-adm-04)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[INT-INF-02](./modules/shared-infra/STS_shared_infra.md#int-inf-02) |
| NFR-003 | 禁止重複售出 | [INT-LST-04](./modules/listing/STS_listing.md#int-lst-04)、[UT-ORD-08](./modules/order/STS_order.md#ut-ord-08)、[INT-ORD-02](./modules/order/STS_order.md#int-ord-02) |
| NFR-004 | bcrypt 保存密碼 | [INT-ACC-03](./modules/account/STS_account.md#int-acc-03)、[INT-INF-04](./modules/shared-infra/STS_shared_infra.md#int-inf-04) |
| NFR-005 | 身分與角色授權 | [UT-ACC-08](./modules/account/STS_account.md#ut-acc-08)、[UT-ACC-09](./modules/account/STS_account.md#ut-acc-09)、[UT-ACC-10](./modules/account/STS_account.md#ut-acc-10)、[UT-ACC-15](./modules/account/STS_account.md#ut-acc-15)、[INT-ACC-02](./modules/account/STS_account.md#int-acc-02)、[INT-ACC-04](./modules/account/STS_account.md#int-acc-04)、[INT-ACC-05](./modules/account/STS_account.md#int-acc-05)、[UT-LST-02](./modules/listing/STS_listing.md#ut-lst-02)、[UT-LST-07](./modules/listing/STS_listing.md#ut-lst-07)、[INT-LST-02](./modules/listing/STS_listing.md#int-lst-02)、[INT-BRW-02](./modules/browse/STS_browse.md#int-brw-02)、[UT-ORD-10](./modules/order/STS_order.md#ut-ord-10)、[UT-ORD-11](./modules/order/STS_order.md#ut-ord-11)、[UT-ORD-16](./modules/order/STS_order.md#ut-ord-16)、[UT-ORD-17](./modules/order/STS_order.md#ut-ord-17)、[INT-ORD-03](./modules/order/STS_order.md#int-ord-03)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[UT-AFS-04](./modules/after-sales/STS_after_sales.md#ut-afs-04)、[UT-AFS-05](./modules/after-sales/STS_after_sales.md#ut-afs-05)、[UT-AFS-06](./modules/after-sales/STS_after_sales.md#ut-afs-06)、[UT-AFS-07](./modules/after-sales/STS_after_sales.md#ut-afs-07)、[UT-AFS-13](./modules/after-sales/STS_after_sales.md#ut-afs-13)、[INT-AFS-02](./modules/after-sales/STS_after_sales.md#int-afs-02)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[UT-ADM-01](./modules/admin/STS_admin.md#ut-adm-01)、[UT-ADM-04](./modules/admin/STS_admin.md#ut-adm-04)、[INT-ADM-01](./modules/admin/STS_admin.md#int-adm-01)、[INT-ADM-02](./modules/admin/STS_admin.md#int-adm-02)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[UT-INF-11](./modules/shared-infra/STS_shared_infra.md#ut-inf-11)、[UT-INF-12](./modules/shared-infra/STS_shared_infra.md#ut-inf-12)、[UT-INF-13](./modules/shared-infra/STS_shared_infra.md#ut-inf-13)、[UT-INF-15](./modules/shared-infra/STS_shared_infra.md#ut-inf-15)、[UT-INF-16](./modules/shared-infra/STS_shared_infra.md#ut-inf-16)、[INT-INF-03](./modules/shared-infra/STS_shared_infra.md#int-inf-03)、[INT-INF-04](./modules/shared-infra/STS_shared_infra.md#int-inf-04) |
| NFR-006 | 永久稽核 | [UT-ORD-17](./modules/order/STS_order.md#ut-ord-17)、[UT-ORD-20](./modules/order/STS_order.md#ut-ord-20)、[UT-AFS-08](./modules/after-sales/STS_after_sales.md#ut-afs-08)、[UT-ADM-03](./modules/admin/STS_admin.md#ut-adm-03)、[UT-ADM-04](./modules/admin/STS_admin.md#ut-adm-04)、[UT-ADM-05](./modules/admin/STS_admin.md#ut-adm-05)、[UT-ADM-07](./modules/admin/STS_admin.md#ut-adm-07)、[UT-ADM-08](./modules/admin/STS_admin.md#ut-adm-08)、[UT-ADM-10](./modules/admin/STS_admin.md#ut-adm-10)、[UT-ADM-11](./modules/admin/STS_admin.md#ut-adm-11)、[INT-ADM-01](./modules/admin/STS_admin.md#int-adm-01)、[INT-ADM-02](./modules/admin/STS_admin.md#int-adm-02)、[INT-ADM-03](./modules/admin/STS_admin.md#int-adm-03)、[INT-ADM-04](./modules/admin/STS_admin.md#int-adm-04)、[INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05)、[INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06)、[UT-INF-14](./modules/shared-infra/STS_shared_infra.md#ut-inf-14)、[INT-INF-04](./modules/shared-infra/STS_shared_infra.md#int-inf-04) |
| NFR-007 | 圖片格式、解碼與大小 | [UT-LST-07](./modules/listing/STS_listing.md#ut-lst-07)、[UT-AFS-04](./modules/after-sales/STS_after_sales.md#ut-afs-04)、[UT-AFS-06](./modules/after-sales/STS_after_sales.md#ut-afs-06)、[INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03)、[UT-INF-01](./modules/shared-infra/STS_shared_infra.md#ut-inf-01)、[UT-INF-02](./modules/shared-infra/STS_shared_infra.md#ut-inf-02)、[UT-INF-03](./modules/shared-infra/STS_shared_infra.md#ut-inf-03)、[UT-INF-04](./modules/shared-infra/STS_shared_infra.md#ut-inf-04)、[UT-INF-05](./modules/shared-infra/STS_shared_infra.md#ut-inf-05)、[UT-INF-06](./modules/shared-infra/STS_shared_infra.md#ut-inf-06)、[UT-INF-15](./modules/shared-infra/STS_shared_infra.md#ut-inf-15)、[UT-INF-16](./modules/shared-infra/STS_shared_infra.md#ut-inf-16)、[INT-INF-03](./modules/shared-infra/STS_shared_infra.md#int-inf-03) |
| NFR-008 | 最少必要個資 | [UT-ACC-01](./modules/account/STS_account.md#ut-acc-01)、[UT-ACC-14](./modules/account/STS_account.md#ut-acc-14)、[INT-ACC-04](./modules/account/STS_account.md#int-acc-04)、[INT-ACC-05](./modules/account/STS_account.md#int-acc-05)、[UT-ORD-06](./modules/order/STS_order.md#ut-ord-06)、[INT-ORD-03](./modules/order/STS_order.md#int-ord-03) |
| NFR-009 | 收件資訊存取 | [UT-ORD-04](./modules/order/STS_order.md#ut-ord-04)、[UT-ORD-05](./modules/order/STS_order.md#ut-ord-05)、[UT-ORD-16](./modules/order/STS_order.md#ut-ord-16)、[UT-ORD-17](./modules/order/STS_order.md#ut-ord-17)、[UT-ORD-19](./modules/order/STS_order.md#ut-ord-19)、[UT-ORD-20](./modules/order/STS_order.md#ut-ord-20)、[INT-ORD-04](./modules/order/STS_order.md#int-ord-04)、[UT-ADM-06](./modules/admin/STS_admin.md#ut-adm-06)、[UT-ADM-07](./modules/admin/STS_admin.md#ut-adm-07)、[INT-ADM-04](./modules/admin/STS_admin.md#int-adm-04) |
| NFR-010 | TypeScript、Nuxt 與 Supabase | [UT-INF-14](./modules/shared-infra/STS_shared_infra.md#ut-inf-14)、[INT-INF-04](./modules/shared-infra/STS_shared_infra.md#int-inf-04) |

<a id="issue-53-module-acceptance"></a>

### 附錄 A.1　#53 的 Account、Browse、After-Sales 驗收證據

2026-12-15 以 `origin/main` 的 `12df0c9` 建立獨立 worktree。依鎖檔安裝，從空白本機 Supabase 套用並查驗 `0000`～`0012`，執行 `seed.sql`，建立公開照片桶與私有證據桶。正式 Nitro 由 `pnpm build` 的產物啟動，使用本機 GoTrue、PostgREST、Storage 與 Mailpit。本機真實服務測資均為合成資料。託管 Auth 的人工核對另見下節。

原始 `main` 的 lint、typecheck、build 及 `pnpm test --maxWorkers=3` 通過。預設測試共 117 檔、1,343 項通過，2 項 Live 跳過後另行實跑通過。兩個既有 Live 案例與三個新增跨模組案例同跑時為 5/5。新測試只補正式 HTTP、Cookie、Storage 與跨模組接線，併發、RLS、稽核回滾與期限組合沿用已核准的資料庫整合測試。

本輪驗收分支的 lint、typecheck、build 及全套 Vitest 通過。由乾淨 Supabase 啟動正式 Nitro，啟用 5 項 Live 後共 121 檔、1,349 項通過，失敗及跳過皆為 0。依 JUnit 核對有通過證據的正式案例，Account 21/21、Browse 15/15、After-Sales 20/20。託管與實機結果另列於具名人工驗收。

| STS 案例 | 實際自動化證據與狀態 |
| --- | --- |
| Account UT-ACC-01～02 | 通過，`tests/unit/account/account.policy*.ai.spec.ts`、`account.password-bytes.ai.spec.ts`。 |
| Account UT-ACC-03～04、05～06 | 通過，`account.service.ai.spec.ts`、`account.service-verification.ai.spec.ts`。 |
| Account UT-ACC-07～08、09～11、12～15 | 通過，`account.service-session.ai.spec.ts`、`account.policy.ai.spec.ts`、`account.schema.ai.spec.ts`、`account.service-profile.ai.spec.ts`、`account.service-deletion.ai.spec.ts`。 |
| [INT-ACC-01](./modules/account/STS_account.md#int-acc-01) | 通過。`account-lifecycle.ai.spec.ts` 核對 60 秒冷卻、等鎖跨界、新 Token 24 小時與換發／消費雙鎖序。`verification-flow.ai.spec.ts` 以 Mailpit 核對並行只寄一封。 |
| [INT-ACC-02](./modules/account/STS_account.md#int-acc-02) | 通過。`account-lifecycle.ai.spec.ts` 以兩條連線交換刪帳與停用順序，`admin-membership.ai.spec.ts` 核對互停與指定管理員競爭。另在隔離資料庫的回滾交易實測僅留一位有效管理員且放入停用／已刪除對照，RPC 回 `LAST_ACTIVE_ADMIN`，帳號、刊登、Token 與 Auth 列均保留。 |
| [INT-ACC-03](./modules/account/STS_account.md#int-acc-03) | 本地 GoTrue 通過。`auth-contract.ai.spec.ts` 驗證直接修改 Auth 信箱被拒、Auth 與平台使用者列的信箱維持原值、註冊與改密碼的 bcrypt cost ≥ 10。`account-supabase-integration.ai.spec.ts` 驗證舊密碼失效、新密碼可登入及登出後 HTTP 401。正式東京託管的人工核對見下節，STS 原訂的隔離託管測試專案尚未獨立驗證。 |
| [INT-ACC-04](./modules/account/STS_account.md#int-acc-04) | 通過。`verification-flow.ai.spec.ts` 實跑註冊、郵件、驗證前後 Listing RPC／Order HTTP 與重用拒絕。沿用同一 Session 對正式 Listing 及 Order HTTP 由 403 轉 201 的合併前證據。[PR #73 驗收與 Review](https://github.com/hsiang051/NTUST-SE-Project/pull/73) |
| [INT-ACC-05](./modules/account/STS_account.md#int-acc-05)、[INT-ACC-06](./modules/account/STS_account.md#int-acc-06) | 通過。`account-lifecycle.ai.spec.ts`、`account-supabase-integration.ai.spec.ts`、`profile-deletion.ai.spec.ts` 驗證 API/RLS 投影、未結訂單 409、結清後去識別化與歷史保留，以及 Auth 故障 500 後同 UUID 可重試。新增 Live 案確認真實提案後刪帳 409 且原 Session 可用，裁決後刪帳 200、Auth 憑證移除、交易及原評語保留且更新署名。 |
| Browse UT-BRW-01～10 | 通過，`tests/unit/browse/browse.schema.ai.spec.ts`、`browse.repository.ai.spec.ts`、`browse.repository.detail.ai.spec.ts`、`browse.repository.sellers.ai.spec.ts`、`browse.service.ai.spec.ts`。 |
| [INT-BRW-01](./modules/browse/STS_browse.md#int-brw-01) | 通過。`book-search.ai.spec.ts` 重驗搜尋、分頁、ISBN 路由、PostgREST 關聯與 `EXPLAIN`。沿用 PR #80 對 120 本合成書的暫時 `pg_trgm` 評估與既有 Listing／Order 刊登、下架、鎖定及售出聯調證據。[PR #80 的查詢計畫及整合驗收](https://github.com/hsiang051/NTUST-SE-Project/pull/80) |
| [INT-BRW-02](./modules/browse/STS_browse.md#int-brw-02)、[INT-BRW-03](./modules/browse/STS_browse.md#int-brw-03) | 通過。`browse-public.ai.spec.ts`、`browse-public-database.ai.spec.ts`、`browse-detail.ai.spec.ts` 與 `listing-database.ai.spec.ts` 驗證各角色相同公開投影、`no-store`、多批詳情及最後一筆下架。 |
| [INT-BRW-04](./modules/browse/STS_browse.md#int-brw-04) | 通過。`seller-visibility.ai.spec.ts` 保留 RPC 及 PostgREST 證據。新增 Live 案用正常登入 Cookie 呼叫正式 `grant-admin`、`suspend`、`restore`。停用時舊 Cookie 在 `auth/me` 與 Listing 寫入回 403，其他賣家仍可見，獨賣書由搜尋消失且詳情 404。恢復後需正式 Listing API 重上架才再次可見。 |
| [UI-BRW-01](./modules/browse/STS_browse.md#ui-brw-01) | `browse-ui.ai.spec.ts`、`browse-navigation.ai.spec.ts` 與已核准的 `browse-retry-authorization.ai.spec.ts` 驗證篩選、空結果、404、賣家連結、買家結帳與身分限制、500 恢復。書籍與身分同時回 500 的案例在獨立 RED 提交 `11df868` 重現，`6b05620` 修正後同一測試通過，Browse 合計 108 項通過。#80 的兩種 Chrome 視窗操作證據已沿用，展示用電腦及手機的人工結果見下節。 |
| After-Sales UT-AFS-01～16 | 通過，`tests/unit/after-sales/dispute.service.ai.spec.ts`、`after-sales.schema.ai.spec.ts`、`review.service.ai.spec.ts`，含截止邊界、證據精確授權、裁決映射、評價限制及刪帳署名。 |
| [INT-AFS-01](./modules/after-sales/STS_after_sales.md#int-afs-01) | 通過。`review-average.ai.spec.ts` 由真實 RPC 寫入 4／5／5／5 星，確認資料庫與三個公開 API 為 4.8，無評價為 null。新增 Live 案另以正式 Listing、Order 與 `POST /api/reviews` 從上架履約至買賣互評，確認儲存的 4 星同步出現在公開評價、Account 及 Browse。 |
| [INT-AFS-02](./modules/after-sales/STS_after_sales.md#int-afs-02)、[INT-AFS-04](./modules/after-sales/STS_after_sales.md#int-afs-04) | 通過。`review-immutable.ai.spec.ts` 實跑雙向互評、並行限評與不可變性，`dispute-race.ai.spec.ts` 重驗確認／提案兩種鎖序及排程不自動完成爭議訂單。 |
| [INT-AFS-03](./modules/after-sales/STS_after_sales.md#int-afs-03) | 通過。`dispute-evidence.ai.spec.ts` 實跑提案、回應、角色授權、匿名與第三人拒絕、賣家收件遮罩、300 秒正式簽章與短效測試網址過期／重簽。新增 Live 案以正式 Admin Cookie 讀取雙方私有物件。 |

#### 沿用 #81 的 Admin 證據

| Admin STS | 下游引用與已通過的證據 |
| --- | --- |
| [INT-ADM-02](./modules/admin/STS_admin.md#int-adm-02) | #47 的停用、恢復、指定、重送、集合鎖及失敗回滾沿用 `admin-membership.ai.spec.ts`。稽核核對 `USER_SUSPEND`、`USER_RESTORE`、`USER_ADMIN_GRANT`。 |
| [INT-ADM-03](./modules/admin/STS_admin.md#int-adm-03) | #47／#50 的在售下架、`LOCKED`／`SOLD` 保留、下單競爭、公開可見性、稽核回滾沿用 `admin-listing-race.ai.spec.ts`。 |
| [INT-ADM-04](./modules/admin/STS_admin.md#int-adm-04) | #52 的 `admin-pii.ai.spec.ts` 驗證正常讀取固定遮罩，`ORDER` 與 `DISPUTE` 顯式查閱各次回 `private, no-store` 且留一筆無個資稽核。錯案 404、稽核失敗 500 均不交付個資。 |
| [INT-ADM-05](./modules/admin/STS_admin.md#int-adm-05) | #52 的 `admin-adjudication.ai.spec.ts`、`adjudication-database.ai.spec.ts` 驗證本案雙邊證據、別案拒絕、並行 204／409、每案一筆裁決稽核、買家有理取消下架、賣家有理完成售出與評價期限。稽核失敗時案件、訂單、刊登一併回滾。 |
| [INT-ADM-06](./modules/admin/STS_admin.md#int-adm-06) | #52 的 `admin-deadlines-http.ai.spec.ts`、`admin-deadlines.ai.spec.ts` 驗證期限異動稽核與回滾，以及人工完成、排程自動完成、賣家有理裁決三條路徑的評價期限快照，舊資料維持原期限。 |

本輪引用的合併 PR 都在對應 head 查到 CI 成功，涵蓋 lint、typecheck、測試、build、Docker Build & Smoke Test。#63 為 Achang0611 核准，#80 為 nash-101010 逐檔審查與核准，#81 為 hsiang051 提出兩項問題後複審核准。合併版 `12df0c9` 的 CI 與映像發布亦成功。[#63 Review](https://github.com/hsiang051/NTUST-SE-Project/pull/63#pullrequestreview-6341552479) · [#63 CI](https://github.com/hsiang051/NTUST-SE-Project/actions/runs/49304205091) · [#80 Review](https://github.com/hsiang051/NTUST-SE-Project/pull/80#pullrequestreview-6345528318) · [#80 CI](https://github.com/hsiang051/NTUST-SE-Project/actions/runs/49371980242) · [#81 Review](https://github.com/hsiang051/NTUST-SE-Project/pull/81#pullrequestreview-6346390487) · [#81 CI](https://github.com/hsiang051/NTUST-SE-Project/actions/runs/49486925847) · [main CI](https://github.com/hsiang051/NTUST-SE-Project/actions/runs/49488617969)

#47 另核對 PR #56、#57、#61、#73、#75 的合併內容與綠色 CI。#61 的三項回歸曾在實作後才人工確認與拆出測試提交，PR 已記載此流程差異並有後續複審紀錄。[#56](https://github.com/hsiang051/NTUST-SE-Project/pull/56) · [#57](https://github.com/hsiang051/NTUST-SE-Project/pull/57) · [#61 流程紀錄](https://github.com/hsiang051/NTUST-SE-Project/pull/61#issuecomment-7689500323) · [#73](https://github.com/hsiang051/NTUST-SE-Project/pull/73) · [#75](https://github.com/hsiang051/NTUST-SE-Project/pull/75)

使用 [既有 Live 設定](../../tests/README.md#after-sales-真實整合測試) 將 `NTUST_AFS_*` 指向可重設的本機 Supabase 與同一資料庫的正式 Nitro。Nitro 的 `NUXT_*` runtime 設定只提供給 Nitro 程序。

```sh
NTUST_AFS_LIVE=1 pnpm test:integration \
  tests/integration/after-sales/review-average.ai.spec.ts \
  tests/integration/after-sales/dispute-evidence.ai.spec.ts \
  tests/integration/shared-infra/module-acceptance-live.ai.spec.ts
```

[新增 Live 案例](../../tests/integration/shared-infra/module-acceptance-live.ai.spec.ts) 可重用為 #53 的 [E2E-INF-01](./modules/shared-infra/STS_shared_infra.md#e2e-inf-01) 與 [E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) HTTP／資料終態證據。#53 可引用下節的爭議實機結果，完整跨頁 E2E、其餘模組追溯及展示驗收繼續由 #53 追蹤。

#### 具名人工驗收（2026-12-15，hsiang051）

以下為 hsiang051 實際操作與回報的結果，和本機 1,349 項自動化測試分開記錄。[PR #84 人工驗收與已知限制](https://github.com/hsiang051/NTUST-SE-Project/pull/84)

**#47 Account｜INT-ACC-03 託管 Auth 核對**

- 正式東京 Supabase 使用專用測試帳號。STS §4.18 原訂以隔離的託管測試專案另驗，該環境尚未獨立執行。
- 以有效 Session 直接呼叫 `PUT /auth/v1/user` 修改 Email，回 HTTP 500（`P0001`），由 Q-010 trigger 拒絕。透過 `GET /auth/v1/user` 及平台本人檔案確認信箱原值。SQL 核對未留下待變更的信箱及新舊信箱的變更 Token。
- 改密碼前及經平台 API 改密碼後的 bcrypt 格式與 cost ≥ 10 均通過。舊密碼登入回 401，新密碼登入回 200，登出回 204，同一用戶端再查 `/api/auth/me` 回 401。
- 資料庫拒絕更新且未留下變更 Token，測試帳號仍收到 Email 變更確認信。人工未測試信件連結，有效性待驗。Email 不可變更的資料庫要求通過，寄信副作用列為已知限制。

**#50 Browse｜UI-BRW-01**

- 人工 **22/22 通過**。電腦 9/9、手機 7/7、身分及購買入口 6/6。
- 搜尋、分類、單側及雙側價格、分頁、空結果清除、書籍詳情、實拍照片、無評價顯示及賣家公開檔案均正常。兩種裝置未見妨礙操作的錯位或遮擋，手機無異常水平溢位。
- 訪客登入、已驗證買家結帳、未驗證會員與刊登本人限制、停用帳號無法購買，以及無在售刊登時的 404 和返回搜尋均通過。
- 正式環境未刻意觸發 500。重試及購買入口恢復沿用本 PR 的自動化回歸證據。

**#52 After-Sales｜爭議實機交接**

- 人工 **8/9 通過、1 項未測、零失敗**。買家提案與上傳照片、賣家回應與上傳證據、Admin 查看雙方證據與顯式查閱收件資訊、買家有理後取消訂單及下架刊登、雙方查看裁決結果，以及電腦與手機版面均通過。
- 賣家有理後的訂單完成、刊登售出及可評價尚未人工操作。自動化證據沿用 PR #81 的 `INT-ADM-05`，人工結果維持未測。已完成的爭議實機可供 [E2E-INF-02](./modules/shared-infra/STS_shared_infra.md#e2e-inf-02) 共用。

#### 剩餘驗收與合併條件

- **#47**　本地與正式東京託管 Auth 的核對通過。隔離託管環境差異由團隊確認接受，或在 STS 原訂環境補驗。
- **#50**　人工驗收已回報通過。#84 經具名組員審查及合併後，可核對關閉條件。
- **#52**　自動化整合與主要實機流程通過。賣家有理尚未人工驗收，由團隊確認是否採用 #81 自動化證據。
- **#84**　由具名組員審查實際 diff、確認最新 CI，再由人類合併。

<a id="changes"></a>

## 附錄 B　修訂紀錄

| 版本 | 日期 | 編製與維護 | 變更 |
| --- | --- | --- | --- |
| v0.1 | 2026-12-12 | 專案團隊，AI 協助起草 | 依使用者提供的範本、SRS v1.0 與 SDS v1.1 建立總覽、七冊案例及比較提案 |
| v0.2 | 2026-12-12 | 專案團隊，AI 協助修訂 | 依 [PR #45 審查意見](https://github.com/hsiang051/NTUST-SE-Project/pull/45#issuecomment-7650825790) 同步 #36、統一追溯格式、納入 Order 五案並區分自動化與實機驗收 |

<a id="terms"></a>

## 附錄 C　詞彙

| 用語 | 說明 |
| --- | --- |
| BR / FR / NFR | 業務規則、功能需求、非功能需求 |
| CI | 持續整合，於固定環境執行建置及測試 |
| DTO | 資料傳輸物件，規定可回傳的欄位 |
| E2E / INT / UI / UT | 端對端、整合、使用者介面、單元測試 |
| PII | 可識別個人的資訊，本案包含收件資料 |
| RLS / RPC | 資料列層級安全控制、遠端程序呼叫 |
| SDS / SRS / STS | 軟體設計、軟體需求、軟體測試規格書 |
| UUID | 通用唯一識別碼，用於區分帳號及業務資料 |

<a id="references"></a>

## 附錄 D　參考文件

| 文件 | 版本或日期 | 用途 |
| --- | --- | --- |
| [SRS](../SRS.md) | v1.0 · 2026-11-10 | 範圍、需求、狀態與驗收決議 |
| [SDS 與七份模組設計](../sds/README.md) | v1.1 · 2026-12-10 | 介面、欄位、交易、權限與既有測試編號 |
| [測試規範與工具說明](../../tests/README.md) | `5d0322e` 與本次編號修訂 | 測試檔、標題、來源分流及比較指令 |
| [ADR-0001](../decisions/0001-pragmatic-hexagonal-vsa.md) | 2026-12-11 | 模組邊界、純領域規則與測試替身 |
| [開發及協作規範](../../AGENTS.md) | 工作樹基準 `5d0322e` | 人工審查、測試基線與來源分類 |
| CMS TLC Test Case Specification，`TestCaseSpecification_Template.md` | 使用者提供，未載明發行日期 | 章節、個案欄位、步驟表及附錄格式 |

<a id="approvals"></a>

## 附錄 E　審查與核准

各模組負責組員依對應 Issue 核對需求與測資，跨模組介面由雙方共同核對。交易、個資與權限請其他組員檢閱實際差異。由具名人類審查者在 PR 留下範圍、結論及日期，完成簽核後才標記正式基線。以下欄位待實際簽核後填入。

| 審查範圍 | 具名審查者 | 核准日期 | PR Review 與狀態 |
| --- | --- | --- | --- |
| 總覽、七冊案例與需求追溯 | 待指派 | — | 待簽核 |
| 交易、權限、個資與跨模組契約 | 待指派 | — | 待交叉審查與簽核 |
| Order 純領域規則 UT-ORD-01～05 及量測方法 | 待指派 | — | 待簽核 |
