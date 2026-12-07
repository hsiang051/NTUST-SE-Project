# Browse AI Usage Log（HW5 Part A）

| 項目 | 紀錄 |
| :--- | :--- |
| 日期 | 2026-12-07（Asia/Taipei） |
| 工具 | OpenAI Codex（GPT-6 系列） |
| 任務與基線 | [Issue #9](https://github.com/hsiang051/NTUST-SE-Project/issues/9)；本機 `docs/sds-browse` 起點為 GitHub `main` 的 `bf662c9fc88fc668505eb1c26137dba61a4d4b27`。依據 [SRS v1.0](../../../../SRS.md)、[UML v1.2](../../../uml/UML_DIAGRAMS.md)、[SDS v0.1.1](../../README.md) 與 [Account SDS](../account/SDS_account.md)。 |
| PR 參照 | [Shared Infra PR #13](https://github.com/hsiang051/NTUST-SE-Project/pull/13) 的 `1137fc4ed3fcfdddc1a5a8b615d093a4fccea612) 與 [Listing PR #16](https://github.com/hsiang051/NTUST-SE-Project/pull/16) 的 `c6229479c082402997f0ad639a3cee8abecab224`。分析時均未合併。 |
| AI 用途 | 比對需求及跨模組資料來源，提出三項契約供使用者確認，再撰寫 SDS、Mermaid 及測試規劃，檢查連結、需求追溯與圖檔一致性。 |
| AI 產出 | [Browse SDS](./SDS_browse.md) ｜ [類別圖](./browse_class_diagram.mmd) ｜ [搜尋與書籍詳情循序圖](./browse_search_sequence.mmd) |
| 階段範圍 | Part A 的原始提示、人工決議及文件驗證紀錄。正式 Part B 審查的提示、完整 AI 輸出、Accept／Reject 與測試證據由 [AI Design Review Log](../../appendix/ai_design_review_log.md) 記錄。 |

## 原始提示詞

```text
處理 Issue #9（Browse 模組細部設計）：



[https://github.com/hsiang051/NTUST-SE-Project/issues/9](https://github.com/hsiang051/NTUST-SE-Project/issues/9)

- 從最新 main 建立獨立分支 docs/sds-browse。
- 閱讀 SRS、UML、既有 SDS 架構及 Browse 模板。
- 參考尚未合併的 PR #13（Shared Infrastructure）及 PR #16（Listing），並確認與 Account 模組的資料契約一致。
- 不直接修改其他模組的文件；若有介面衝突或未確定的契約，提出來與我討論。
- Browse 屬於公開唯讀模組，遵循 KISS、YAGNI，避免不必要的抽象層、寫入 RPC 或重複定義其他模組的資料表。
- 本次僅完成 HW5 Part A 的 SDS 與 Mermaid 圖檔，不實作功能。
- 保留 AI Usage Log 所需紀錄。
- 完成後說明主要設計決策及需要人工確認的事項。

先分析現有設計及依賴關係，與我確認設計方向後再修改文件。
```

## 人工決議

Codex 先提出公開讀取邊界、照片 URL，以及停用賣家的既有刊登三項議題。使用者回覆如下。

```text
1.Approve
2.Approve
3.停用就下架吧
```

| 項目 | 人工決議與納入設計的位置 |
| :--- | :--- |
| 1. Listing 公開讀取邊界 | 核准 Listing 提供公開唯讀投影。僅 `ACTIVE` 可公開，無在售刊登時書籍詳情回 `404`。見 SDS §3、§6。 |
| 2. Shared Infra 公開照片 URL | 接受路徑可含賣家 UUID，並接受下架後原公開 URL 仍可讀。見 SDS §5。 |
| 3. 停用賣家 | 要求停用時將在售刊登下架。SDS 將狀態異動交由 Account／Listing 協作，Browse 依 `ACTIVE` 顯示。解除停用沿用既有手動重上架流程是本次設計選擇。見 SDS §8、§9。 |

## 驗證紀錄

- Issue #9 的 `FR-009`、`FR-010`、`FR-011`、`NFR-001`（4/4）及協作的 `FR-004` 均已連結到設計及驗證方式。SDS 規劃 10 項 Vitest、4 項整合驗證及 1 項人工 RWD 檢查。
- 19 個交付文件相對連結皆可解析，Browse SDS 無模板占位符。兩份 Mermaid 原始檔與 SDS 內嵌內容逐位元組相同，已用本機 VS Code 內附的 Mermaid 渲染器在 Chrome 離線產出 SVG。
- Part A 驗證範圍為文件與圖檔。Vitest、PostgreSQL／RLS 整合及裝置驗收屬實作後驗證。
