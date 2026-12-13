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

## 本地 HTTP 測試

使用假值即可驗證啟動、SSR 首頁與健康路由。以下連接埠只綁定在本機 loopback，並在此測試容器內關閉 Secure Cookie。

```bash
docker run --rm --init --name ntust-se-http \
  --platform linux/amd64 \
  -p 127.0.0.1:3000:3000 \
  -e NUXT_PUBLIC_APP_BASE_URL=http://127.0.0.1:3000 \
  -e NUXT_PUBLIC_SUPABASE_URL=https://supabase-smoke.invalid \
  -e NUXT_PUBLIC_SUPABASE_KEY=local-smoke-placeholder \
  -e NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE=false \
  ntust-se-project:prod
```

在另一個終端執行，`/api/health` 應回傳 HTTP 200 與 `status: "ok"`。結束時在啟動容器的終端按 `Ctrl+C`。

```bash
curl -fsS http://127.0.0.1:3000/ -o /dev/null
curl -fsS http://127.0.0.1:3000/api/health
```

若要測試登入、Storage 或郵件，請改用測試環境的設定。Supabase URL 必須同時可由容器與瀏覽器存取。容器內的 `127.0.0.1` 指向容器自身，請依本機 Docker 網路選擇可達的 Supabase 位址。[專案環境變數範本](../.env.example)

## 正式 HTTPS 部署

### 設定執行環境變數

使用 Compose CLI 時，在部署端以權限 `0600` 的 `.env.production` 儲存設定。使用 Portainer 時，在 Stack 的 **Environment variables** 填入同一組變數，或使用 **Load variables from .env file** 匯入。`NUXT_PUBLIC_*` 會傳到瀏覽器，Supabase 伺服器金鑰及 Resend API Key 僅放在下表指定的伺服器變數。限制部署檔案與 Docker／Portainer 的存取權限，因為具備容器檢視權限的人員可以查看環境變數。[Compose 環境變數](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/) · [Portainer Stack](https://docs.portainer.io/user/docker/stacks/add)

| 變數 | 正式環境設定 |
| --- | --- |
| `APP_IMAGE` | 預設 `ntust-se-project:prod`。未來可填入完整的 GHCR 映像及版本標籤。 |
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
2. 用 Compose CLI 執行下列指令，或在對應 Docker Standalone 環境的 Portainer Stack 貼上或上傳 `compose.prod.yml`，設定變數後部署。若 `APP_IMAGE` 使用本地映像，請先在同一台 Docker Engine 建置或載入映像。使用私有 GHCR 映像時，先在 Portainer 設定可拉取該映像的 Registry 憑證。[Portainer Stack](https://docs.portainer.io/user/docker/stacks/add)

```bash
docker compose --env-file .env.production -f compose.prod.yml config --quiet
docker compose --env-file .env.production -f compose.prod.yml up -d --wait
docker compose --env-file .env.production -f compose.prod.yml ps
```

更新執行環境變數後，重新執行 `up -d --wait` 或在 Portainer 更新 Stack，讓新容器載入設定。

### 健康檢查與故障排查

Compose 定期在容器內檢查 `/api/health` 的 HTTP 回應與 JSON `status`。`healthy` 表示 Nitro 可以處理請求。Supabase、Resend 和公開 HTTPS 路徑需各自查驗。BunkerWeb 接上後，可從外部確認正式網址。

```bash
curl -fsS https://books.hsiang051.com/api/health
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
