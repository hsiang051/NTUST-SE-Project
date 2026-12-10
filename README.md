# NTUST-SE-Project — 二手書交易平台

臺科大軟體工程專題專案：面向台灣個人賣家與買家的 C2C 二手書交易響應式網站（MVP），涵蓋帳號驗證、書目與刊登、瀏覽搜尋、下單鎖定與模擬物流、書況爭議裁決、雙向評價及後台管理完整流程。

## 技術選型摘要

- **前端與全端框架**：TypeScript + Nuxt 4（`app/`、`server/`、`shared/`）
- **UI 與樣式**：`@nuxt/ui` v4 + Tailwind CSS
- **驗證、狀態、測試與品質**：Zod + Pinia + Vitest（`@nuxt/test-utils`）+ `@nuxt/eslint`
- **後端服務與資料存取**：Supabase（PostgreSQL 15+ / GoTrue Auth / Storage / `pg_cron`）+ `@nuxtjs/supabase` v2 + `sharp` + Resend／Nodemailer

## 專案規格文件導覽

| 階段 | 文件 | 說明 |
| :--- | :--- | :--- |
| 原始構想 | [document.md](./docs/archive/document.md) | 基礎規格書（產品定位、初步流程與核心實體構想） |
| 需求分析 | [SRS.md](./docs/SRS.md) | 軟體需求規格書（v1.0 需求基線定稿：FR / BR / NFR / Q 決議） |
| 系統分析 | [UML_DIAGRAMS.md](./docs/uml/UML_DIAGRAMS.md) | UML 模型規格書（v1.2 使用案例圖、類別圖、狀態機圖、循序圖與 `.mmd` 原始檔） |
| 系統設計 | [SDS 總覽](./docs/sds/README.md) | 軟體設計規格書（v1.1 實作前設計基線：架構總覽、設計決策、Nuxt 4 模組組織、SOUP 清冊與 7 大模組細部設計） |
