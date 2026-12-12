# ADR-0001: 採用寬鬆 Hexagonal Architecture + Vertical Slice Architecture (VSA)

## Status
Accepted

## Date
2026-12-11

## Context
本專案為 6～7 人課程專題團隊開發的 Nuxt 4 + Supabase C2C 二手書交易平台（Modular Monolith）。在已核准的 SDS v1.1 中：
- `DD-05` 將系統依業務領域垂直切分為 7 大模組（`account`、`listing`、`browse`、`order`、`after-sales`、`admin`、`shared-infra`）；
- `DD-03` 透過依賴反轉（DIP）封裝外部服務與持久化層以提升可測性與降低耦合。

然而進入正式實作前，若對所有元件強制套用嚴格的 Hexagonal Architecture（每個類別、Repository、單一實作 Helper 皆強制拆出獨立 `Port` Interface、Adapter 與 DTO Mapper），在僅有單一實作的情境下會產生大量樣板程式碼、拉高團隊理解與維護成本，違背 [AGENTS.md](../../AGENTS.md) 第 6 節「不引入與專案規模不相稱的工具、架構或管理流程」與 KISS / YAGNI 原則。

## Decision
本專案正式實作採用 **寬鬆 Hexagonal Architecture（Pragmatic Ports & Adapters）＋ Vertical Slice Architecture（VSA）**：

1. **Vertical Slice Architecture（VSA）維持高內聚模組邊界（對齊 `DD-05`）**
   - 依 7 大領域垂直切片組織 `app/`、`server/modules/` 與 `tests/unit/`。
   - 跨模組僅能透過公開 `Service`、授權唯讀投影或主責 PostgreSQL 原子 RPC 協作，禁止跨模組直接存取對方內部資料存取層或內部規則。
2. **寬鬆 Hexagonal：守住依賴方向，按需放寬介面隔離（Rule of Two）**
   - **不可放寬的原則（依賴方向與純領域隔離）**：
     - 純業務規則與共用純函式（`*.policy.ts`、`*.state-machine.ts`、`shared/utils/*`）**不得**依賴 Nuxt/Nitro Runtime、Supabase SDK、網路或檔案系統。
     - `app/` 禁止 `import` 任何 `server/` 程式碼；`server/api/` 保持輕量（參數驗證、權限守衛、呼叫 Service、轉換錯誤）。
   - **何時需要顯式 Interface（Port）**：
     1. **存在多個實作（Multiple Implementations）**：例如 `EmailGateway`（`Resend` 與 `Nodemailer` 雙實作）、`ExternalBookClient`（`Google Books`、`Open Library` 與 `Fallback` 組合器）。
     2. **跨外部 I/O 或非決定性邊界（時間、亂數）且單元測試需抽換 Fake / Stub**：例如各模組 `*Repository`、`StorageGateway`、`AuditLogService`（對齊 DR-09 fail-closed 稽核失敗測試）、`DeadlineClock`（Production + Test Fake 實質上即屬多實作；亦可依模組複雜度選擇精簡介面或 TypeScript 結構型別／函式注入）。
   - **何時放寬（不強制介面隔離）**：
     1. **目前僅有單一實作且無抽換需求**：例如單一影像解碼實作（`SharpImageValidator`）、單一 Supabase Client 取得工具或模組內部 Helper，可直接依賴具體實作或純函式，不強制多包一層只有單一實作的 `IFoo` + `FooImpl`。
     2. 未來一旦出現第二個實作或新的替換需求時，再善用 TypeScript 結構型別（Structural Typing）增量抽取出介面重構。

## Alternatives Considered

### 1. 嚴格 Hexagonal Architecture（每個邊界與元件一律強制介面隔離）
- **優點**：理論上隔離最徹底，替換任意底層元件皆不需修改呼叫端型別簽章。
- **缺點**：在單一實作佔多數的課程專題規模下，產生大量一對一空殼介面與重複轉型樣板，降低可讀性與開發速度。
- **決議**：不採納；改以 Rule of Two 按需抽象。

### 2. 純水平分層架構（Horizontal Layered Architecture）
- **優點**：目錄直觀，初期檔案分散度低。
- **缺點**：容易在 6～7 人平行開發時於共用 `services/`、`repositories/` 目錄產生頻繁合併衝突與模組邊界模糊。
- **決議**：不採納；保留 VSA 垂直切片以支撐 7 大模組平行開發。

## Consequences
- **正面影響**：
  - 團隊與 AI 協作有明確的「何時抽介面、何時保持具體實作」準則，避免過度設計（Over-engineering）。
  - 核心業務規則（`*.policy.ts`、`*.state-machine.ts`、`shared/utils/*`）仍維持 100% 純函式，可脫離真實 Supabase 與外部網路高速執行 Vitest 與 StrykerJS 變異測試。
  - 保留 SDS `DD-03` 的原始介面設計藍圖作為參考，未來需抽換供應商時可平滑演進。
- **權衡與注意事項**：
  - 開發與 Code Review 時須確認放寬僅限於「省去不必要的單一實作介面」，不可因此將 Supabase SDK 或 HTTP 細節滲透進純領域規則（`*.policy.ts` / `*.state-machine.ts`）。
