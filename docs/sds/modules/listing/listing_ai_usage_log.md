# Listing AI Usage Log（HW5 Part A）

| 項目 | 紀錄 |
| :--- | :--- |
| 日期 | 2026-12-07（Asia/Taipei） |
| 工具 | OpenAI Codex（GPT-6 系列） |
| 任務 | [GitHub Issue #8](https://github.com/hsiang051/NTUST-SE-Project/issues/8) 的 Listing 細部設計 |
| 基線 | `origin/main` 的 `757db03c44cad9f7b22e8a048ddf5bc4fa8f567d`。使用 SRS v1.0、UML v1.2（含五份原始圖檔）、SDS v0.1.1 與 Listing 模板。 |
| 補充參考 | Shared Infra 尚未合併的 SDS 草稿（`docs/sds-shared-infra` 分支，文件 blob `f0191db519bc93fde19861204ce183760f225a99`）。借用候選上傳與 ISBN 介面，擁有權查驗及公開照片行為列入團隊確認。 |
| 後續契約對齊 | [PR #13](https://github.com/hsiang051/NTUST-SE-Project/pull/13) 合併後，以 `5c8cddc` 的 Shared Infra SDS 更新照片查驗方法、回傳值、錯誤碼、流程圖及測試規劃。 |
| AI 協作 | Codex 根據既有需求與架構擬定元件、流程、資料與權限、介面和測試規劃，並將人工待確認事項寫入 SDS。 |
| AI 產出 | [Listing SDS](./SDS_listing.md) ｜ [類別圖](./listing_class_diagram.mmd) ｜ [刊登循序圖](./listing_publish_sequence.mmd) |
| 人工確認 | 待使用者與團隊確認。設計決策與具體待確認事項見 Listing SDS 第 9 節。 |
| 階段範圍 | Part A 撰寫與文件檢查。本次會話保留原始需求與 Codex 回覆；本檔保留交付時可追溯的文字。正式 Part B 流程由 [AI Design Review Log](../../appendix/ai_design_review_log.md) 記錄。 |

## 原始提示詞

```text
完成 GitHub Issue #8：



[https://github.com/hsiang051/NTUST-SE-Project/issues/8](https://github.com/hsiang051/NTUST-SE-Project/issues/8)



要求：

- 先完整閱讀 SRS、UML、SDS v0.1.1 架構文件及 Listing 模組模板。
- 嚴格遵守既有架構、需求及跨模組依賴規則。
- 完成 SDS_listing.md 及必要的 Mermaid 類別圖與循序圖。
- 避免過度設計，不引入沒有明確需求的抽象層、功能或套件。
- 不自行修改其他模組的設計；若涉及跨模組契約，列出需要團隊確認的事項。
- 本次僅為 HW5 Part A，不實作功能、不初始化開發環境、不進行 Part B 正式 AI Design Review。
- 完成後檢查需求覆蓋率、文件連結及 Mermaid 圖檔一致性。
- 列出主要設計決策、理由、取捨及尚待人工確認的事項。
- 保留 AI Usage Log 所需資訊。

先不要 commit、push 或建立 PR，待我確認設計後再處理。
```

## 驗證紀錄

- Issue #8 的 8 項需求均可追溯至 SRS、Listing 元件及驗證方式（8/8）。規劃 10 項 Vitest 單元測試與必要的整合驗證。
- 交付文件中的 22 個相對連結皆可解析。
- 兩份 Mermaid 原始檔與文件內嵌版本逐位元組相同。兩圖以本機 VS Code 內附 Mermaid 渲染器及 Chrome 離線檢查，均成功產出 SVG。類別圖的狀態、分類及公開方法分別與 UML 及 Listing 介面一致。
- 本次驗證為文件及圖檔檢查，Vitest、資料庫及正式 Part B 審查均留待後續階段。
