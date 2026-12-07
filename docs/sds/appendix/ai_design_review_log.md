# Appendix A：AI Design Review Log（HW5 Part B 附錄模板）

> 返回總覽：[SDS README](../README.md)

| 項目 | 內容 |
| :--- | :--- |
| 審查日期 | `TBD` |
| 使用之 AI 工具／模型 | `TBD` |
| 審查輸入範圍 | 模組清單、類別圖（文字／`.mmd`）、相關設計文件或程式碼骨架 |
| 審查狀態 | **Template / 待模組細部 SDS 完成後執行** |

> **安全與隱私提醒（HW5 Part B 規範）**：提供設計內容給 AI 代理進行審查時，**嚴禁貼上任何密碼、API Key、Supabase 金鑰或真實個人資料**。AI 僅作為審查者（Reviewer），團隊對每一項 Accept／Reject 設計決策負最終責任。

---

## HW5 Part B 最低交付門檻檢核清單

- [ ] 至少記錄 **8 筆** AI 代理審查建議（逐筆編號對應 Agent 輸出）。
- [ ] 至少 **2 筆 Accept** 且至少 **2 筆 Reject**，每一筆皆附明確團隊決策理由。
- [ ] 至少 **1 筆 Accept** 建議已落實為程式碼修改（或骨架類別），並附 **Vitest 單元測試**執行紀錄（終端機輸出、CI log 或截圖）。
- [ ] 完整保留送給 AI 的 **Exact Prompt(s)** 與 **Full Agent Output / Transcript**（不可刪減）。

---

## 1. Exact Prompt(s)（完整提示詞紀錄）

<!-- TODO: 執行 Part B 審查時，將實際送給 AI Agent 的完整提示詞貼於此處 -->

```text
[建議參考範本 — 執行時請替換為實際使用的完整 Prompt]
Review the following software design (module list, class diagram in Mermaid, and code skeletons)
for coupling, cohesion, information hiding, and SOLID principles.
For EACH issue you find, provide:
1. Element (module / class / interface / method)
2. Principle violated or at risk
3. Why it matters (concrete maintainability / correctness impact)
4. A concrete change proposal
5. One unit test (Vitest) that would catch a regression
```

---

## 2. Design-Review Log（審查決策紀錄表）

> 欄位嚴格對齊 `HW5_SDS_2026_v3.pdf` Page 4 規定（每列對應一筆 Agent 建議，依建議編號填寫）：

| # | Agent suggestion | Principle | Decision (Accept/Reject) | Reason | Evidence (Diagram / Commit / Test) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 2 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 3 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 4 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 5 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 6 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 7 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |
| 8 | `TBD` | `TBD` | `TBD` | `TBD` | `TBD` |

---

## 3. Implemented Change & Unit Test Evidence（實作與單元測試證據）

<!-- TODO: 記錄至少 1 項 Accept 建議的實際 Commit Hash、受影響檔案、執行的 Vitest 指令與測試輸出 -->

- **對應建議編號**：`TBD`
- **Commit Hash**：`TBD`
- **修改／新增檔案**：`TBD`
- **測試指令**：`pnpm test`（或 `npx vitest run tests/unit/...`）
- **測試執行輸出／CI Log**：

```text
TBD
```

---

## 4. Full Agent Output / Transcript（完整 AI 審查輸出）

<!-- TODO: 將完整未刪減的 AI 回覆貼於下方，或於同資料夾存放匯出檔（例如 ./ai_review_transcript.md）並在此連結 -->

`TBD`
