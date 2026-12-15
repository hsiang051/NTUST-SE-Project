# Docker 部署指南

正式環境在 Debian 13（x86-64）的 Docker Engine 執行單一 Nuxt/Nitro 容器。BunkerWeb 為 `https://books.hsiang051.com` 終結 TLS，並透過共用 Docker network 將請求轉送至應用程式。資料庫、Auth 與 Storage 由 Supabase Cloud 提供，應用程式郵件由 Resend 寄送。

## 建置正式映像

在專案根目錄執行。Node.js 版本與 CI 同為 24，Corepack 讀取 `package.json` 的 pnpm 版本，並依 lockfile 安裝。建置與執行階段皆使用 Debian 13 的 glibc 環境，Sharp 的 Linux 原生依賴隨 Nitro 產物一併部署。

```bash
docker build --pull --platform linux/amd64 -t ntust-se-project:prod .
docker image inspect ntust-se-project:prod \
  --format '{{.Os}}/{{.Architecture}} {{.Size}} bytes'
```

建置時不需提供環境變數檔或金鑰。Supabase 模組可能提示缺少 URL 與公開 Key，這兩項由啟動容器時注入。Runtime Image 從建置階段只複製 `.output`，以 `node` 使用者直接啟動 Nitro 並監聽 `0.0.0.0:3000`。[Nuxt Node.js 部署](https://nuxt.com/docs/4.x/getting-started/deployment) · [Sharp 安裝指南](https://sharp.pixelplumbing.com/install/)

## 查詢 GHCR 發布版本

推送至 `main` 後，`CI` 會平行執行程式碼檢查與 Production Build、單元測試、整合測試、真實 pg_cron 測試及 Docker Smoke Test。`Lint, Typecheck, Test & Build` 統整各 Job 狀態，並將 Vitest 結果合併成一份 Coverage 與 JUnit Artifact。驗證成功後，發布 Job 會從同一個 Actions Run 載入通過 Smoke Test 的 `linux/amd64` 映像並推送至 GHCR。以 `main` 為目標的 PR 與手動執行的 CI 只做驗證。

- 版本標籤使用完整的 40 字元 Git Commit SHA，格式為 `ghcr.io/hsiang051/ntust-se-project:<完整CommitSHA>`。也可指定 `ghcr.io/hsiang051/ntust-se-project@sha256:<映像Digest>`。CI 保留既有版本，正式部署請使用上述其中一種格式。
- 從 GitHub Repository 側欄 **Packages** 開啟 `ntust-se-project`，在版本列表找到 SHA Tag 並查看對應的 Digest。若從 Repository 側欄找不到套件，可從有權限的帳號開啟 `hsiang051` 個人頁的 **Packages**。[GitHub Packages 查詢說明](https://docs.github.com/en/packages/learn-github-packages/viewing-packages)
- 將完整 SHA 貼到專案的 **Commits** 頁面查詢，或開啟 `https://github.com/hsiang051/NTUST-SE-Project/commit/<完整CommitSHA>`。也可到 [Actions 的 CI 頁面](https://github.com/hsiang051/NTUST-SE-Project/actions/workflows/ci.yml) 開啟該 `main` Commit 的 Run，在 **Publish Image to GHCR** 日誌核對 SHA Tag 與 Digest。映像內的 `org.opencontainers.image.source` 和 `org.opencontainers.image.revision` 分別記錄 Repository 與 Commit。

若 GHCR 發布暫時失敗，可在映像 Artifact 的 7 天保留期內重跑失敗 Job，已發布的 SHA Tag 會保留。若 Artifact 已過期，對原本的 `main` Run 重跑所有 Job，讓該 Commit 重新通過完整驗證。若 GHCR 拒絕存取，請檢查套件 **Manage Actions access** 中的 Repository 權限，再重跑該 Run。首次發布的套件預設為私有，部署端需取得讀取權限。[GHCR 權限與驗證](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## 本地 HTTP 測試

建置後在專案根目錄執行與 CI 相同的 Smoke Test。測試用合成環境變數啟動單一容器，透過 `--network none` 保留容器內的 loopback，並停用對外連線。

```bash
bash .github/scripts/smoke-container.sh ntust-se-project:prod
```

Smoke Test 驗證 `linux/amd64`、非 root 執行、`/api/health` 正常回應及容器正常停止。它會從映像內找出一個 Nuxt 產生的 CSS 檔，確認 `/_nuxt/` 的 HTTP 回應為 `200`、媒體類型為 `text/css`，且內容與建置產物一致。

Browse 整合測試使用本地 PostgreSQL 與 PostgREST 驗證搜尋、篩選、分頁、RLS、書籍詳情及刊登可見性，並透過 Nuxt 元件測試驗證首頁篩選與空結果。首頁 SSR 和正式 Supabase 連線在正式部署後驗證。[Browse 測試規格](./sts/modules/browse/STS_browse.md)

若要測試登入、Storage 或郵件，請改用測試環境的設定。Supabase URL 必須同時可由容器與瀏覽器存取。容器內的 `127.0.0.1` 指向容器自身，請依本機 Docker 網路選擇可達的 Supabase 位址。[專案環境變數範本](../.env.example)

## 正式 HTTPS 部署

### 設定執行環境變數

使用 Compose CLI 時，在部署端以權限 `0600` 的 `.env.production` 儲存設定。使用 Portainer 時，在 Stack 的 **Environment variables** 填入同一組變數，或使用 **Load variables from .env file** 匯入。`NUXT_PUBLIC_*` 會傳到瀏覽器，Supabase 伺服器金鑰及 Resend API Key 僅放在下表指定的伺服器變數。限制部署檔案與 Docker／Portainer 的存取權限，因為具備容器檢視權限的人員可以查看環境變數。[Compose 環境變數](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/) · [Portainer Stack](https://docs.portainer.io/user/docker/stacks/add)

| 變數 | 正式環境設定 |
| --- | --- |
| `APP_IMAGE` | 手動部署時填入 GHCR 完整映像名稱與 SHA Tag 或 Digest。GitOps 部署的映像版本由部署分支指定。Compose 的 `ntust-se-project:prod` 預設值供本地映像使用。 |
| `PROXY_NETWORK` | BunkerWeb 與此 Stack 所在 Docker Engine 上的既有共用 network 名稱，必填。 |
| `NUXT_PUBLIC_APP_BASE_URL` | 預設 `https://books.hsiang051.com`。應與 BunkerWeb 對外提供的 HTTPS 網址一致，供應用程式組合驗證連結。 |
| `NUXT_PUBLIC_SUPABASE_URL` | Supabase Cloud 專案 HTTPS URL，必填。 |
| `NUXT_PUBLIC_SUPABASE_KEY` | 該專案的 Publishable／Anon Key，必填。 |
| `NUXT_SUPABASE_SECRET_KEY` | 該專案的 Secret／Service Role Key，必填。 |
| `NUXT_RESEND_API_KEY` | Resend API Key，必填。 |
| `NUXT_EMAIL_FROM` | 使用 Resend 已驗證網域的寄件者地址，必填。 |
| `NUXT_GOOGLE_BOOKS_API_KEY` | 選填。 |

正式 Compose 將 `NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE` 設為 `true`、`NUXT_EMAIL_PROVIDER` 設為 `resend`。

### 啟動容器

1. 從部署端確認 `PROXY_NETWORK` 已存在、BunkerWeb 已連上，且應用程式可透過該網路對外存取 Supabase 與 Resend。Stack 在該網路使用 `ntust-se-project` DNS 別名，請確認該別名可唯一解析到本應用程式。BunkerWeb 的 upstream 為 `http://ntust-se-project:3000`，對外保留原始 Host 與 HTTPS 轉送資訊。Compose 不將應用程式連接埠發布到主機。[Compose 共用既有網路](https://docs.docker.com/compose/how-tos/networking/#use-an-existing-external-network)
2. 在 Portainer 選擇對應的 **Docker Standalone** 環境。首次部署時，將 `compose.prod.yml` 貼上或上傳到新 Stack，在 **Environment variables** 設定 `APP_IMAGE` 與上表變數，再按 **Deploy the stack**。私有套件需先在 Portainer 設定可讀取該套件的 GHCR Registry 憑證，並在 Stack 選擇該 Registry。[Portainer Stack](https://docs.portainer.io/user/docker/stacks/add)
3. 手動更新時先記下目前穩定版本的 Digest。進入 **Stacks** → 應用程式 Stack，在 **Environment variables** 將 `APP_IMAGE` 改為新的 SHA Tag 或 Digest，開啟 **Re-pull image** 後執行 **Update the stack**。若 Stack 由 Git 建立且採用手動更新，使用 **Pull and redeploy**。Portainer 會拉取 `APP_IMAGE` 指定的版本。[Portainer Stack 更新](https://docs.portainer.io/user/docker/stacks/edit)

使用 Compose CLI 時，先把 `APP_IMAGE` 設為所選 GHCR 版本。私有套件需先讓部署端 Docker CLI 完成 GHCR 登入。

```bash
docker compose --env-file .env.production -f compose.prod.yml config --quiet
docker compose --env-file .env.production -f compose.prod.yml pull app
docker compose --env-file .env.production -f compose.prod.yml up -d --wait
docker compose --env-file .env.production -f compose.prod.yml ps
```

更新執行環境變數後，重新執行 `up -d --wait` 或在 Portainer 更新 Stack，讓新容器載入設定。

### GitOps 自動更新

當 `main` 的 CI 驗證及 GHCR 發布成功後，**Publish Portainer Deployment Manifest** 會從同一個 Commit 產生 `compose.prod.yml`，把 `app` 的映像固定為該次發布的完整 SHA Tag，寫入 `deploy/production`。這個分支只存放產生後的 Compose 檔。較舊的 CI Run 在 `main` 已推進時會略過更新，重跑相同版本也不會產生新提交。Portainer 從內網主動輪詢 GitHub 並向 GHCR 拉取映像。[Portainer GitOps 更新機制](https://docs.portainer.io/faqs/troubleshooting/stacks-deployments-and-updates/how-do-automatic-updates-for-stacks-applications-work)

1. 等第一個包含此流程的 `main` CI Run 完成，確認 `deploy/production` 已建立且其中的 `compose.prod.yml` 指向本次發布的 SHA。先記下目前正式環境的映像 Digest，並確認新版本需要的資料庫 Migration 已套用。
2. 在原本由 Git 建立的 Stack 設定中，將 **Repository reference** 改為 `refs/heads/deploy/production`，並確認 **Compose path** 為 `compose.prod.yml`。移除舊的 `APP_IMAGE`，保留表列其餘執行設定及 GHCR Registry 讀取權限。
3. 開啟 **GitOps updates**，選 **Polling**，將 **Fetch interval** 設為例如 5 分鐘，並關閉 **Force redeployment**。保存設定後可用 **Pull and redeploy** 立即套用，也可等第一次輪詢。部署後比對容器的 SHA，並執行下方的正式環境 Smoke Test。[Portainer GitOps 設定](https://docs.portainer.io/user/docker/stacks/add#gitops-updates)

Actions 顯示 **Publish Portainer Deployment Manifest** 成功時，請從該 Job 日誌確認部署分支已更新，再到 Portainer 核對容器版本及健康狀態。若新版需要先更新正式資料庫，在合併前暫停 **GitOps updates**。完成既有的 **Deploy Database** 流程並確認 Schema 相容後，再恢復輪詢。

### 確認目前部署版本

在 Portainer 從 **Stacks** 點開實際執行的 `app` 容器，查看 **Image** 與 `org.opencontainers.image.revision` 標籤。也可在部署端使用 CLI 讀取執行中容器的映像 ID，再查映像標籤與 RepoDigest。確認它們對應 GHCR 上選定的版本。

```bash
container_id=$(docker compose --env-file .env.production -f compose.prod.yml ps -q app)
image_id=$(docker inspect --format '{{.Image}}' "$container_id")
docker image inspect "$image_id" \
  --format 'Commit={{index .Config.Labels "org.opencontainers.image.revision"}} RepoDigests={{json .RepoDigests}}'
```

### 正式環境 Smoke Test

先在 Portainer 確認 `app` 為 `healthy`。在部署主機外執行下列指令，確認 `/api/health` 回 HTTP 200 且 JSON 的 `status` 為 `ok`，再確認 `/api/books` 回 HTTP 200 與包含 `books` 陣列的 JSON。`/api/books` 使用部署設定中的 Supabase，`books` 可以是空陣列。

以瀏覽器檢視首頁的原始 HTML，確認首頁回 HTTP 200，且 SSR 已呈現搜尋結果的書名和詳情連結，或在 `books` 為空時顯示「沒有符合條件的書籍」。若畫面出現「暫時無法載入書籍資料」，即使 HTTP 為 200 也應判定失敗。其餘部署相關功能可依該版本的變更以測試帳號驗證，Resend 需另行查驗。

```bash
curl -fsS --max-time 10 -o /dev/null -w '%{http_code}\n' https://books.hsiang051.com/
curl -fsS --max-time 10 -w '\n%{http_code}\n' https://books.hsiang051.com/api/health
curl -fsS --max-time 10 -w '\n%{http_code}\n' https://books.hsiang051.com/api/books
```

### 手動回滾

已啟用 GitOps 時，先暫停 **GitOps updates**。若 `deploy/production` 有通過正式環境 Smoke Test 的舊提交，先確認它的映像與目前資料庫 Schema 相容，從該提交建立暫時的回滾分支。將 Stack 的 **Repository reference** 切到回滾分支，執行 **Pull and redeploy** 後重跑正式環境 Smoke Test。修復版發布後，將引用切回 `refs/heads/deploy/production` 再恢復輪詢。若第一次切換 GitOps 後就需要回滾，可切回原本的 Git 引用，並依下列步驟使用切換前記下的 Digest。

1. 在 GHCR 選擇上一次通過正式環境 Smoke Test 的版本，優先使用部署前記下的 Digest。若這次有執行 Migration，先確認舊版應用程式與目前資料庫 Schema 相容。
2. 將 Stack 的 `APP_IMAGE` 改回該 Digest 或完整 SHA Tag，重新拉取並更新 Stack。使用 Compose CLI 時，更新 `.env.production` 後執行上面的 `pull app` 與 `up -d --wait`。
3. 確認執行中的映像版本，並重跑正式環境 Smoke Test。

應用程式回滾只會替換容器。Migration 成功但應用程式部署失敗時，保留已套用的資料庫 Schema，先查容器日誌、設定與相容性。舊版相容時可手動回滾映像。若舊版與新 Schema 不相容，優先修復相容的應用程式版本並重新經 CI 發布。若需要修復資料庫，應另行人工確認 Migration 歷史、備份與資料影響，再決定經審查的修復或還原步驟。

### 故障排查

```bash
docker compose --env-file .env.production -f compose.prod.yml logs --tail=100 app
```

| 現象 | 排查方式 |
| --- | --- |
| 找不到映像或啟動時出現 `exec format error` | 確認 `APP_IMAGE` 在目標 Engine 可用或 Registry 可以拉取，並用 `docker image inspect` 確認架構為 `linux/amd64`。 |
| Compose 報告外部 network 不存在 | 核對 `PROXY_NETWORK`，並確認 Portainer 選用的 Docker 環境與 BunkerWeb 相同。 |
| 容器 `unhealthy` | 查看 `app` 日誌，以及 Portainer 或 `docker inspect --format '{{json .State.Health}}' <容器>` 中的探測狀態。 |
| 容器 `healthy`，外部請求回傳 502 | 確認 BunkerWeb 在共用網路上能解析 `ntust-se-project`，且 upstream 使用 HTTP 與容器連接埠 `3000`。 |
| 首頁啟動或登入失敗 | 核對 Supabase URL、公開 Key 與伺服器 Key 屬於同一個專案，並確認容器可對外連線。正式驗證連結需使用 HTTPS 的 `NUXT_PUBLIC_APP_BASE_URL`。 |
| Resend 拒絕寄件 | 核對寄件者網域驗證狀態及 API Key 的寄信權限。 |
