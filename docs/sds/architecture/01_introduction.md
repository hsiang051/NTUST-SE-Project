# 1. Introduction（簡介）

> 返回總覽：[SDS README](../README.md) ｜ 下一節：[2. Software Architecture Overview](./02_architecture_overview.md)

---

## 1.1 Document Overview（文件概述）

本軟體設計規格書（Software Design Specification, SDS）針對 **二手書交易平台（C2C 響應式網站 MVP）** 定義系統架構、關鍵設計決策、程式碼模組組織方式、第三方元件（SOUP）清冊，以及各功能模組之細部設計規範。本平台服務台灣個人賣家與買家，透過統一的訂單履約流程（上架、下單、模擬物流出貨與取貨、收貨確認、書況爭議裁決與雙向評價）改善社群交易分散與書況資訊不對稱的問題；平台不經手真實款項，亦不串接外部金流或真實物流。

依據 IEC 62304 SDS 範本所允許之多檔組織模式，本 SDS 拆分為兩層：
1. **系統架構層文件（`docs/sds/architecture/`）**：描述全系統共通之簡介、邏輯與部署架構、設計決策與理由（Design Decisions and Rationale）、Nuxt 4 + Supabase 程式模組組織規範，以及 SOUP 與關鍵需求總表。
2. **模組細部設計文件（`docs/sds/modules/<module>/`）**：依 [SRS.md](../../SRS.md)（v1.0）之 6 大必做業務模組（`account`、`listing`、`browse`、`order`、`after-sales`、`admin`）外加 1 個跨模組共用基礎設施（`shared-infra`）獨立拆分，便於 6～7 人開發團隊平行撰寫規格、進行程式碼實作與單元測試。

`v1.1` 為本系統之**實作前設計基線（Pre-Implementation Design Baseline）**，整合 `v1.0`（Part A：架構、七份模組規格、Mermaid 原始檔與初步測試規劃）、AI Design Review 決議（DR-01～DR-11，透過 PR #33、#38～#40 合併）與 Issue #34 七大模組最終整合檢查結果。本基線並非不可修改之最終版本；若正式實作期間與規格發生差異，須依 [AGENTS.md](../../../AGENTS.md) 經人工確認後同步更新相關文件並保留原有設計理由，且設計階段的靜態／片段檢核不取代 [#35 STS](https://github.com/hsiang051/NTUST-SE-Project/issues/35) 與 [#36 正式環境](https://github.com/hsiang051/NTUST-SE-Project/issues/36) 之實作驗證。整合決議與初步文件驗證見 [Part A 整合紀錄](../appendix/part_a_integration_log.md)；AI 設計審查原始紀錄、人工決策與修訂驗證見 [AI Design Review Log](../appendix/ai_design_review_log.md)。

---

## 1.2 References（參考文件）

### 1.2.1 Project References（專案參考文件）

| 編號 | 文件識別碼 | 文件標題與說明 | 路徑／來源 |
| :--- | :--- | :--- | :--- |
| `[R1]` | `DOC-BASE-2026` | 二手書交易平台基礎規格書（原始構想，Nov 1, 2026 @GaoJie0648） | [document.md](../../archive/document.md) |
| `[R2]` | `SRS-v1.0` | 二手書交易平台軟體需求規格書（SRS v1.0 需求基線定稿版本） | [SRS.md](../../SRS.md) |
| `[R3]` | `UML-v1.2` | 二手書交易平台系統分析與設計規格書（UML 模型 v1.2 及 5 份 `.mmd` 原始檔） | [UML_DIAGRAMS.md](../../uml/UML_DIAGRAMS.md) |
| `[R4]` | `HW5-SDS-2026` | 臺科大軟體工程課程 HW5 作業規範（`HW5_SDS_2026_v3.pdf`）與 IEC 62304 SDS 範本 | 課程公告與 Moodle |

### 1.2.2 Standard and Regulatory References（標準與法規參考）

依據課程 `HW5_SDS_2026_v3.pdf` 說明，本 SDS 所參考之原始範本係為醫療器材軟體（IEC 62304）所撰寫，**本專案為非醫療用途之教學專題 C2C 網站，故醫療法規、醫療安全分級與醫療風險管理相關標準均標記為 `N/A`**；惟網路應用層之資訊安全與個人資料保護要求仍嚴格依 [SRS.md](../../SRS.md) 之 `NFR-004`～`NFR-009` 設計與落實。

| 編號 | 標準／法規 | 適用狀態 | 說明 |
| :--- | :--- | :---: | :--- |
| `[STD1]` | IEC 62304（醫療器材軟體生命週期流程與 Class A/B/C 安全分級） | **N/A** | 非醫療器材軟體；僅借用其 SDS 文件章節結構與模組拆分方式。 |
| `[STD2]` | ISO 14971（醫療器材風險管理） | **N/A** | 非醫療器材軟體；不適用醫療風險控制分析。 |
| `[STD3]` | ISO 13485（醫療器材品質管理系統） | **N/A** | 非醫療器材軟體；不適用醫療法規品質稽核。 |
| `[STD4]` | IEC 81001-5-1（健康軟體網路安全標準） | **N/A** | 非醫療器材軟體；本系統資安設計直接追溯至 `SRS.md` 之 `NFR-004`～`NFR-009`。 |
| `[STD5]` | 課程 Ch.4 / Ch.5 軟體設計原則（Diagrams as Code、SOLID、Information Hiding、Cohesion/Coupling、Deep Modules、Law of Demeter、YAGNI/KISS） | **適用** | 作為本 SDS 架構分層、模組組織與第 3 節設計決策之理論依據。 |

---

## 1.3 Definitions, Acronyms, and Abbreviations（名詞與縮寫定義）

| 縮寫／術語 | 全稱／中文 | 定義 |
| :--- | :--- | :--- |
| **SRS** | Software Requirements Specification | 軟體需求規格書，本專案需求基線為 [SRS.md](../../SRS.md) v1.0。 |
| **SDS** | Software Design Specification | 軟體設計規格書，將 SRS 需求轉化為系統架構與可實作之模組設計。 |
| **SOUP** | Software of Unknown Provenance | 第三方函式庫、框架或外部開源軟體元件（例如 Nuxt 4、Supabase SDK、Zod、`sharp` 等）。 |
| **BFF** | Backend for Frontend | 由 Nuxt 4 Nitro `server/api/` 承擔之後端代理與應用層，負責權限檢核、驗證、業務流程編排與敏感資料遮罩。 |
| **SSR / CSR** | Server-Side / Client-Side Rendering | Nuxt 4 支援之伺服器端與瀏覽器端渲染模式。 |
| **RPC** | Remote Procedure Call（PostgreSQL Function） | 定義於 Supabase PostgreSQL 之資料庫函式，用以在單一資料庫交易（Transaction）內完成跨表原子操作（例如下單鎖定刊登）。 |
| **RLS** | Row-Level Security | PostgreSQL 資料列層級存取控制，作為本系統 Nuxt BFF 之後的第二層縱深防禦（Defense-in-Depth）。 |
| **RBAC** | Role-Based Access Control | 基於角色的存取控制，區分系統角色 `MEMBER` 與 `ADMIN`（`NFR-005`）。 |
| **DIP** | Dependency Inversion Principle | 依賴反轉原則：高層領域邏輯依賴抽象介面（Port），不直接依賴外部 API、寄信供應商或資料庫實作細節（Adapter）。 |
| **PII** | Personally Identifiable Information | 個人可識別資料；本系統特指下單所收集之買家收件姓名、電話、地址或超商門市資訊（`NFR-008`、`NFR-009`、`BR-011`）。 |
| **Modular Monolith** | 模組化單體架構 | 單一部署單元（Nuxt 4 應用）內部依業務領域嚴格切分為高內聚、低耦合的垂直模組（Vertical Slices）。 |
