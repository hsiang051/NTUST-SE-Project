# 3. Design Decisions and Rationale（設計決策與理由）

> 上一節：[2. Software Architecture Overview](./02_architecture_overview.md) ｜ 返回總覽：[SDS README](../README.md) ｜ 下一節：[4. Code Module Organization](./04_module_organization.md)

本節依課程作業 `HW5_SDS_2026_v3.pdf`（Part A）要求，記錄本系統架構層之 **5 項核心設計決策（`DD-01`～`DD-05`）**，逐項說明決策背景、背後所依據之 **Ch.5 軟體設計原則**，以及對應之 **Trade-off（取捨）與緩解策略**。

---

## 設計決策總覽表

| 編號 | 決策主題 | Ch.5 核心設計原則 | 主要 Trade-off | 對應需求 |
| :--- | :--- | :--- | :--- | :--- |
| **DD-01** | 採用 Nuxt 4（TypeScript）+ Supabase 全端與 BaaS 技術棧 | YAGNI / KISS、Modularity | 平台耦合（Vendor Lock-in）與免費層閒置休眠風險 | `NFR-001`, `NFR-010` |
| **DD-02** | 關鍵寫入與敏感查詢強制經 Nitro BFF + PostgreSQL RPC，禁止前端直寫關鍵表 | Information Hiding、Deep Modules | 多一層 BFF 開發量與一次 HTTP 跳轉延遲 | `NFR-002`, `NFR-003`, `NFR-009`, `BR-002`, `BR-011` |
| **DD-03** | 以依賴反轉（DIP）封裝外部 API、寄信、圖片解碼與持久化層 | Dependency Inversion Principle (DIP)、Low Coupling、Composition over Inheritance | 初期增加 Interface 與 Adapter 組裝樣板程式碼 | `FR-003`, `FR-006`, `NFR-007`, HW5 Part B |
| **DD-04** | 混合式 Email 驗證架構與雙重時間邊界保障（即時閘門 + `pg_cron`） | Single Responsibility Principle (SRP)、Separation of Concerns | 須維護驗證 Token 表與每 30 秒輕量排程查詢 | `FR-003`, `NFR-004`, `BR-003`, `BR-005`, `BR-012` |
| **DD-05** | 依 SRS 垂直切片為 Modular Monolith 並限制跨模組存取 | High Cohesion / Low Coupling、Law of Demeter | 跨模組原子交易須透過 PostgreSQL RPC 協調 | 全體 6 大業務模組與 6～7 人團隊協作 |

---

## DD-01：採用 Nuxt 4（TypeScript）+ Supabase 全端與 BaaS 技術棧

- **背景與問題**：本專案為 6～7 人課程專題團隊於有限學期內交付完整 C2C 二手書交易閉環（`SRS.md` v1.0），且 [NFR-010](../../SRS.md#L152) 明訂採用 TypeScript、Nuxt.js 與 Supabase。團隊須於設計階段敲定版本與周邊 Library 組合（`@nuxt/ui` v4、Tailwind CSS、Zod、Pinia、Vitest、`@nuxtjs/supabase`、`sharp`）。
- **決策內容**：
  1. 採用 **Nuxt 4（TypeScript）** 作為單一全端框架，搭配官方開源 `@nuxt/ui` v4（RWD 元件）、Pinia（狀態管理）、Zod 4（前後端共用驗證，由 #36 確認相容性並鎖定解析版本）與 Vitest（單元測試）。
  2. 採用 **Supabase** 作為後端服務平台，統一提供 PostgreSQL 15+、Supabase Auth（GoTrue）、Supabase Storage 與 `pg_cron`，透過 `@nuxtjs/supabase` v2 整合。
- **選型理由與 Ch.5 原則**：
  - **團隊選型考量**：Nuxt.js 擁有龐大成熟的前端生態（Vue 3 與官方全開源 `@nuxt/ui` v4）且相較 Next.js 學習曲線更平緩，能大幅降低組員上手門檻；Supabase 為業界主流選擇，具備高穩定性且免費方案即可完整支撐專題需求（無須自架資料庫與檔案伺服器）。
  - **YAGNI / KISS**：不為課程專題 MVP 過度拆分微服務、獨立 Express/NestJS 後端或自建 S3／排程基礎設施，避免不必要的維運與部署複雜度。
  - **Modularity（同倉高內聚）**：Nuxt 4 原生區分 `app/`、`server/` 與 `shared/`，前後端可直接共享 TypeScript 型別與 Zod Schema，避免 API 契約漂移。
- **Trade-off 與緩解措施**：
  - *Trade-off*：對 Supabase 平台有一定程度的 Vendor Lock-in，且 Supabase 免費方案在連續 7 天完全無流量時會自動暫停（連帶暫停 `pg_cron`）。
  - *緩解措施*：所有資料存取透過 Repository／RPC 介面封裝（見 `DD-03`），避免領域邏輯散落 Supabase 專有語法；於展示與驗收前執行健康檢查／喚醒腳本確保專案處於啟用狀態。

---

## DD-02：關鍵寫入與敏感查詢強制經由 Nitro BFF API + PostgreSQL RPC，禁止前端直寫關鍵資料表

- **背景與問題**：`@nuxtjs/supabase` 允許瀏覽器端直接透過 `useSupabaseClient()` 查詢或寫入 PostgreSQL。然而本系統包含嚴格並發鎖定（`BR-002`、`NFR-003`）、6 狀態訂單狀態機（`NFR-002`）、7 項書目快照凍結（`FR-012`）、依狀態動態隱藏買家收件個資（`BR-011`、`NFR-009`）及管理員查閱個資必留稽核（`NFR-006`）。若由前端直連資料庫，將導致業務規則外洩於前端、權限邏輯分散且難以撰寫自動化單元測試。
- **決策內容**：
  1. 所有核心寫入操作（註冊驗證、刊登管理、下單、出貨、取貨、確認收貨、取消、爭議舉證與裁決、評價、後台管理、刪帳）與敏感資料查詢（含收件個資與稽核日誌）**一律經 Nuxt `server/api/` 與 Domain Service。跨表寫入走原子 RPC，特權讀取依模組的欄位與授權契約執行**。
  2. **Nitro 雙 Client 最小權限分層**：一般讀取使用 `serverSupabaseClient`（帶使用者 JWT，受 RLS 約束，讓 RLS 實質作為後端讀取的第二層防線）；跨實體原子寫入 RPC 與系統特權操作始得使用 `serverSupabaseServiceRole`（繞過 RLS，故強制於呼叫前通過 Nitro Guard 並於 RPC 內部執行 `actorId` 與前置狀態檢核）。
  3. **資料庫層封鎖前端直連繞過**：所有業務表啟用 RLS 且不授予 `anon`/`authenticated` 寫入權限、敏感表禁直讀；所有核心寫入與特權 RPC 明確執行 `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`（並設定 `ALTER DEFAULT PRIVILEGES`）。
- **Ch.5 原則**：
  - **Information Hiding（資訊隱藏）**：將資料表結構、`SELECT ... FOR UPDATE` 鎖定細節、快照複製邏輯、收件個資過濾規則與稽核寫入完全隱藏在 Server 模組之後，前端僅能看到精簡、安全的 DTO。
  - **Deep Modules（深模組）**：對呼叫端提供簡潔單一語意介面（例如 `POST /api/orders`），內部吸收所有複雜前置檢核、並發鎖定與交易一致性處理。
- **Trade-off 與緩解措施**：
  - *Trade-off*：相較前端直連 Supabase，增加了 Nitro Route Handler 與 Service 層的開發工作量，且每次請求多一次瀏覽器 → Nitro → Supabase 的網路跳轉；此外 `service_role` 操作會繞過 RLS，須嚴格控管使用範圍。
  - *緩解措施*：透過 `shared/schemas` 共用 Zod 驗證減少重複定義，並以 `SupabaseClientProvider` 明確隔離 `User Client` 與 `Service Role Client` 及搭配 RPC `REVOKE EXECUTE`；本專題不追求毫秒級高併發指標（Q-020），換取 100% 一致性、資料安全與可測性遠比省去一層 API 重要。

---

## DD-03：以依賴反轉（DIP）封裝外部 API、寄信、圖片解碼與持久化層

- **背景與問題**：本系統依賴多項外部或不穩定介面：ISBN 查詢須支援 Google Books API 或 Open Library API（`FR-006`）、驗證信寄送可能於開發／展示環境切換 Resend 與 SMTP Nodemailer（`FR-003`）、圖片安全驗證依賴 `sharp` 與 Supabase Storage（`NFR-007`）、核心領域邏輯須與 Supabase 資料庫解耦以利執行單元測試（HW5 Part B）。
- **決策內容**：於 `server/modules/` 中定義純 TypeScript 介面（Port）：`ExternalBookClient`、`EmailGateway`、`ImageValidator`、`StorageAdapter` 與各業務模組之 `*Repository`；具體外部串接置於 `*.adapter.ts`／`*.repository.ts`，由 Domain Service 透過建構子或工廠函式進行依賴注入（Constructor Injection）。
- **Ch.5 原則**：
  - **Dependency Inversion Principle (DIP)**：高層業務邏輯僅依賴抽象介面，不直接 `import` Google Books HTTP 細節、Resend SDK 或 `supabase-js`。
  - **Low Coupling & Composition over Inheritance**：透過組合注入不同 Adapter，未來若 Google Books API 限流，可直接切換為 `OpenLibraryBookClient` 或實作 Fallback 組合器而零修改 `ListingService`。
- **Trade-off 與緩解措施**：
  - *Trade-off*：專案初期會多出介面定義檔與依賴組裝（wiring）程式碼，檔案數量略增。
  - *緩解措施*：僅在跨越信任邊界（外部 API、寄信、檔案系統／影像解碼、資料庫）處建立介面，不對單純純函式工具過度抽象；此投資能讓 Vitest 單元測試完全脫離網路與真實資料庫在毫秒內執行完畢。
- **實作落地補充（Issue #36 / [ADR-0001](../../decisions/0001-pragmatic-hexagonal-vsa.md)）**：保留上述 DIP 設計理由與多實作邊界介面藍圖；正式實作採「寬鬆 Hexagonal（Rule of Two）」落地原則——存在多個實作（如 `EmailGateway`、`ExternalBookClient`）或跨外部 I/O／非決定性邊界且單元測試須抽換 Fake（如 `*Repository`、`StorageGateway`〔前段概念名 `StorageAdapter`〕、`AuditLogService`、`DeadlineClock`）維持介面／結構型別隔離；僅有單一實作且無抽換需求之元件（如單一影像解碼實作、單一工具函式）不強制多包一層介面，待出現第二個實作時再抽出抽象。

---

## DD-04：混合式 Email 驗證架構與雙重時間邊界保障（即時閘門 + `pg_cron`）

- **背景與問題**：本系統在整合 Supabase 時存在三項微妙的規格衝突風險：
  1. `NFR-004` 要求密碼以 bcrypt（cost ≥ 10）雜湊，`FR-003` 要求「未驗證帳號可登入與瀏覽，但不可建立刊登與下單」；但 Supabase Auth 若開啟內建 Confirm Email，會直接拒絕未驗證帳號登入。
  2. `BR-003` 與 `BR-005` 要求「滿期限即到期並拒絕逾期操作，且到期後 60 秒內完成自動取消／自動確認」；若只依賴背景排程更新狀態，排程尚未執行的數十秒空窗期內可能誤接受逾期出貨或逾期爭議。
  3. `FR-004` / `Q-010` 要求 Email 於註冊後不可修改，但 Supabase Auth（GoTrue）本身提供 `PUT /auth/v1/user` 更新 Email 端點且無內建停用開關；若僅在 Nitro 不提供端點，持有 JWT 的使用者仍可能繞過 Nitro 直接呼叫 Supabase Auth API。
- **決策內容**：
  1. **混合式驗證與 Email 不可修改硬防護**：由 Supabase Auth 專責密碼 bcrypt（cost=10）雜湊與 Session JWT 核發並關閉登入前強制確認；應用層另維護 `users.is_email_verified` 與單次驗證 Token，經 `EmailGateway` 寄送驗證連結，並由 `requireVerifiedUser` Guard 嚴格封鎖未驗證使用者執行刊登與下單。同時於 PostgreSQL `auth.users` 建立 **`BEFORE UPDATE` Trigger**，偵測到 `email` 或 `email_change` 異動即 `RAISE EXCEPTION` 中止交易，從資料庫層阻斷繞過 Nitro 直呼 `PUT /auth/v1/user` 修改 Email。
  2. **驗證信重寄**：`rotate_email_verification_token` 依序鎖帳號、檢查有效性／驗證旗標／冷卻、作廢舊 Token 並寫入新雜湊。寄信僅在提交後執行。見 [Account §6.3](../modules/account/SDS_account.md#63-原子-rpc-函式service_role-專用revoke-execute-封鎖前端直呼)。
  3. **雙重時間邊界**：訂單進入各階段時即快照寫入截止時間（`BR-012`）；受期限約束的操作由 Nitro 在收到請求時擷取 `receivedAt`，API 與 RPC 均以 `receivedAt < deadline` 判定；同時由 Supabase `pg_cron` 每 30 秒執行原子 PostgreSQL Function 完成逾期自動取消或自動完成。
- **Ch.5 原則**：
  - **Single Responsibility Principle (SRP)**：將「身分認證（Authentication）」與「業務操作授權（Email Verified Authorization）」拆責；將「即時正確性防線（API Guard）」與「最終狀態收斂（`pg_cron`）」拆責。
  - **Separation of Concerns（關注點分離）**：期限規則與時間比較抽離為純函式 `DeadlineClock`／`OrderStateMachine`，便於針對邊界時間點（`now === deadline`、`now < deadline`）撰寫精準單元測試。
- **Trade-off 與緩解措施**：
  - *Trade-off*：需額外維護驗證 Token 資料表與寄信 Adapter；`pg_cron` 每 30 秒掃描會對資料庫產生微小常駐查詢負載；於 `auth.users` 建立 Trigger 屬於跨 `auth` schema 客製，須驗證託管平台權限。
  - *緩解措施*：對 `orders(status, ship_deadline)` 與 `orders(status, confirm_deadline)` 建立部分索引（Partial Index），使 30 秒輪詢僅掃描極少量待處理列；實作階段即以整合測試實測直呼 `PUT /auth/v1/user` 確認被 Trigger 拒絕，若未來託管環境限制 `auth.users` Trigger 權限，則切換至「純 Server-Only HttpOnly BFF Session（不對瀏覽器暴露 Supabase JWT）」備案。

---

## DD-05：依 SRS 業務領域採垂直切片（Modular Monolith）並限制跨模組存取

- **背景與問題**：團隊共有 6～7 名成員須平行撰寫各模組細部 SDS、實作功能與撰寫單元測試。若僅按技術層級把所有 Service、Repository 與元件混放於單一大資料夾，容易造成模組邊界模糊、上帝類別（God Class）與頻繁的 Git 合併衝突。
- **決策內容**：將系統依 [SRS.md](../../SRS.md) 6 大必做業務領域外加 1 個共用基礎設施，垂直切分為 7 個高內聚模組（`account`、`listing`、`browse`、`order`、`after-sales`、`admin`、`shared-infra`），每個模組對外提供公開 `Service` 或具欄位白名單的唯讀投影，**嚴格禁止跨模組直接存取對方 Repository、內部 Policy 或直接修改他模組資料表欄位**。
- **Ch.5 原則**：
  - **High Cohesion, Low Coupling（高內聚、低耦合）**：與同一業務領域相關的 Service、Policy、Repository、測試與 SDS 文件高度集中於單一目錄。
  - **Law of Demeter（最少知識原則）**：模組僅與直接相鄰的公開 `Service` 或 `shared-infra` 對話（例如 `after-sales` 提出爭議時透過 `OrderService` 驗證並切換訂單狀態，而不直接操作 `orders` 資料表內部細節）。
- **Trade-off 與緩解措施**：
  - *Trade-off*：部分跨實體操作（如「下單同時鎖定刊登」、「爭議裁決同時更新訂單與刊登狀態」）若分兩次呼叫不同模組 Repository，會喪失資料庫原子性。
  - *緩解措施*：明確約定「單一實體變更走模組內 Service + Repository；跨實體強一致性變更由主責模組（`order`／`after-sales`）呼叫專屬 PostgreSQL RPC Transaction 統一協調」，兼顧程式碼模組邊界與資料庫 ACID 一致性。
