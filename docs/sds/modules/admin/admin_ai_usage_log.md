# Admin AI Usage Log（HW5 Part A）

| 項目 | 紀錄 |
| :--- | :--- |
| 日期 | 2026-12-07（Asia/Taipei） |
| 工具 | OpenAI Codex（GPT-6 系列） |
| 任務與基線 | [Issue #12](https://github.com/hsiang051/NTUST-SE-Project/issues/12)。由最新遠端 `main` 的 `a37c3d24bf1f5958b505e9da105f59df1d1c567c` 建立 `docs/sds-admin`。 |
| 設計來源 | [SRS v1.0](../../../../SRS.md)、[UML v1.2](../../../uml/UML_DIAGRAMS.md)、[SDS v0.1.1](../../README.md)、遠端 main 上已合併的各模組 SDS，以及 [Browse 人工決議](../browse/browse_ai_usage_log.md)。 |
| AI 參與 | 核對需求與各模組契約、提出四項需人工決策的事項、依答覆撰寫文件、Mermaid 和測試規劃，並執行文件驗證。 |
| 交付 | [Admin SDS](./SDS_admin.md) ｜ [類別圖](./admin_class_diagram.mmd) ｜ [稽核循序圖](./admin_audit_sequence.mmd) |
| 階段 | HW5 Part A。正式設計品質審查、Accept／Reject 記錄及測試執行證據屬後續 Part B。 |

## 原始提示詞

```text
處理 Issue #12：
[https://github.com/hsiang051/NTUST-SE-Project/issues/12](https://github.com/hsiang051/NTUST-SE-Project/issues/12)

- 從最新遠端 main 建立獨立分支 docs/sds-admin。
- PR #13～#17 均已合併，以最新 main 內的 SDS 為設計依據，不再使用先前的 PR 草稿。
- 閱讀 SRS、UML、架構文件及所有相關模組的 SDS。
- 遵循既有跨模組介面及人工決議，不重複實作其他模組的業務邏輯。
- After-Sales 尚未完成的介面以提議契約處理。
- 著重管理員權限、稽核紀錄、收件個資存取及交易期限設定。
- 不擅自修改其他模組；若有阻礙整合的契約衝突，先與我確認。
- 遵循 KISS、YAGNI。
- 本次僅完成 Part A，著重需求符合性、文件完整性與跨模組相容性，不提前進行 Part B 的設計品質審查。
- 保留 AI Usage Log。

先分析並提出真正需要人工決策的事項，確認後再撰寫 SDS。
```

## 人工決議

Codex 比對既有介面與需求後提出以下四項，使用者回覆「`1–4 採建議`」。

| 項目 | 問題與核定方案 |
| :--- | :--- |
| 1. 違規下架後的重新上架 | UML 將強制下架建模為 `ACTIVE → INACTIVE`，Listing 已有手動重上架檢核。核定沿用檢核流程，賣家確認在庫、更新書況並通過檢核後可手動重上架。見 SDS §3.2。 |
| 2. 異動與稽核交易 | 已合併的 Account 與 Shared Infra 介面尚未約定一起下架及交易內稽核。核定由各業務主責模組擁有原子 RPC，使用 Shared Infra 提供的同一交易稽核介面。停用、在售下架和稽核一起提交，稽核失敗整筆回滾。見 SDS §3、§6.3。 |
| 3. 管理員指定與停用保護 | SRS 允許現任管理員指定新人，但模板沒有流程。核定保留 seed、增加單向指定與稽核；停用管理員時禁止自停，且至少保留一名有效管理員。見 SDS §3.1、§6.3。 |
| 4. 爭議證據查閱稽核 | UML 循序圖與 SRS／Issue #12 的永久稽核範圍有差異。核定以 SRS／Issue #12 為準，UML 標註留給團隊對齊。裁決與顯式查閱收件個資各依其既有需求稽核。見 SDS §3.3、§3.4。 |

前序 Browse 已核定停用時一併下架 `ACTIVE` 刊登。Admin 沿用恢復後手動重上架的既有流程，並透過 Order 的既有公開方法實現個資查閱。為讓 Order 與排程直接使用已合併的期限讀取方式，Admin 採單列設定、逐項更新，重疊交易以讀取設定快照為界。爭議個資查閱使用伺服器核對的案件關聯與固定情境備註。

Codex 在 Part A 完成時指出，Account 自助刪帳可能讓最後一位有效管理員刪除自己的帳號。使用者回覆「那個以後PartB再處理」。依此決議將自助刪帳保護排入 Part B，Part A 沿用 §3.1 的後台停用保護。見 SDS §9。

## 文件驗證

- Issue #12 的 10 個 SRS 編號全部對應設計及驗證方式，另追溯協作需求 FR-018。文件規劃 17 支後台端點、11 項 Vitest 單元測試及 6 項整合驗證。
- 26 處相對連結皆可解析。SDS 第 2～8 節已填寫完整，模板占位文字已清除。
- 兩個 `.mmd` 原始檔與內嵌 Mermaid 逐位元組一致，均已用本機 Mermaid 渲染器在無頭 Chrome 離線產出 SVG。
- 文件驗證涵蓋需求追溯、相對連結及圖檔。SQL、Nitro、Vitest 及跨模組流程列為實作後驗證項目。
