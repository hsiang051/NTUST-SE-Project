# DR-10 共用 ISBN 正規化設計驗證

本目錄是獨立的 TypeScript 與 Vitest 設計驗證。正式產品的目錄與依賴以 SDS 為準。驗證依據為 FR-006、FR-007、FR-009、BR-010 與 SRS §6.1。[SRS](../../docs/SRS.md) · [Issue #31 人工決議](https://github.com/hsiang051/NTUST-SE-Project/issues/31#issuecomment-7490362351)

## 執行方式

使用 Node.js 24 和 npm。從儲存庫根目錄執行：

```sh
cd validation/design-review
npm ci --ignore-scripts
npm run typecheck
npm test -- --reporter=verbose
```

安裝依賴完成後，型別檢查與測試可離線執行。

## 驗證範圍

- 共用 `normalizeIsbn` 驗證 ISBN-10 與 ISBN-13 的格式和校驗碼，處理連字號、空白、末碼 `X`／`x`，並將有效 ISBN-10 轉成同一書目的 ISBN-13。
- 測試直接呼叫 Listing 的建檔與外部查詢輸入骨架，以及 Browse 的搜尋條件組裝骨架。例如 `0-8044-2957-X` 與 `9780804429573` 都產生相同的 Listing 儲存鍵及 Browse 等值條件。
- Browse 保留修剪後的原詞。片段及校驗失敗的完整輸入仍可產生字面和適用的 ISBN 片段條件。Listing 拒絕這些輸入，選填 ISBN 缺省或空白時回傳 `null`。
- Nitro 路由與 Zod Schema 接線、PostgREST 查詢執行、書目交易與版次衝突、供應商實際請求與降級屬產品整合驗證範圍。

## 實際測試結果

- TypeScript 型別檢查通過。
- Vitest 5.1.2 共執行 1 個測試檔，33 個案例全數通過。
- 使用 Node.js 24.23.0 與 npm 11.21.3。[實際測試輸出](./test-output.txt)
